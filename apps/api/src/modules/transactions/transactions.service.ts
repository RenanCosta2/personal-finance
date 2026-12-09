import { Prisma, type InstallmentGroup } from '@prisma/client';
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
import {
  buildStatementPeriodKey,
  ensureStatementsForCardBatch,
  upsertStatementForCard,
} from '../statements/statements.service.js';
import { materializeUserRecurrences } from '../recurrences/recurrences.service.js';
import type {
  ConfirmTransactionBody,
  CreateInstallmentsBody,
  CreateTransactionBody,
  ListTransactionsQuery,
  UpdateInstallmentGroupBody,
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

export interface InstallmentGroupDetailDto {
  installmentGroup: InstallmentGroupDto;
  transactions: TransactionDto[];
  hasPaidStatement: boolean;
}

export interface TransactionsSummaryDto {
  totalCount: number;
  incomeConfirmedCents: number;
  incomePendingCents: number;
  incomeTotalCents: number;
  expenseConfirmedCents: number;
  expensePendingCents: number;
  expenseTotalCents: number;
  netTotalCents: number;
  undefinedAmountCount: number;
  cancelledCount: number;
}

function mergeSingleAndMulti<T>(single?: T, multi?: T[]): T[] | undefined {
  const combined: T[] = [];
  if (single !== undefined) {
    combined.push(single);
  }
  if (multi !== undefined) {
    combined.push(...multi);
  }
  if (combined.length === 0) {
    return undefined;
  }
  return Array.from(new Set(combined));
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
): Promise<{
  data: TransactionDto[];
  meta: PaginationMeta;
  summary: TransactionsSummaryDto;
}> {
  const andConditions: Prisma.TransactionWhereInput[] = [];
  let materializeUntilIso: string | undefined;

  if (query.months && query.months.length > 0) {
    const sortedMonths = [...query.months].sort();
    const ranges = sortedMonths.map((m) => getMonthRangeUtc(m));
    materializeUntilIso = ranges[ranges.length - 1]!.toIso;

    if (ranges.length === 1) {
      const only = ranges[0]!;
      const filter = { gte: only.from, lte: only.to };
      andConditions.push(
        query.dateMode === 'occurred'
          ? { occurredOn: filter }
          : { settlementOn: filter },
      );
    } else {
      andConditions.push({
        OR: ranges.map((range) => {
          const filter = { gte: range.from, lte: range.to };
          return query.dateMode === 'occurred'
            ? { occurredOn: filter }
            : { settlementOn: filter };
        }),
      });
    }
  } else if (query.month) {
    const range = getMonthRangeUtc(query.month);
    materializeUntilIso = range.toIso;
    const filter = { gte: range.from, lte: range.to };
    andConditions.push(
      query.dateMode === 'occurred'
        ? { occurredOn: filter }
        : { settlementOn: filter },
    );
  } else {
    let fromDate: Date | undefined;
    let toDate: Date | undefined;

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

    if (fromDate || toDate) {
      const filter: Prisma.DateTimeFilter = {
        ...(fromDate ? { gte: fromDate } : {}),
        ...(toDate ? { lte: toDate } : {}),
      };
      andConditions.push(
        query.dateMode === 'occurred'
          ? { occurredOn: filter }
          : { settlementOn: filter },
      );
    }
  }

  if (materializeUntilIso) {
    await materializeUserRecurrences(userId, materializeUntilIso, {
      enforceMaxLimit: false,
    });
  }

  const types = mergeSingleAndMulti(query.type, query.types);
  const statuses = mergeSingleAndMulti(query.status, query.statuses);
  const categoryIds = mergeSingleAndMulti(query.categoryId, query.categoryIds);
  const accountIds = mergeSingleAndMulti(query.accountId, query.accountIds);
  const creditCardIds = mergeSingleAndMulti(
    query.creditCardId,
    query.creditCardIds,
  );
  const paymentMethods = mergeSingleAndMulti(
    query.paymentMethod,
    query.paymentMethods,
  );

  if (query.search) {
    andConditions.push({
      OR: [
        { description: { contains: query.search, mode: 'insensitive' } },
        { notes: { contains: query.search, mode: 'insensitive' } },
      ],
    });
  }

  const where: Prisma.TransactionWhereInput = {
    userId,
    deletedAt: null,
    ...(andConditions.length > 0 ? { AND: andConditions } : {}),
    ...(types ? { type: types.length === 1 ? types[0] : { in: types } } : {}),
    ...(statuses
      ? { status: statuses.length === 1 ? statuses[0] : { in: statuses } }
      : {}),
    ...(categoryIds
      ? {
          categoryId:
            categoryIds.length === 1 ? categoryIds[0] : { in: categoryIds },
        }
      : {}),
    ...(accountIds
      ? {
          accountId:
            accountIds.length === 1 ? accountIds[0] : { in: accountIds },
        }
      : {}),
    ...(creditCardIds
      ? {
          creditCardId:
            creditCardIds.length === 1
              ? creditCardIds[0]
              : { in: creditCardIds },
        }
      : {}),
    ...(query.statementId ? { statementId: query.statementId } : {}),
    ...(paymentMethods
      ? {
          paymentMethod:
            paymentMethods.length === 1
              ? paymentMethods[0]
              : { in: paymentMethods },
        }
      : {}),
  };

  const skip = (query.page - 1) * query.pageSize;

  const [total, records, groupedTotals, undefinedAmountCount] =
    await Promise.all([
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
      prisma.transaction.groupBy({
        by: ['type', 'status'],
        where,
        orderBy: [{ type: 'asc' }, { status: 'asc' }],
        _sum: {
          amountCents: true,
        },
        _count: {
          _all: true,
        },
      }),
      prisma.transaction.count({
        where: {
          AND: [
            where,
            {
              status: { not: 'CANCELLED' },
              amountCents: null,
            },
          ],
        },
      }),
    ]);

  let incomeConfirmed = 0n;
  let incomePending = 0n;
  let expenseConfirmed = 0n;
  let expensePending = 0n;
  let cancelledCount = 0;

  for (const row of groupedTotals) {
    const rowCount =
      typeof row._count === 'object' && row._count !== null
        ? (row._count._all ?? 0)
        : 0;

    if (row.status === 'CANCELLED') {
      cancelledCount += rowCount;
      continue;
    }

    const sum = row._sum?.amountCents ?? 0n;
    if (row.type === 'INCOME') {
      if (row.status === 'CONFIRMED') {
        incomeConfirmed += sum;
      } else {
        incomePending += sum;
      }
    } else if (row.status === 'CONFIRMED') {
      expenseConfirmed += sum;
    } else {
      expensePending += sum;
    }
  }

  const incomeTotal = incomeConfirmed + incomePending;
  const expenseTotal = expenseConfirmed + expensePending;

  return {
    data: records.map(toTransactionDto),
    meta: buildPaginationMeta(query.page, query.pageSize, total),
    summary: {
      totalCount: total,
      incomeConfirmedCents: toSafeNumberCents(incomeConfirmed),
      incomePendingCents: toSafeNumberCents(incomePending),
      incomeTotalCents: toSafeNumberCents(incomeTotal),
      expenseConfirmedCents: toSafeNumberCents(expenseConfirmed),
      expensePendingCents: toSafeNumberCents(expensePending),
      expenseTotalCents: toSafeNumberCents(expenseTotal),
      netTotalCents: toSafeNumberCents(incomeTotal - expenseTotal),
      undefinedAmountCount,
      cancelledCount,
    },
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

  const [, , creditCard] = await Promise.all([
    assertCategoryAccess(prisma, userId, input.categoryId),
    input.accountId
      ? assertAccountOwnership(prisma, userId, input.accountId)
      : Promise.resolve(null),
    input.creditCardId
      ? assertCreditCardOwnership(prisma, userId, input.creditCardId)
      : Promise.resolve(null),
  ]);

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

    const resolvedAccountId =
      input.accountId !== undefined
        ? input.accountId
        : input.paymentMethod === 'CREDIT' && creditCard
          ? (creditCard.accountId ?? null)
          : null;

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
        accountId: resolvedAccountId,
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
  }, {
    maxWait: 10_000,
    timeout: 15_000,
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

  const [, creditCard] = await Promise.all([
    assertCategoryAccess(prisma, userId, input.categoryId),
    assertCreditCardOwnership(prisma, userId, input.creditCardId),
  ]);

  const purchaseDate = parseIsoDateToUtc(input.purchaseOn);
  const periods = calculateInstallmentStatementPeriods(
    input.purchaseOn,
    creditCard.closingDay,
    creditCard.dueDay,
    input.totalInstallments,
  );

  const result = await prisma.$transaction(
    async (tx) => {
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

      const statementsMap = await ensureStatementsForCardBatch(
        tx,
        userId,
        creditCard.id,
        periods,
      );

      const rows = periods.map((period, i) => {
        const periodKey = buildStatementPeriodKey(
          period.referenceYear,
          period.referenceMonth,
        );
        const statement = statementsMap.get(periodKey);
        if (!statement) {
          throw new Error(
            `Fatura ${periodKey} não encontrada após criação em lote.`,
          );
        }

        return {
          userId,
          type: 'EXPENSE' as const,
          status: input.status,
          amountCents: installmentAmounts[i]!,
          description: input.description,
          notes: input.notes ?? null,
          occurredOn: purchaseDate,
          settlementOn: statement.dueOn,
          paymentMethod: 'CREDIT' as const,
          categoryId: input.categoryId,
          accountId: creditCard.accountId ?? null,
          creditCardId: creditCard.id,
          statementId: statement.id,
          installmentGroupId: group.id,
          installmentNumber: i + 1,
          totalInstallments: input.totalInstallments,
        };
      });

      const createdTransactions = await tx.transaction.createManyAndReturn({
        data: rows,
        include: transactionSummaryInclude,
      });

      createdTransactions.sort(
        (a, b) => (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0),
      );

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
    },
    {
      maxWait: 10_000,
      timeout: 20_000,
    },
  );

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

  const [, , creditCard] = await Promise.all([
    input.categoryId !== undefined
      ? assertCategoryAccess(prisma, userId, input.categoryId)
      : Promise.resolve(null),
    input.accountId
      ? assertAccountOwnership(prisma, userId, input.accountId)
      : Promise.resolve(null),
    nextCreditCardId
      ? assertCreditCardOwnership(prisma, userId, nextCreditCardId)
      : Promise.resolve(null),
  ]);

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
  }, {
    maxWait: 10_000,
    timeout: 15_000,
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
  }, {
    maxWait: 10_000,
    timeout: 15_000,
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
  }, {
    maxWait: 10_000,
    timeout: 15_000,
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
  }, {
    maxWait: 10_000,
    timeout: 15_000,
  });
}

export async function getInstallmentGroupById(
  userId: string,
  installmentGroupId: string,
): Promise<InstallmentGroupDetailDto> {
  const group = await prisma.installmentGroup.findFirst({
    where: {
      id: installmentGroupId,
      userId,
    },
  });

  if (!group) {
    throw notFound('Grupo de parcelamento não encontrado.');
  }

  const transactions = await prisma.transaction.findMany({
    where: {
      installmentGroupId: group.id,
      userId,
      deletedAt: null,
    },
    include: {
      ...transactionSummaryInclude,
      statement: {
        select: {
          id: true,
          status: true,
        },
      },
    },
    orderBy: [{ installmentNumber: 'asc' }, { createdAt: 'asc' }],
  });

  const hasPaidStatement = transactions.some(
    (t) => t.status !== 'CANCELLED' && t.statement?.status === 'PAID',
  );

  return {
    installmentGroup: toInstallmentGroupDto(group),
    transactions: transactions.map(toTransactionDto),
    hasPaidStatement,
  };
}

export async function updateInstallmentGroup(
  userId: string,
  installmentGroupId: string,
  input: UpdateInstallmentGroupBody,
  context: AuditContext,
): Promise<InstallmentGroupDetailDto> {
  const group = await prisma.installmentGroup.findFirst({
    where: {
      id: installmentGroupId,
      userId,
    },
  });

  if (!group) {
    throw notFound('Grupo de parcelamento não encontrado.');
  }

  const activeInstallments = await prisma.transaction.findMany({
    where: {
      installmentGroupId: group.id,
      userId,
      deletedAt: null,
      status: { not: 'CANCELLED' },
    },
    include: {
      ...transactionSummaryInclude,
      statement: {
        select: {
          id: true,
          status: true,
        },
      },
    },
    orderBy: [{ installmentNumber: 'asc' }, { createdAt: 'asc' }],
  });

  if (activeInstallments.length === 0) {
    throw notFound(
      'Nenhuma parcela ativa encontrada para este grupo de parcelamento.',
    );
  }

  if (input.categoryId !== undefined) {
    await assertCategoryAccess(prisma, userId, input.categoryId);
  }

  const existingPurchaseOnIso = formatUtcDateToIso(group.purchaseOn);
  const nextPurchaseOnIso = input.purchaseOn ?? existingPurchaseOnIso;
  const purchaseOnChanged = nextPurchaseOnIso !== existingPurchaseOnIso;

  const creditCardChanged =
    input.creditCardId !== undefined &&
    input.creditCardId !== group.creditCardId;

  const nextTotalAmountCents =
    input.totalAmountCents !== undefined
      ? toBigIntCents(input.totalAmountCents)
      : group.totalAmountCents;
  const totalAmountChanged = nextTotalAmountCents !== group.totalAmountCents;

  const isStructuralChange =
    purchaseOnChanged || creditCardChanged || totalAmountChanged;

  const hasPaidStatement = activeInstallments.some(
    (t) => t.statement?.status === 'PAID',
  );

  if (isStructuralChange && hasPaidStatement) {
    throw conflict(
      'Não é possível alterar data, cartão ou valor de um parcelamento que já possui fatura paga. Você ainda pode editar descrição, categoria ou observações.',
    );
  }

  const targetCreditCardId = input.creditCardId ?? group.creditCardId;
  let targetCard: Awaited<ReturnType<typeof assertCreditCardOwnership>> | null =
    null;

  if (isStructuralChange) {
    if (!targetCreditCardId) {
      throw validationError(
        'Cartão de crédito é obrigatório para recalcular o parcelamento.',
      );
    }
    targetCard = await assertCreditCardOwnership(
      prisma,
      userId,
      targetCreditCardId,
    );
  } else if (input.creditCardId !== undefined) {
    await assertCreditCardOwnership(prisma, userId, input.creditCardId);
  }

  const recalculatedAmounts = totalAmountChanged
    ? splitInstallments(nextTotalAmountCents, group.totalInstallments)
    : null;

  const nextDescription = input.description ?? group.description;
  const nextPurchaseDate = parseIsoDateToUtc(nextPurchaseOnIso);

  const result = await prisma.$transaction(
    async (tx) => {
      let updatedGroup = group;

      if (!isStructuralChange) {
        if (input.description !== undefined) {
          updatedGroup = await tx.installmentGroup.update({
            where: { id: group.id },
            data: { description: nextDescription },
          });
        }

        await tx.transaction.updateMany({
          where: {
            installmentGroupId: group.id,
            userId,
            deletedAt: null,
            status: { not: 'CANCELLED' },
          },
          data: {
            ...(input.description !== undefined
              ? { description: input.description }
              : {}),
            ...(input.categoryId !== undefined
              ? { categoryId: input.categoryId }
              : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
          },
        });
      } else {
        const card = targetCard!;
        const periods = calculateInstallmentStatementPeriods(
          nextPurchaseOnIso,
          card.closingDay,
          card.dueDay,
          group.totalInstallments,
        );

        const statementsMap = await ensureStatementsForCardBatch(
          tx,
          userId,
          card.id,
          periods,
        );

        updatedGroup = await tx.installmentGroup.update({
          where: { id: group.id },
          data: {
            description: nextDescription,
            purchaseOn: nextPurchaseDate,
            creditCardId: card.id,
            totalAmountCents: nextTotalAmountCents,
          },
        });

        const valueRows = activeInstallments.map((installment) => {
          const index = (installment.installmentNumber ?? 1) - 1;
          const period = periods[index];
          if (!period) {
            throw validationError(
              `Parcela ${installment.installmentNumber ?? index + 1} fora do intervalo do parcelamento.`,
            );
          }

          const periodKey = buildStatementPeriodKey(
            period.referenceYear,
            period.referenceMonth,
          );
          const statement = statementsMap.get(periodKey);
          if (!statement) {
            throw new Error(
              `Fatura ${periodKey} não encontrada após criação em lote.`,
            );
          }

          const nextAmount = recalculatedAmounts
            ? recalculatedAmounts[index]!
            : installment.amountCents!;
          const nextCategoryId = input.categoryId ?? installment.categoryId;
          const nextNotes =
            input.notes !== undefined ? input.notes : installment.notes;
          const nextStatus = input.status ?? installment.status;
          const nextAccountId = card.accountId ?? null;

          return Prisma.sql`(
            ${installment.id}::uuid,
            ${nextPurchaseOnIso}::date,
            ${formatUtcDateToIso(statement.dueOn)}::date,
            ${statement.id}::uuid,
            ${card.id}::uuid,
            ${nextAccountId}::uuid,
            ${nextAmount}::bigint,
            ${nextDescription}::varchar(255),
            ${nextCategoryId}::uuid,
            ${nextNotes}::text,
            ${nextStatus}::transaction_status
          )`;
        });

        await tx.$executeRaw`
          UPDATE transactions AS t
          SET
            occurred_on = v.occurred_on,
            settlement_on = v.settlement_on,
            statement_id = v.statement_id,
            credit_card_id = v.credit_card_id,
            account_id = v.account_id,
            amount_cents = v.amount_cents,
            description = v.description,
            category_id = v.category_id,
            notes = v.notes,
            status = v.status,
            updated_at = NOW()
          FROM (VALUES ${Prisma.join(valueRows)}) AS v(
            id,
            occurred_on,
            settlement_on,
            statement_id,
            credit_card_id,
            account_id,
            amount_cents,
            description,
            category_id,
            notes,
            status
          )
          WHERE t.id = v.id
            AND t.user_id = ${userId}::uuid
            AND t.deleted_at IS NULL
        `;
      }

      const updatedTransactions = await tx.transaction.findMany({
        where: {
          installmentGroupId: group.id,
          userId,
          deletedAt: null,
        },
        include: {
          ...transactionSummaryInclude,
          statement: {
            select: {
              id: true,
              status: true,
            },
          },
        },
        orderBy: [{ installmentNumber: 'asc' }, { createdAt: 'asc' }],
      });

      await createAuditLog(tx, {
        userId,
        entityType: 'INSTALLMENT_GROUP',
        entityId: group.id,
        action: 'UPDATE',
        oldValues: {
          installmentGroup: toInstallmentGroupDto(group),
          activeInstallmentsCount: activeInstallments.length,
        },
        newValues: {
          installmentGroup: toInstallmentGroupDto(updatedGroup),
          updatedFields: Object.keys(input),
          structuralRecalculation: isStructuralChange,
        },
        context,
      });

      return {
        group: updatedGroup,
        transactions: updatedTransactions,
      };
    },
    {
      maxWait: 10_000,
      timeout: 20_000,
    },
  );

  const updatedHasPaidStatement = result.transactions.some(
    (t) => t.status !== 'CANCELLED' && t.statement?.status === 'PAID',
  );

  return {
    installmentGroup: toInstallmentGroupDto(result.group),
    transactions: result.transactions.map(toTransactionDto),
    hasPaidStatement: updatedHasPaidStatement,
  };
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
  }, {
    maxWait: 10_000,
    timeout: 15_000,
  });
}
