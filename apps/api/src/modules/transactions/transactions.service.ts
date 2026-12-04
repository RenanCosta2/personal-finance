import type { InstallmentGroup, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { createAuditLog, type AuditContext } from '../../lib/audit.js';
import {
  formatUtcDateToIso,
  getMonthRangeUtc,
  parseIsoDateToUtc,
} from '../../lib/date.js';
import { conflict, notFound, validationError } from '../../lib/errors.js';
import {
  toTransactionDto,
  transactionSummaryInclude,
  type TransactionDto,
} from '../../lib/mappers.js';
import {
  toBigIntCents,
  toNullableBigIntCents,
  toSafeNumberCents,
} from '../../lib/money.js';
import {
  assertAccountOwnership,
  assertCategoryAccess,
  assertCreditCardOwnership,
} from '../../lib/ownership.js';
import { buildPaginationMeta, type PaginationMeta } from '../../lib/pagination.js';
import { splitInstallments } from '../../domain/installments.js';
import {
  calculateInstallmentStatementPeriods,
  calculateStatementPeriod,
} from '../../domain/statements.js';
import { upsertStatementForCard } from '../statements/statements.service.js';
import { materializeUserRecurrences } from '../recurrences/recurrences.service.js';
import type {
  ConfirmTransactionBody,
  CreateInstallmentsBody,
  CreateTransactionBody,
  ListTransactionsQuery,
  UpdateTransactionBody,
} from './transactions.schemas.js';

export interface InstallmentGroupDto {
  id: string;
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  currency: string;
  purchaseOn: string;
  creditCardId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateInstallmentsResultDto {
  installmentGroup: InstallmentGroupDto;
  transactions: TransactionDto[];
}

function toInstallmentGroupDto(group: InstallmentGroup): InstallmentGroupDto {
  return {
    id: group.id,
    description: group.description,
    totalAmountCents: toSafeNumberCents(group.totalAmountCents),
    totalInstallments: group.totalInstallments,
    currency: group.currency,
    purchaseOn: formatUtcDateToIso(group.purchaseOn),
    creditCardId: group.creditCardId,
    createdAt: group.createdAt.toISOString(),
    updatedAt: group.updatedAt.toISOString(),
  };
}

export async function listTransactions(
  userId: string,
  query: ListTransactionsQuery,
): Promise<{ data: TransactionDto[]; meta: PaginationMeta }> {
  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  let materializeUntilIso: string | undefined;

  if (query.month) {
    const range = getMonthRangeUtc(query.month);
    fromDate = range.from;
    toDate = range.to;
    materializeUntilIso = range.toIso;
  } else {
    if (query.from) {
      fromDate = parseIsoDateToUtc(query.from);
    }
    if (query.to) {
      toDate = parseIsoDateToUtc(query.to);
      materializeUntilIso = query.to;
    }
    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      throw validationError('Parâmetro "from" deve ser menor ou igual a "to".');
    }
  }

  if (materializeUntilIso) {
    await materializeUserRecurrences(userId, materializeUntilIso, {
      enforceMaxLimit: false,
    });
  }

  const dateFilter: Prisma.DateTimeFilter | undefined =
    fromDate || toDate
      ? {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        }
      : undefined;

  const where: Prisma.TransactionWhereInput = {
    userId,
    deletedAt: null,
    ...(dateFilter
      ? query.dateMode === 'occurred'
        ? { occurredOn: dateFilter }
        : { settlementOn: dateFilter }
      : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.accountId ? { accountId: query.accountId } : {}),
    ...(query.creditCardId ? { creditCardId: query.creditCardId } : {}),
    ...(query.statementId ? { statementId: query.statementId } : {}),
    ...(query.paymentMethod ? { paymentMethod: query.paymentMethod } : {}),
    ...(query.search
      ? {
          OR: [
            { description: { contains: query.search, mode: 'insensitive' } },
            { notes: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.pageSize;

  const [total, records] = await prisma.$transaction([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      include: transactionSummaryInclude,
      orderBy:
        query.dateMode === 'occurred'
          ? [{ occurredOn: 'desc' }, { createdAt: 'desc' }]
          : [{ settlementOn: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: query.pageSize,
    }),
  ]);

  return {
    data: records.map(toTransactionDto),
    meta: buildPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getTransactionById(
  userId: string,
  transactionId: string,
): Promise<TransactionDto> {
  const tx = await prisma.transaction.findFirst({
    where: {
      id: transactionId,
      userId,
      deletedAt: null,
    },
    include: transactionSummaryInclude,
  });

  if (!tx) {
    throw notFound('Transação não encontrada.');
  }

  return toTransactionDto(tx);
}

export async function createTransaction(
  userId: string,
  input: CreateTransactionBody,
  context: AuditContext,
): Promise<TransactionDto> {
  const amountCents = toNullableBigIntCents(input.amountCents);

  if (input.status === 'CONFIRMED' && (amountCents === null || amountCents <= 0n)) {
    throw validationError(
      'Transações com status CONFIRMED exigem amountCents maior que zero.',
    );
  }

  if (input.paymentMethod === 'CREDIT' && !input.creditCardId) {
    throw validationError(
      'Transações com paymentMethod CREDIT exigem creditCardId.',
    );
  }

  await assertCategoryAccess(prisma, userId, input.categoryId);

  if (input.accountId) {
    await assertAccountOwnership(prisma, userId, input.accountId);
  }

  const creditCard = input.creditCardId
    ? await assertCreditCardOwnership(prisma, userId, input.creditCardId)
    : null;

  const occurredOnDate = parseIsoDateToUtc(input.occurredOn);

  const created = await prisma.$transaction(async (tx) => {
    let statementId: string | null = null;
    let settlementOnDate: Date;

    if (input.paymentMethod === 'CREDIT' && creditCard) {
      const period = calculateStatementPeriod(
        input.occurredOn,
        creditCard.closingDay,
        creditCard.dueDay,
      );
      const statement = await upsertStatementForCard(
        tx,
        userId,
        creditCard.id,
        period,
      );
      statementId = statement.id;
      settlementOnDate = statement.dueOn;
    } else {
      settlementOnDate = input.settlementOn
        ? parseIsoDateToUtc(input.settlementOn)
        : occurredOnDate;
    }

    const record = await tx.transaction.create({
      data: {
        userId,
        type: input.type,
        status: input.status,
        amountCents,
        description: input.description,
        notes: input.notes ?? null,
        occurredOn: occurredOnDate,
        settlementOn: settlementOnDate,
        paymentMethod: input.paymentMethod,
        categoryId: input.categoryId,
        accountId: input.accountId ?? null,
        creditCardId: creditCard ? creditCard.id : null,
        statementId,
      },
      include: transactionSummaryInclude,
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'TRANSACTION',
      entityId: record.id,
      action: 'CREATE',
      newValues: toTransactionDto(record),
      context,
    });

    return record;
  });

  return toTransactionDto(created);
}

export async function createInstallmentPurchase(
  userId: string,
  input: CreateInstallmentsBody,
  context: AuditContext,
): Promise<CreateInstallmentsResultDto> {
  const totalAmountCents = toBigIntCents(input.totalAmountCents);
  const installmentAmounts = splitInstallments(
    totalAmountCents,
    input.totalInstallments,
  );

  await assertCategoryAccess(prisma, userId, input.categoryId);
  const creditCard = await assertCreditCardOwnership(
    prisma,
    userId,
    input.creditCardId,
  );

  const purchaseDate = parseIsoDateToUtc(input.purchaseOn);
  const periods = calculateInstallmentStatementPeriods(
    input.purchaseOn,
    creditCard.closingDay,
    creditCard.dueDay,
    input.totalInstallments,
  );

  const result = await prisma.$transaction(async (tx) => {
    const group = await tx.installmentGroup.create({
      data: {
        userId,
        description: input.description,
        totalAmountCents,
        totalInstallments: input.totalInstallments,
        purchaseOn: purchaseDate,
        creditCardId: creditCard.id,
      },
    });

    const createdTransactions = [];

    for (let i = 0; i < input.totalInstallments; i += 1) {
      const period = periods[i]!;
      const amount = installmentAmounts[i]!;

      const statement = await upsertStatementForCard(
        tx,
        userId,
        creditCard.id,
        period,
      );

      const record = await tx.transaction.create({
        data: {
          userId,
          type: 'EXPENSE',
          status: input.status,
          amountCents: amount,
          description: input.description,
          notes: input.notes ?? null,
          occurredOn: purchaseDate,
          settlementOn: statement.dueOn,
          paymentMethod: 'CREDIT',
          categoryId: input.categoryId,
          creditCardId: creditCard.id,
          statementId: statement.id,
          installmentGroupId: group.id,
          installmentNumber: i + 1,
          totalInstallments: input.totalInstallments,
        },
        include: transactionSummaryInclude,
      });

      createdTransactions.push(record);
    }

    await createAuditLog(tx, {
      userId,
      entityType: 'INSTALLMENT_GROUP',
      entityId: group.id,
      action: 'CREATE',
      newValues: {
        installmentGroup: toInstallmentGroupDto(group),
        installmentIds: createdTransactions.map((t) => t.id),
      },
      context,
    });

    return {
      group,
      transactions: createdTransactions,
    };
  });

  return {
    installmentGroup: toInstallmentGroupDto(result.group),
    transactions: result.transactions.map(toTransactionDto),
  };
}

export async function updateTransaction(
  userId: string,
  transactionId: string,
  input: UpdateTransactionBody,
  context: AuditContext,
): Promise<TransactionDto> {
  const existing = await prisma.transaction.findFirst({
    where: {
      id: transactionId,
      userId,
      deletedAt: null,
    },
    include: transactionSummaryInclude,
  });

  if (!existing) {
    throw notFound('Transação não encontrada.');
  }

  const nextStatus = input.status ?? existing.status;
  const nextAmountCents =
    input.amountCents !== undefined
      ? toNullableBigIntCents(input.amountCents)
      : existing.amountCents;

  if (nextStatus === 'CONFIRMED' && (nextAmountCents === null || nextAmountCents <= 0n)) {
    throw validationError(
      'Transações com status CONFIRMED exigem amountCents maior que zero.',
    );
  }

  const nextPaymentMethod = input.paymentMethod ?? existing.paymentMethod;
  const nextCreditCardId =
    input.creditCardId !== undefined
      ? input.creditCardId
      : existing.creditCardId;

  if (nextPaymentMethod === 'CREDIT' && !nextCreditCardId) {
    throw validationError(
      'Transações com paymentMethod CREDIT exigem creditCardId.',
    );
  }

  if (input.categoryId !== undefined) {
    await assertCategoryAccess(prisma, userId, input.categoryId);
  }

  if (input.accountId) {
    await assertAccountOwnership(prisma, userId, input.accountId);
  }

  const creditCard = nextCreditCardId
    ? await assertCreditCardOwnership(prisma, userId, nextCreditCardId)
    : null;

  const nextOccurredOnIso =
    input.occurredOn ?? formatUtcDateToIso(existing.occurredOn);
  const nextOccurredOnDate = parseIsoDateToUtc(nextOccurredOnIso);

  const shouldRecomputeStatement =
    nextPaymentMethod === 'CREDIT' &&
    creditCard !== null &&
    existing.installmentGroupId === null &&
    (input.paymentMethod !== undefined ||
      input.creditCardId !== undefined ||
      input.occurredOn !== undefined ||
      existing.statementId === null);

  const updated = await prisma.$transaction(async (tx) => {
    let nextStatementId = existing.statementId;
    let nextSettlementOnDate = input.settlementOn
      ? parseIsoDateToUtc(input.settlementOn)
      : existing.settlementOn;

    if (nextPaymentMethod !== 'CREDIT') {
      nextStatementId = null;
    } else if (shouldRecomputeStatement && creditCard) {
      const period = calculateStatementPeriod(
        nextOccurredOnIso,
        creditCard.closingDay,
        creditCard.dueDay,
      );
      const statement = await upsertStatementForCard(
        tx,
        userId,
        creditCard.id,
        period,
      );
      nextStatementId = statement.id;
      nextSettlementOnDate = statement.dueOn;
    }

    const record = await tx.transaction.update({
      where: { id: existing.id },
      data: {
        ...(input.type !== undefined ? { type: input.type } : {}),
        status: nextStatus,
        amountCents: nextAmountCents,
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        occurredOn: nextOccurredOnDate,
        settlementOn: nextSettlementOnDate,
        paymentMethod: nextPaymentMethod,
        ...(input.categoryId !== undefined
          ? { categoryId: input.categoryId }
          : {}),
        ...(input.accountId !== undefined
          ? { accountId: input.accountId }
          : {}),
        creditCardId: nextCreditCardId,
        statementId: nextStatementId,
      },
      include: transactionSummaryInclude,
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'TRANSACTION',
      entityId: record.id,
      action: 'UPDATE',
      oldValues: toTransactionDto(existing),
      newValues: toTransactionDto(record),
      context,
    });

    return record;
  });

  return toTransactionDto(updated);
}

export async function confirmTransaction(
  userId: string,
  transactionId: string,
  input: ConfirmTransactionBody,
  context: AuditContext,
): Promise<TransactionDto> {
  const existing = await prisma.transaction.findFirst({
    where: {
      id: transactionId,
      userId,
      deletedAt: null,
    },
    include: transactionSummaryInclude,
  });

  if (!existing) {
    throw notFound('Transação não encontrada.');
  }

  if (existing.status === 'CANCELLED') {
    throw conflict('Não é possível confirmar uma transação cancelada.');
  }

  const finalAmountCents =
    input.amountCents !== undefined
      ? toBigIntCents(input.amountCents)
      : existing.amountCents;

  if (finalAmountCents === null || finalAmountCents <= 0n) {
    throw validationError(
      'Para confirmar esta transação é obrigatório informar amountCents maior que zero.',
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.transaction.update({
      where: { id: existing.id },
      data: {
        status: 'CONFIRMED',
        amountCents: finalAmountCents,
        ...(input.settlementOn !== undefined
          ? { settlementOn: parseIsoDateToUtc(input.settlementOn) }
          : {}),
      },
      include: transactionSummaryInclude,
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'TRANSACTION',
      entityId: record.id,
      action: 'CONFIRM',
      oldValues: toTransactionDto(existing),
      newValues: toTransactionDto(record),
      context,
    });

    return record;
  });

  return toTransactionDto(updated);
}

export async function cancelTransaction(
  userId: string,
  transactionId: string,
  context: AuditContext,
): Promise<TransactionDto> {
  const existing = await prisma.transaction.findFirst({
    where: {
      id: transactionId,
      userId,
      deletedAt: null,
    },
    include: transactionSummaryInclude,
  });

  if (!existing) {
    throw notFound('Transação não encontrada.');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.transaction.update({
      where: { id: existing.id },
      data: {
        status: 'CANCELLED',
      },
      include: transactionSummaryInclude,
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'TRANSACTION',
      entityId: record.id,
      action: 'CANCEL',
      oldValues: toTransactionDto(existing),
      newValues: toTransactionDto(record),
      context,
    });

    return record;
  });

  return toTransactionDto(updated);
}

export async function deleteTransaction(
  userId: string,
  transactionId: string,
  context: AuditContext,
): Promise<void> {
  const existing = await prisma.transaction.findFirst({
    where: {
      id: transactionId,
      userId,
      deletedAt: null,
    },
    include: transactionSummaryInclude,
  });

  if (!existing) {
    throw notFound('Transação não encontrada.');
  }

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.transaction.update({
      where: { id: existing.id },
      data: { deletedAt: now },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'TRANSACTION',
      entityId: existing.id,
      action: 'DELETE',
      oldValues: toTransactionDto(existing),
      newValues: { deletedAt: now.toISOString() },
      context,
    });
  });
}

export async function deleteInstallmentGroup(
  userId: string,
  installmentGroupId: string,
  context: AuditContext,
): Promise<void> {
  const group = await prisma.installmentGroup.findFirst({
    where: {
      id: installmentGroupId,
      userId,
    },
  });

  if (!group) {
    throw notFound('Grupo de parcelamento não encontrado.');
  }

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    const deleted = await tx.transaction.updateMany({
      where: {
        installmentGroupId: group.id,
        userId,
        deletedAt: null,
      },
      data: {
        deletedAt: now,
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'INSTALLMENT_GROUP',
      entityId: group.id,
      action: 'DELETE',
      oldValues: toInstallmentGroupDto(group),
      newValues: {
        deletedAt: now.toISOString(),
        deletedTransactionsCount: deleted.count,
      },
      context,
    });
  });
}
