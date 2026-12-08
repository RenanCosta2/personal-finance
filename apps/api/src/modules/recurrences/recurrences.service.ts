import {
  Prisma,
  type PaymentMethod,
  type RecurrenceFrequency,
  type RecurrenceIntervalUnit,
  type TransactionType,
} from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { createAuditLog, type AuditContext } from '../../lib/audit.js';
import {
  formatUtcDateToIso,
  getEndOfCurrentUtcMonthIso,
  getMaxMaterializationDateIso,
  parseIsoDateToUtc,
} from '../../lib/date.js';
import { notFound, validationError } from '../../lib/errors.js';
import {
  toNullableBigIntCents,
  toNullableSafeNumberCents,
} from '../../lib/money.js';
import {
  assertAccountOwnership,
  assertCategoryAccess,
  assertCreditCardOwnership,
} from '../../lib/ownership.js';
import type {
  AccountSummaryDto,
  CategorySummaryDto,
  CreditCardSummaryDto,
} from '../../lib/mappers.js';
import { generateOccurrenceDates } from '../../domain/recurrences.js';
import {
  calculateStatementPeriod,
  type StatementPeriod,
} from '../../domain/statements.js';
import {
  buildStatementPeriodKey,
  ensureStatementsForCardBatch,
} from '../statements/statements.service.js';
import type {
  CreateRecurrenceBody,
  UpdateRecurrenceBody,
} from './recurrences.schemas.js';

const recurrenceSummaryInclude = {
  category: {
    select: {
      id: true,
      name: true,
      type: true,
      icon: true,
      color: true,
      isSystem: true,
    },
  },
  account: {
    select: {
      id: true,
      name: true,
      type: true,
      color: true,
    },
  },
  creditCard: {
    select: {
      id: true,
      name: true,
      lastFourDigits: true,
    },
  },
} satisfies Prisma.RecurrenceRuleInclude;

type RecurrenceWithRelations = Prisma.RecurrenceRuleGetPayload<{
  include: typeof recurrenceSummaryInclude;
}>;

export interface RecurrenceRuleDto {
  id: string;
  type: TransactionType;
  description: string;
  defaultAmountCents: number | null;
  isAmountUndefined: boolean;
  currency: string;
  categoryId: string;
  accountId: string | null;
  creditCardId: string | null;
  paymentMethod: PaymentMethod;
  frequency: RecurrenceFrequency;
  intervalValue: number;
  intervalUnit: RecurrenceIntervalUnit | null;
  startOn: string;
  endOn: string | null;
  dayOfMonth: number | null;
  isActive: boolean;
  category: CategorySummaryDto;
  account: AccountSummaryDto | null;
  creditCard: CreditCardSummaryDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaterializationResultDto {
  until: string;
  createdCount: number;
  skippedCount: number;
}

function toRecurrenceDto(rule: RecurrenceWithRelations): RecurrenceRuleDto {
  return {
    id: rule.id,
    type: rule.type,
    description: rule.description,
    defaultAmountCents: toNullableSafeNumberCents(rule.defaultAmountCents),
    isAmountUndefined: rule.isAmountUndefined,
    currency: rule.currency,
    categoryId: rule.categoryId,
    accountId: rule.accountId,
    creditCardId: rule.creditCardId,
    paymentMethod: rule.paymentMethod,
    frequency: rule.frequency,
    intervalValue: rule.intervalValue,
    intervalUnit: rule.intervalUnit,
    startOn: formatUtcDateToIso(rule.startOn),
    endOn: rule.endOn ? formatUtcDateToIso(rule.endOn) : null,
    dayOfMonth: rule.dayOfMonth,
    isActive: rule.isActive,
    category: {
      id: rule.category.id,
      name: rule.category.name,
      type: rule.category.type,
      icon: rule.category.icon,
      color: rule.category.color,
      isSystem: rule.category.isSystem,
    },
    account: rule.account
      ? {
          id: rule.account.id,
          name: rule.account.name,
          type: rule.account.type,
          color: rule.account.color,
        }
      : null,
    creditCard: rule.creditCard
      ? {
          id: rule.creditCard.id,
          name: rule.creditCard.name,
          lastFourDigits: rule.creditCard.lastFourDigits,
        }
      : null,
    createdAt: rule.createdAt.toISOString(),
    updatedAt: rule.updatedAt.toISOString(),
  };
}

function validateRecurrenceInvariants(params: {
  isAmountUndefined: boolean;
  defaultAmountCents: bigint | null;
  frequency: RecurrenceFrequency;
  intervalUnit: RecurrenceIntervalUnit | null;
  paymentMethod: PaymentMethod;
  creditCardId: string | null;
  startOnIso: string;
  endOnIso: string | null;
}): void {
  if (params.isAmountUndefined && params.defaultAmountCents !== null) {
    throw validationError(
      'Quando isAmountUndefined for true, defaultAmountCents deve ser null.',
    );
  }

  if (!params.isAmountUndefined && params.defaultAmountCents === null) {
    throw validationError(
      'Informe defaultAmountCents positivo ou marque isAmountUndefined como true.',
    );
  }

  if (params.frequency === 'CUSTOM' && params.intervalUnit === null) {
    throw validationError(
      'Recorrência com frequência CUSTOM exige intervalUnit.',
    );
  }

  if (params.paymentMethod === 'CREDIT' && params.creditCardId === null) {
    throw validationError(
      'Recorrência com paymentMethod CREDIT exige creditCardId.',
    );
  }

  if (params.endOnIso !== null && params.endOnIso < params.startOnIso) {
    throw validationError('endOn deve ser maior ou igual a startOn.');
  }
}

export async function listRecurrences(
  userId: string,
  includeInactive: boolean,
): Promise<RecurrenceRuleDto[]> {
  const rules = await prisma.recurrenceRule.findMany({
    where: {
      userId,
      deletedAt: null,
      ...(includeInactive ? {} : { isActive: true }),
    },
    include: recurrenceSummaryInclude,
    orderBy: [{ isActive: 'desc' }, { startOn: 'asc' }, { description: 'asc' }],
  });

  return rules.map(toRecurrenceDto);
}

export async function createRecurrence(
  userId: string,
  input: CreateRecurrenceBody,
  context: AuditContext,
): Promise<RecurrenceRuleDto> {
  const defaultAmountCents = input.isAmountUndefined
    ? null
    : toNullableBigIntCents(input.defaultAmountCents);

  validateRecurrenceInvariants({
    isAmountUndefined: input.isAmountUndefined,
    defaultAmountCents:
      input.isAmountUndefined &&
      input.defaultAmountCents !== undefined &&
      input.defaultAmountCents !== null
        ? BigInt(input.defaultAmountCents)
        : defaultAmountCents,
    frequency: input.frequency,
    intervalUnit: input.intervalUnit ?? null,
    paymentMethod: input.paymentMethod,
    creditCardId: input.creditCardId ?? null,
    startOnIso: input.startOn,
    endOnIso: input.endOn ?? null,
  });

  await assertCategoryAccess(prisma, userId, input.categoryId);
  if (input.accountId) {
    await assertAccountOwnership(prisma, userId, input.accountId);
  }
  if (input.creditCardId) {
    await assertCreditCardOwnership(prisma, userId, input.creditCardId);
  }

  const created = await prisma.$transaction(async (tx) => {
    const rule = await tx.recurrenceRule.create({
      data: {
        userId,
        type: input.type,
        description: input.description,
        defaultAmountCents,
        isAmountUndefined: input.isAmountUndefined,
        categoryId: input.categoryId,
        accountId: input.accountId ?? null,
        creditCardId: input.creditCardId ?? null,
        paymentMethod: input.paymentMethod,
        frequency: input.frequency,
        intervalValue: input.intervalValue,
        intervalUnit: input.intervalUnit ?? null,
        startOn: parseIsoDateToUtc(input.startOn),
        endOn: input.endOn ? parseIsoDateToUtc(input.endOn) : null,
        dayOfMonth: input.dayOfMonth ?? null,
        isActive: input.isActive,
      },
      include: recurrenceSummaryInclude,
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'RECURRENCE_RULE',
      entityId: rule.id,
      action: 'CREATE',
      newValues: toRecurrenceDto(rule),
      context,
    });

    return rule;
  });

  return toRecurrenceDto(created);
}

export async function updateRecurrence(
  userId: string,
  recurrenceId: string,
  input: UpdateRecurrenceBody,
  context: AuditContext,
): Promise<RecurrenceRuleDto> {
  const existing = await prisma.recurrenceRule.findFirst({
    where: {
      id: recurrenceId,
      userId,
      deletedAt: null,
    },
    include: recurrenceSummaryInclude,
  });

  if (!existing) {
    throw notFound('Regra de recorrência não encontrada.');
  }

  const nextIsAmountUndefined =
    input.isAmountUndefined ?? existing.isAmountUndefined;
  const nextDefaultAmountCents =
    input.defaultAmountCents !== undefined
      ? toNullableBigIntCents(input.defaultAmountCents)
      : nextIsAmountUndefined
        ? null
        : existing.defaultAmountCents;
  const nextFrequency = input.frequency ?? existing.frequency;
  const nextIntervalUnit =
    input.intervalUnit !== undefined
      ? input.intervalUnit
      : existing.intervalUnit;
  const nextPaymentMethod = input.paymentMethod ?? existing.paymentMethod;
  const nextCreditCardId =
    input.creditCardId !== undefined
      ? input.creditCardId
      : existing.creditCardId;
  const nextStartOnIso =
    input.startOn ?? formatUtcDateToIso(existing.startOn);
  const nextEndOnIso =
    input.endOn !== undefined
      ? input.endOn
      : existing.endOn
        ? formatUtcDateToIso(existing.endOn)
        : null;

  validateRecurrenceInvariants({
    isAmountUndefined: nextIsAmountUndefined,
    defaultAmountCents: nextDefaultAmountCents,
    frequency: nextFrequency,
    intervalUnit: nextIntervalUnit,
    paymentMethod: nextPaymentMethod,
    creditCardId: nextCreditCardId,
    startOnIso: nextStartOnIso,
    endOnIso: nextEndOnIso,
  });

  if (input.categoryId !== undefined) {
    await assertCategoryAccess(prisma, userId, input.categoryId);
  }
  if (input.accountId) {
    await assertAccountOwnership(prisma, userId, input.accountId);
  }
  if (input.creditCardId) {
    await assertCreditCardOwnership(prisma, userId, input.creditCardId);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rule = await tx.recurrenceRule.update({
      where: { id: existing.id },
      data: {
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        defaultAmountCents: nextDefaultAmountCents,
        isAmountUndefined: nextIsAmountUndefined,
        ...(input.categoryId !== undefined
          ? { categoryId: input.categoryId }
          : {}),
        ...(input.accountId !== undefined
          ? { accountId: input.accountId }
          : {}),
        ...(input.creditCardId !== undefined
          ? { creditCardId: input.creditCardId }
          : {}),
        ...(input.paymentMethod !== undefined
          ? { paymentMethod: input.paymentMethod }
          : {}),
        ...(input.frequency !== undefined
          ? { frequency: input.frequency }
          : {}),
        ...(input.intervalValue !== undefined
          ? { intervalValue: input.intervalValue }
          : {}),
        ...(input.intervalUnit !== undefined
          ? { intervalUnit: input.intervalUnit }
          : {}),
        ...(input.startOn !== undefined
          ? { startOn: parseIsoDateToUtc(input.startOn) }
          : {}),
        ...(input.endOn !== undefined
          ? { endOn: input.endOn ? parseIsoDateToUtc(input.endOn) : null }
          : {}),
        ...(input.dayOfMonth !== undefined
          ? { dayOfMonth: input.dayOfMonth }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: recurrenceSummaryInclude,
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'RECURRENCE_RULE',
      entityId: rule.id,
      action: 'UPDATE',
      oldValues: toRecurrenceDto(existing),
      newValues: toRecurrenceDto(rule),
      context,
    });

    return rule;
  });

  return toRecurrenceDto(updated);
}

export async function deleteRecurrence(
  userId: string,
  recurrenceId: string,
  context: AuditContext,
): Promise<void> {
  const existing = await prisma.recurrenceRule.findFirst({
    where: {
      id: recurrenceId,
      userId,
      deletedAt: null,
    },
    include: recurrenceSummaryInclude,
  });

  if (!existing) {
    throw notFound('Regra de recorrência não encontrada.');
  }

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.recurrenceRule.update({
      where: { id: existing.id },
      data: {
        deletedAt: now,
        isActive: false,
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'RECURRENCE_RULE',
      entityId: existing.id,
      action: 'DELETE',
      oldValues: toRecurrenceDto(existing),
      newValues: { deletedAt: now.toISOString(), isActive: false },
      context,
    });
  });
}

export async function materializeUserRecurrences(
  userId: string,
  untilIso?: string,
  options?: { enforceMaxLimit?: boolean },
): Promise<MaterializationResultDto> {
  const maxIso = getMaxMaterializationDateIso();
  const requestedUntilIso = untilIso ?? getEndOfCurrentUtcMonthIso();

  let effectiveUntilIso = requestedUntilIso;
  if (requestedUntilIso > maxIso) {
    if (options?.enforceMaxLimit) {
      throw validationError(
        `Data limite de materialização não pode ultrapassar 12 meses (${maxIso}).`,
      );
    }
    effectiveUntilIso = maxIso;
  }

  const untilDate = parseIsoDateToUtc(effectiveUntilIso);

  const rules = await prisma.recurrenceRule.findMany({
    where: {
      userId,
      deletedAt: null,
      isActive: true,
      startOn: { lte: untilDate },
    },
    include: {
      creditCard: true,
    },
  });

  if (rules.length === 0) {
    return {
      until: effectiveUntilIso,
      createdCount: 0,
      skippedCount: 0,
    };
  }

  const ruleOccurrences: Array<{
    rule: (typeof rules)[number];
    dates: string[];
  }> = [];

  for (const rule of rules) {
    if (
      rule.paymentMethod === 'CREDIT' &&
      (!rule.creditCard || rule.creditCard.deletedAt !== null)
    ) {
      continue;
    }

    const occurrenceDates = generateOccurrenceDates(
      {
        frequency: rule.frequency,
        intervalValue: rule.intervalValue,
        intervalUnit: rule.intervalUnit,
        startOn: formatUtcDateToIso(rule.startOn),
        endOn: rule.endOn ? formatUtcDateToIso(rule.endOn) : null,
        dayOfMonth: rule.dayOfMonth,
      },
      effectiveUntilIso,
    );

    if (occurrenceDates.length > 0) {
      ruleOccurrences.push({ rule, dates: occurrenceDates });
    }
  }

  if (ruleOccurrences.length === 0) {
    return {
      until: effectiveUntilIso,
      createdCount: 0,
      skippedCount: 0,
    };
  }

  const existingTransactions = await prisma.transaction.findMany({
    where: {
      userId,
      recurrenceRuleId: {
        in: ruleOccurrences.map((entry) => entry.rule.id),
      },
      deletedAt: null,
      recurrenceOccurrenceOn: {
        lte: untilDate,
      },
    },
    select: {
      recurrenceRuleId: true,
      recurrenceOccurrenceOn: true,
    },
  });

  const existingSet = new Set<string>();
  for (const tx of existingTransactions) {
    if (tx.recurrenceRuleId && tx.recurrenceOccurrenceOn) {
      existingSet.add(
        `${tx.recurrenceRuleId}:${formatUtcDateToIso(tx.recurrenceOccurrenceOn)}`,
      );
    }
  }

  let skippedCount = 0;

  interface PendingOccurrence {
    rule: (typeof rules)[number];
    occIso: string;
    occDate: Date;
    statementPeriod: StatementPeriod | null;
  }

  const missingOccurrences: PendingOccurrence[] = [];
  const periodsByCard = new Map<string, StatementPeriod[]>();

  for (const { rule, dates } of ruleOccurrences) {
    for (const occIso of dates) {
      if (existingSet.has(`${rule.id}:${occIso}`)) {
        skippedCount += 1;
        continue;
      }

      const occDate = parseIsoDateToUtc(occIso);
      let statementPeriod: StatementPeriod | null = null;

      if (rule.paymentMethod === 'CREDIT' && rule.creditCard) {
        statementPeriod = calculateStatementPeriod(
          occIso,
          rule.creditCard.closingDay,
          rule.creditCard.dueDay,
        );
        const list = periodsByCard.get(rule.creditCard.id) ?? [];
        list.push(statementPeriod);
        periodsByCard.set(rule.creditCard.id, list);
      }

      missingOccurrences.push({
        rule,
        occIso,
        occDate,
        statementPeriod,
      });
    }
  }

  if (missingOccurrences.length === 0) {
    return {
      until: effectiveUntilIso,
      createdCount: 0,
      skippedCount,
    };
  }

  const statementsByCard = new Map<
    string,
    Awaited<ReturnType<typeof ensureStatementsForCardBatch>>
  >();

  for (const [creditCardId, periods] of periodsByCard.entries()) {
    const map = await ensureStatementsForCardBatch(
      prisma,
      userId,
      creditCardId,
      periods,
    );
    statementsByCard.set(creditCardId, map);
  }

  const rowsToInsert: Prisma.TransactionCreateManyInput[] =
    missingOccurrences.map(({ rule, occDate, statementPeriod }) => {
      let statementId: string | null = null;
      let settlementOn = occDate;

      if (
        rule.paymentMethod === 'CREDIT' &&
        rule.creditCard &&
        statementPeriod
      ) {
        const key = buildStatementPeriodKey(
          statementPeriod.referenceYear,
          statementPeriod.referenceMonth,
        );
        const statement = statementsByCard.get(rule.creditCard.id)?.get(key);
        if (statement) {
          statementId = statement.id;
          settlementOn = statement.dueOn;
        }
      }

      return {
        userId,
        type: rule.type,
        status: 'PENDING',
        amountCents: rule.isAmountUndefined ? null : rule.defaultAmountCents,
        currency: rule.currency,
        description: rule.description,
        occurredOn: occDate,
        settlementOn,
        paymentMethod: rule.paymentMethod,
        categoryId: rule.categoryId,
        accountId: rule.accountId,
        creditCardId: rule.creditCardId,
        statementId,
        recurrenceRuleId: rule.id,
        recurrenceOccurrenceOn: occDate,
      };
    });

  const inserted = await prisma.transaction.createMany({
    data: rowsToInsert,
    skipDuplicates: true,
  });

  const createdCount = inserted.count;
  skippedCount += rowsToInsert.length - inserted.count;

  return {
    until: effectiveUntilIso,
    createdCount,
    skippedCount,
  };
}
