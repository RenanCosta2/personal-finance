import {
  Prisma,
  type CreditCard,
  type PaymentMethod,
  type RecurrenceFrequency,
  type RecurrenceIntervalUnit,
  type RecurrenceRule,
  type TransactionType,
} from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  createAuditLog,
  type AuditContext,
  type PrismaClientOrTx,
} from '../../lib/audit.js';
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
  DeleteRecurrenceTransactionsMode,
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

type RecurrenceWithCreditCard = RecurrenceRule & {
  creditCard: CreditCard | null;
};

const notPaidStatementFilter: Prisma.TransactionWhereInput = {
  OR: [{ statementId: null }, { statement: { status: { not: 'PAID' } } }],
};

const paidStatementFilter: Prisma.TransactionWhereInput = {
  statement: { status: 'PAID' },
};

const MATERIALIZATION_CACHE_TTL_MS = 5 * 60_000;
const MATERIALIZATION_CACHE_MAX_SIZE = 2000;

interface MaterializationCacheEntry {
  maxUntilIso: string;
  expiresAt: number;
}

interface InFlightMaterialization {
  untilIso: string;
  promise: Promise<MaterializationResultDto>;
}

const materializationCache = new Map<string, MaterializationCacheEntry>();
const inFlightByUser = new Map<string, InFlightMaterialization>();
const cacheVersionByUser = new Map<string, number>();

const materializationStats = {
  dbExecutions: 0,
  cacheHits: 0,
  inFlightDedups: 0,
};

export function getRecurrenceMaterializationCacheStats(): {
  dbExecutions: number;
  cacheHits: number;
  inFlightDedups: number;
} {
  return { ...materializationStats };
}

function pruneMaterializationCache(nowMs: number): void {
  if (materializationCache.size <= MATERIALIZATION_CACHE_MAX_SIZE) {
    return;
  }

  for (const [key, entry] of materializationCache.entries()) {
    if (entry.expiresAt <= nowMs) {
      materializationCache.delete(key);
    }
  }

  if (materializationCache.size > MATERIALIZATION_CACHE_MAX_SIZE) {
    materializationCache.clear();
    cacheVersionByUser.clear();
  }
}

export function invalidateRecurrenceMaterializationCache(userId: string): void {
  const nextVersion = (cacheVersionByUser.get(userId) ?? 0) + 1;
  cacheVersionByUser.set(userId, nextVersion);
  materializationCache.delete(userId);
  inFlightByUser.delete(userId);
}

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

export interface UpdateRecurrenceSyncDto {
  updatedPendingCount: number;
  deletedPendingCount: number;
  recreatedPendingCount: number;
}

export interface UpdateRecurrenceResultDto {
  data: RecurrenceRuleDto;
  sync: UpdateRecurrenceSyncDto;
}

export interface DeleteRecurrenceResultDto {
  deletedRecurrenceId: string;
  deleteTransactions: DeleteRecurrenceTransactionsMode;
  deletedTransactionsCount: number;
  preservedPaidTransactionsCount: number;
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

async function materializeRulesBatch(
  db: PrismaClientOrTx,
  userId: string,
  rules: RecurrenceWithCreditCard[],
  effectiveUntilIso: string,
): Promise<MaterializationResultDto> {
  if (rules.length === 0) {
    return {
      until: effectiveUntilIso,
      createdCount: 0,
      skippedCount: 0,
    };
  }

  const untilDate = parseIsoDateToUtc(effectiveUntilIso);
  const ruleOccurrences: Array<{
    rule: RecurrenceWithCreditCard;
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

  const existingTransactions = await db.transaction.findMany({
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
    rule: RecurrenceWithCreditCard;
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
      db,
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

  const inserted = await db.transaction.createMany({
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
  const creditCard = input.creditCardId
    ? await assertCreditCardOwnership(prisma, userId, input.creditCardId)
    : null;

  const resolvedAccountId =
    input.accountId !== undefined
      ? input.accountId
      : input.paymentMethod === 'CREDIT' && creditCard
        ? (creditCard.accountId ?? null)
        : null;

  const created = await prisma.$transaction(
    async (tx) => {
      const rule = await tx.recurrenceRule.create({
        data: {
          userId,
          type: input.type,
          description: input.description,
          defaultAmountCents,
          isAmountUndefined: input.isAmountUndefined,
          categoryId: input.categoryId,
          accountId: resolvedAccountId,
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
    },
    { maxWait: 10_000, timeout: 15_000 },
  );

  invalidateRecurrenceMaterializationCache(userId);

  return toRecurrenceDto(created);
}

export async function updateRecurrence(
  userId: string,
  recurrenceId: string,
  input: UpdateRecurrenceBody,
  context: AuditContext,
): Promise<UpdateRecurrenceResultDto> {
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
  const nextIntervalValue = input.intervalValue ?? existing.intervalValue;
  const nextIntervalUnit =
    input.intervalUnit !== undefined
      ? input.intervalUnit
      : existing.intervalUnit;
  const nextPaymentMethod = input.paymentMethod ?? existing.paymentMethod;
  const nextCreditCardId =
    input.creditCardId !== undefined
      ? input.creditCardId
      : existing.creditCardId;
  const existingStartOnIso = formatUtcDateToIso(existing.startOn);
  const existingEndOnIso = existing.endOn
    ? formatUtcDateToIso(existing.endOn)
    : null;
  const nextStartOnIso = input.startOn ?? existingStartOnIso;
  const nextEndOnIso =
    input.endOn !== undefined ? input.endOn : existingEndOnIso;
  const nextDayOfMonth =
    input.dayOfMonth !== undefined ? input.dayOfMonth : existing.dayOfMonth;
  const nextIsActive = input.isActive ?? existing.isActive;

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
  const creditCard = nextCreditCardId
    ? await assertCreditCardOwnership(prisma, userId, nextCreditCardId)
    : null;

  const shouldInheritCardAccount =
    input.accountId === undefined &&
    nextPaymentMethod === 'CREDIT' &&
    creditCard !== null &&
    (existing.paymentMethod !== 'CREDIT' ||
      existing.creditCardId !== nextCreditCardId ||
      existing.accountId === null);

  const nextAccountId =
    input.accountId !== undefined
      ? input.accountId
      : shouldInheritCardAccount
        ? (creditCard.accountId ?? null)
        : existing.accountId;

  const scheduleOrPaymentChanged =
    nextFrequency !== existing.frequency ||
    nextIntervalValue !== existing.intervalValue ||
    nextIntervalUnit !== existing.intervalUnit ||
    nextStartOnIso !== existingStartOnIso ||
    nextEndOnIso !== existingEndOnIso ||
    nextDayOfMonth !== existing.dayOfMonth ||
    nextPaymentMethod !== existing.paymentMethod ||
    nextCreditCardId !== existing.creditCardId;

  const metadataOrAmountChanged =
    (input.type !== undefined && input.type !== existing.type) ||
    (input.description !== undefined &&
      input.description !== existing.description) ||
    nextIsAmountUndefined !== existing.isAmountUndefined ||
    nextDefaultAmountCents !== existing.defaultAmountCents ||
    (input.categoryId !== undefined &&
      input.categoryId !== existing.categoryId) ||
    nextAccountId !== existing.accountId;

  const wasPaused = existing.isActive && !nextIsActive;
  const wasReactivated = !existing.isActive && nextIsActive;

  const result = await prisma.$transaction(
    async (tx) => {
      const now = new Date();
      let updatedPendingCount = 0;
      let deletedPendingCount = 0;
      let recreatedPendingCount = 0;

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
          accountId: nextAccountId,
          creditCardId: nextCreditCardId,
          paymentMethod: nextPaymentMethod,
          frequency: nextFrequency,
          intervalValue: nextIntervalValue,
          intervalUnit: nextIntervalUnit,
          startOn: parseIsoDateToUtc(nextStartOnIso),
          endOn: nextEndOnIso ? parseIsoDateToUtc(nextEndOnIso) : null,
          dayOfMonth: nextDayOfMonth,
          isActive: nextIsActive,
        },
        include: recurrenceSummaryInclude,
      });

      if (input.syncPending) {
        const editablePendingWhere: Prisma.TransactionWhereInput = {
          userId,
          recurrenceRuleId: existing.id,
          deletedAt: null,
          status: 'PENDING',
          ...notPaidStatementFilter,
        };

        if (wasPaused) {
          // Caso A: regra pausada -> soft delete das pendências não-pagas
          const deleted = await tx.transaction.updateMany({
            where: editablePendingWhere,
            data: { deletedAt: now },
          });
          deletedPendingCount = deleted.count;
        } else if (
          rule.isActive &&
          (scheduleOrPaymentChanged || wasReactivated)
        ) {
          // Caso B: mudança de agenda/pagamento/cartão ou reativação -> recriar pendências
          const maxPendingAgg = await tx.transaction.aggregate({
            where: editablePendingWhere,
            _max: {
              recurrenceOccurrenceOn: true,
            },
          });

          const deleted = await tx.transaction.updateMany({
            where: editablePendingWhere,
            data: { deletedAt: now },
          });
          deletedPendingCount = deleted.count;

          const endOfCurrentMonthIso = getEndOfCurrentUtcMonthIso();
          const maxPrevIso = maxPendingAgg._max.recurrenceOccurrenceOn
            ? formatUtcDateToIso(maxPendingAgg._max.recurrenceOccurrenceOn)
            : null;
          const targetUntilIso =
            maxPrevIso && maxPrevIso > endOfCurrentMonthIso
              ? maxPrevIso
              : endOfCurrentMonthIso;
          const maxAllowedIso = getMaxMaterializationDateIso();
          const effectiveUntilIso =
            targetUntilIso > maxAllowedIso ? maxAllowedIso : targetUntilIso;

          const ruleWithCard: RecurrenceWithCreditCard = {
            ...rule,
            creditCard,
          };

          const rematerialized = await materializeRulesBatch(
            tx,
            userId,
            [ruleWithCard],
            effectiveUntilIso,
          );
          recreatedPendingCount = rematerialized.createdCount;
        } else if (rule.isActive && metadataOrAmountChanged) {
          // Caso C: apenas metadados/valor -> atualizar pendências em lote
          const updated = await tx.transaction.updateMany({
            where: editablePendingWhere,
            data: {
              type: rule.type,
              description: rule.description,
              amountCents: rule.isAmountUndefined
                ? null
                : rule.defaultAmountCents,
              categoryId: rule.categoryId,
              accountId: rule.accountId,
            },
          });
          updatedPendingCount = updated.count;
        }
      }

      const sync: UpdateRecurrenceSyncDto = {
        updatedPendingCount,
        deletedPendingCount,
        recreatedPendingCount,
      };

      await createAuditLog(tx, {
        userId,
        entityType: 'RECURRENCE_RULE',
        entityId: rule.id,
        action: 'UPDATE',
        oldValues: toRecurrenceDto(existing),
        newValues: {
          ...toRecurrenceDto(rule),
          syncPending: input.syncPending,
          ...sync,
        },
        context,
      });

      return { rule, sync };
    },
    { maxWait: 10_000, timeout: 15_000 },
  );

  invalidateRecurrenceMaterializationCache(userId);

  return {
    data: toRecurrenceDto(result.rule),
    sync: result.sync,
  };
}

export async function deleteRecurrence(
  userId: string,
  recurrenceId: string,
  deleteTransactions: DeleteRecurrenceTransactionsMode,
  context: AuditContext,
): Promise<DeleteRecurrenceResultDto> {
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

  const deletedResult = await prisma.$transaction(
    async (tx) => {
      const now = new Date();
      await tx.recurrenceRule.update({
        where: { id: existing.id },
        data: {
          deletedAt: now,
          isActive: false,
        },
      });

      let deletedTransactionsCount = 0;
      let preservedPaidTransactionsCount = 0;

      if (deleteTransactions === 'PENDING_ONLY') {
        const baseWhere: Prisma.TransactionWhereInput = {
          userId,
          recurrenceRuleId: existing.id,
          deletedAt: null,
          status: 'PENDING',
        };

        preservedPaidTransactionsCount = await tx.transaction.count({
          where: {
            ...baseWhere,
            ...paidStatementFilter,
          },
        });

        const deleted = await tx.transaction.updateMany({
          where: {
            ...baseWhere,
            ...notPaidStatementFilter,
          },
          data: { deletedAt: now },
        });
        deletedTransactionsCount = deleted.count;
      } else if (deleteTransactions === 'ALL') {
        const baseWhere: Prisma.TransactionWhereInput = {
          userId,
          recurrenceRuleId: existing.id,
          deletedAt: null,
        };

        preservedPaidTransactionsCount = await tx.transaction.count({
          where: {
            ...baseWhere,
            ...paidStatementFilter,
          },
        });

        const deleted = await tx.transaction.updateMany({
          where: {
            ...baseWhere,
            ...notPaidStatementFilter,
          },
          data: { deletedAt: now },
        });
        deletedTransactionsCount = deleted.count;
      }

      const result: DeleteRecurrenceResultDto = {
        deletedRecurrenceId: existing.id,
        deleteTransactions,
        deletedTransactionsCount,
        preservedPaidTransactionsCount,
      };

      await createAuditLog(tx, {
        userId,
        entityType: 'RECURRENCE_RULE',
        entityId: existing.id,
        action: 'DELETE',
        oldValues: toRecurrenceDto(existing),
        newValues: {
          deletedAt: now.toISOString(),
          isActive: false,
          deleteTransactions,
          deletedTransactionsCount,
          preservedPaidTransactionsCount,
        },
        context,
      });

      return result;
    },
    { maxWait: 10_000, timeout: 15_000 },
  );

  invalidateRecurrenceMaterializationCache(userId);

  return deletedResult;
}

export async function materializeUserRecurrences(
  userId: string,
  untilIso?: string,
  options?: { enforceMaxLimit?: boolean; force?: boolean },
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

  const force = options?.force === true;
  const nowMs = Date.now();

  if (!force) {
    const cached = materializationCache.get(userId);
    if (
      cached &&
      cached.expiresAt > nowMs &&
      cached.maxUntilIso >= effectiveUntilIso
    ) {
      materializationStats.cacheHits += 1;
      return {
        until: effectiveUntilIso,
        createdCount: 0,
        skippedCount: 0,
      };
    }

    const inFlight = inFlightByUser.get(userId);
    if (inFlight && inFlight.untilIso >= effectiveUntilIso) {
      materializationStats.inFlightDedups += 1;
      await inFlight.promise;
      return {
        until: effectiveUntilIso,
        createdCount: 0,
        skippedCount: 0,
      };
    }
  }

  const startVersion = cacheVersionByUser.get(userId) ?? 0;

  const executionPromise = (async (): Promise<MaterializationResultDto> => {
    materializationStats.dbExecutions += 1;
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

    const result = await materializeRulesBatch(
      prisma,
      userId,
      rules,
      effectiveUntilIso,
    );

    if ((cacheVersionByUser.get(userId) ?? 0) === startVersion) {
      const finishMs = Date.now();
      pruneMaterializationCache(finishMs);
      const prev = materializationCache.get(userId);
      const maxUntilIso =
        prev &&
        prev.expiresAt > finishMs &&
        prev.maxUntilIso > effectiveUntilIso
          ? prev.maxUntilIso
          : effectiveUntilIso;
      materializationCache.set(userId, {
        maxUntilIso,
        expiresAt: finishMs + MATERIALIZATION_CACHE_TTL_MS,
      });
    }

    return result;
  })();

  const currentInFlight = inFlightByUser.get(userId);
  if (!currentInFlight || effectiveUntilIso >= currentInFlight.untilIso) {
    inFlightByUser.set(userId, {
      untilIso: effectiveUntilIso,
      promise: executionPromise,
    });
  }

  try {
    return await executionPromise;
  } finally {
    if (inFlightByUser.get(userId)?.promise === executionPromise) {
      inFlightByUser.delete(userId);
    }
  }
}
