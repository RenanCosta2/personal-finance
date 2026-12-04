import {
  Prisma,
  type FinancialGoal,
  type GoalStatus,
  type GoalType,
} from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { createAuditLog, type AuditContext } from '../../lib/audit.js';
import {
  formatUtcDateToIso,
  getCurrentUtcMonth,
  getMonthRangeUtc,
  parseIsoDateToUtc,
} from '../../lib/date.js';
import { conflict, notFound, validationError } from '../../lib/errors.js';
import {
  toBigIntCents,
  toSafeNumberCents,
  toSignedBigIntCents,
  toSignedSafeNumberCents,
} from '../../lib/money.js';
import {
  computeAvailableForWishlist,
  computeLongTermGoalProgress,
} from '../../domain/goals-wishlist.js';
import { materializeUserRecurrences } from '../recurrences/recurrences.service.js';
import type {
  ContributeGoalBody,
  CreateGoalBody,
  ListGoalsQuery,
  UpdateGoalBody,
} from './goals.schemas.js';

export interface FinancialGoalDto {
  id: string;
  type: GoalType;
  status: GoalStatus;
  name: string;
  targetAmountCents: number;
  currentAmountCents: number;
  currency: string;
  referenceYear: number | null;
  referenceMonth: number | null;
  targetOn: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LongTermGoalOverviewDto extends FinancialGoalDto {
  remainingAmountCents: number;
  progressPercentage: number;
  monthsRemaining: number;
  suggestedMonthlyContributionCents: number;
}

export interface MonthlySavingsOverviewDto {
  goal: FinancialGoalDto;
  isDefault: boolean;
  targetAmountCents: number;
  projectedSavingsCents: number;
  percentage: number;
  remainingToGoalCents: number;
  isOnTrack: boolean;
}

export interface MonthlySpendingCapOverviewDto {
  goal: FinancialGoalDto;
  isDefault: boolean;
  targetAmountCents: number;
  expenseTotalCents: number;
  percentage: number;
  remainingBudgetCents: number;
  isExceeded: boolean;
}

export interface GoalsOverviewDto {
  month: string;
  monthlyFlow: {
    incomeConfirmedCents: number;
    incomePendingCents: number;
    incomeTotalCents: number;
    expenseConfirmedCents: number;
    expensePendingCents: number;
    expenseTotalCents: number;
    confirmedSavingsCents: number;
    projectedSavingsCents: number;
    undefinedPendingCount: number;
    availableForWishlistCents: number;
  };
  monthlySavings: MonthlySavingsOverviewDto | null;
  monthlySpendingCap: MonthlySpendingCapOverviewDto | null;
  longTermGoals: LongTermGoalOverviewDto[];
}

export interface MonthlyGoalContextBigInt {
  month: string;
  incomeConfirmed: bigint;
  incomePending: bigint;
  incomeTotal: bigint;
  expenseConfirmed: bigint;
  expensePending: bigint;
  expenseTotal: bigint;
  confirmedSavings: bigint;
  projectedSavings: bigint;
  undefinedPendingCount: number;
  monthlySavingsGoal: FinancialGoal | null;
  monthlySpendingCapGoal: FinancialGoal | null;
  availableForWishlist: bigint;
}

export function toFinancialGoalDto(goal: FinancialGoal): FinancialGoalDto {
  return {
    id: goal.id,
    type: goal.type,
    status: goal.status,
    name: goal.name,
    targetAmountCents: toSafeNumberCents(goal.targetAmountCents),
    currentAmountCents: toSafeNumberCents(goal.currentAmountCents),
    currency: goal.currency,
    referenceYear: goal.referenceYear,
    referenceMonth: goal.referenceMonth,
    targetOn: goal.targetOn ? formatUtcDateToIso(goal.targetOn) : null,
    notes: goal.notes,
    createdAt: goal.createdAt.toISOString(),
    updatedAt: goal.updatedAt.toISOString(),
  };
}

function validateGoalTypeInvariants(params: {
  type: GoalType;
  referenceYear: number | null;
  referenceMonth: number | null;
  targetOn: string | null;
}): void {
  const hasYear = params.referenceYear !== null;
  const hasMonth = params.referenceMonth !== null;

  if (hasYear !== hasMonth) {
    throw validationError(
      'referenceYear e referenceMonth devem ser informados juntos ou ambos omitidos/null.',
    );
  }

  if (params.type === 'LONG_TERM_SAVINGS') {
    if (params.targetOn === null) {
      throw validationError(
        'Metas do tipo LONG_TERM_SAVINGS exigem targetOn (YYYY-MM-DD).',
      );
    }
    if (hasYear || hasMonth) {
      throw validationError(
        'Metas do tipo LONG_TERM_SAVINGS não aceitam referenceYear/referenceMonth.',
      );
    }
  } else {
    if (params.targetOn !== null) {
      throw validationError(
        'Metas mensais (MONTHLY_SAVINGS / MONTHLY_SPENDING_CAP) não aceitam targetOn.',
      );
    }
  }
}

async function resolveActiveMonthlyGoal(
  userId: string,
  type: 'MONTHLY_SAVINGS' | 'MONTHLY_SPENDING_CAP',
  year: number,
  month: number,
): Promise<FinancialGoal | null> {
  const overrideGoal = await prisma.financialGoal.findFirst({
    where: {
      userId,
      type,
      referenceYear: year,
      referenceMonth: month,
      status: 'ACTIVE',
      deletedAt: null,
    },
  });

  if (overrideGoal) {
    return overrideGoal;
  }

  return prisma.financialGoal.findFirst({
    where: {
      userId,
      type,
      referenceYear: null,
      referenceMonth: null,
      status: 'ACTIVE',
      deletedAt: null,
    },
  });
}

export async function computeMonthlyGoalContext(
  userId: string,
  monthInput?: string,
): Promise<MonthlyGoalContextBigInt> {
  const month = monthInput ?? getCurrentUtcMonth();
  const range = getMonthRangeUtc(month);

  await materializeUserRecurrences(userId, range.toIso, {
    enforceMaxLimit: false,
  });

  const [transactions, monthlySavingsGoal, monthlySpendingCapGoal] =
    await Promise.all([
      prisma.transaction.findMany({
        where: {
          userId,
          deletedAt: null,
          status: { not: 'CANCELLED' },
          settlementOn: {
            gte: range.from,
            lte: range.to,
          },
        },
        select: {
          type: true,
          status: true,
          amountCents: true,
        },
      }),
      resolveActiveMonthlyGoal(
        userId,
        'MONTHLY_SAVINGS',
        range.year,
        range.month,
      ),
      resolveActiveMonthlyGoal(
        userId,
        'MONTHLY_SPENDING_CAP',
        range.year,
        range.month,
      ),
    ]);

  let incomeConfirmed = 0n;
  let incomePending = 0n;
  let expenseConfirmed = 0n;
  let expensePending = 0n;
  let undefinedPendingCount = 0;

  for (const tx of transactions) {
    if (tx.status === 'PENDING' && tx.amountCents === null) {
      undefinedPendingCount += 1;
    }

    const amount = tx.amountCents ?? 0n;
    if (tx.type === 'INCOME') {
      if (tx.status === 'CONFIRMED') {
        incomeConfirmed += amount;
      } else {
        incomePending += amount;
      }
    } else if (tx.status === 'CONFIRMED') {
      expenseConfirmed += amount;
    } else {
      expensePending += amount;
    }
  }

  const incomeTotal = incomeConfirmed + incomePending;
  const expenseTotal = expenseConfirmed + expensePending;
  const confirmedSavings = incomeConfirmed - expenseConfirmed;
  const projectedSavings = incomeTotal - expenseTotal;

  const availableForWishlist = computeAvailableForWishlist({
    incomeTotalCents: incomeTotal,
    expenseTotalCents: expenseTotal,
    monthlySavingsTargetCents: monthlySavingsGoal
      ? monthlySavingsGoal.targetAmountCents
      : null,
    monthlySpendingCapCents: monthlySpendingCapGoal
      ? monthlySpendingCapGoal.targetAmountCents
      : null,
  });

  return {
    month,
    incomeConfirmed,
    incomePending,
    incomeTotal,
    expenseConfirmed,
    expensePending,
    expenseTotal,
    confirmedSavings,
    projectedSavings,
    undefinedPendingCount,
    monthlySavingsGoal,
    monthlySpendingCapGoal,
    availableForWishlist,
  };
}

export async function listGoals(
  userId: string,
  query: ListGoalsQuery,
): Promise<FinancialGoalDto[]> {
  const goals = await prisma.financialGoal.findMany({
    where: {
      userId,
      deletedAt: null,
      ...(query.type ? { type: query.type } : {}),
      ...(query.status
        ? { status: query.status }
        : query.includeArchived
          ? {}
          : { status: { not: 'ARCHIVED' } }),
    },
    orderBy: [
      { status: 'asc' },
      { type: 'asc' },
      { referenceYear: 'desc' },
      { referenceMonth: 'desc' },
      { targetOn: 'asc' },
      { createdAt: 'desc' },
    ],
  });

  return goals.map(toFinancialGoalDto);
}

export async function getGoalsOverview(
  userId: string,
  monthInput?: string,
): Promise<GoalsOverviewDto> {
  const ctx = await computeMonthlyGoalContext(userId, monthInput);

  const longTermRecords = await prisma.financialGoal.findMany({
    where: {
      userId,
      type: 'LONG_TERM_SAVINGS',
      status: { in: ['ACTIVE', 'COMPLETED'] },
      deletedAt: null,
    },
    orderBy: [{ status: 'asc' }, { targetOn: 'asc' }, { createdAt: 'desc' }],
  });

  let monthlySavings: MonthlySavingsOverviewDto | null = null;
  if (ctx.monthlySavingsGoal) {
    const target = ctx.monthlySavingsGoal.targetAmountCents;
    const percentage =
      ctx.projectedSavings <= 0n
        ? 0
        : Number((ctx.projectedSavings * 10000n) / target) / 100;
    const remainingToGoal =
      target > ctx.projectedSavings ? target - ctx.projectedSavings : 0n;

    monthlySavings = {
      goal: toFinancialGoalDto(ctx.monthlySavingsGoal),
      isDefault: ctx.monthlySavingsGoal.referenceYear === null,
      targetAmountCents: toSafeNumberCents(target),
      projectedSavingsCents: toSignedSafeNumberCents(ctx.projectedSavings),
      percentage,
      remainingToGoalCents: toSafeNumberCents(remainingToGoal),
      isOnTrack: ctx.projectedSavings >= target,
    };
  }

  let monthlySpendingCap: MonthlySpendingCapOverviewDto | null = null;
  if (ctx.monthlySpendingCapGoal) {
    const target = ctx.monthlySpendingCapGoal.targetAmountCents;
    const percentage = Number((ctx.expenseTotal * 10000n) / target) / 100;
    const remainingBudget = target - ctx.expenseTotal;

    monthlySpendingCap = {
      goal: toFinancialGoalDto(ctx.monthlySpendingCapGoal),
      isDefault: ctx.monthlySpendingCapGoal.referenceYear === null,
      targetAmountCents: toSafeNumberCents(target),
      expenseTotalCents: toSafeNumberCents(ctx.expenseTotal),
      percentage,
      remainingBudgetCents: toSignedSafeNumberCents(remainingBudget),
      isExceeded: ctx.expenseTotal > target,
    };
  }

  const longTermGoals: LongTermGoalOverviewDto[] = longTermRecords.map(
    (goal) => {
      const targetOnIso = formatUtcDateToIso(goal.targetOn!);
      const progress = computeLongTermGoalProgress({
        targetAmountCents: goal.targetAmountCents,
        currentAmountCents: goal.currentAmountCents,
        targetOnIso,
        referenceMonth: ctx.month,
      });

      return {
        ...toFinancialGoalDto(goal),
        remainingAmountCents: toSafeNumberCents(progress.remainingAmountCents),
        progressPercentage: progress.progressPercentage,
        monthsRemaining: progress.monthsRemaining,
        suggestedMonthlyContributionCents: toSafeNumberCents(
          progress.suggestedMonthlyContributionCents,
        ),
      };
    },
  );

  return {
    month: ctx.month,
    monthlyFlow: {
      incomeConfirmedCents: toSafeNumberCents(ctx.incomeConfirmed),
      incomePendingCents: toSafeNumberCents(ctx.incomePending),
      incomeTotalCents: toSafeNumberCents(ctx.incomeTotal),
      expenseConfirmedCents: toSafeNumberCents(ctx.expenseConfirmed),
      expensePendingCents: toSafeNumberCents(ctx.expensePending),
      expenseTotalCents: toSafeNumberCents(ctx.expenseTotal),
      confirmedSavingsCents: toSignedSafeNumberCents(ctx.confirmedSavings),
      projectedSavingsCents: toSignedSafeNumberCents(ctx.projectedSavings),
      undefinedPendingCount: ctx.undefinedPendingCount,
      availableForWishlistCents: toSignedSafeNumberCents(
        ctx.availableForWishlist,
      ),
    },
    monthlySavings,
    monthlySpendingCap,
    longTermGoals,
  };
}

export async function createGoal(
  userId: string,
  input: CreateGoalBody,
  context: AuditContext,
): Promise<FinancialGoalDto> {
  const referenceYear = input.referenceYear ?? null;
  const referenceMonth = input.referenceMonth ?? null;
  const targetOnIso = input.targetOn ?? null;

  validateGoalTypeInvariants({
    type: input.type,
    referenceYear,
    referenceMonth,
    targetOn: targetOnIso,
  });

  const targetAmountCents = toBigIntCents(input.targetAmountCents);
  const currentAmountCents = toBigIntCents(input.currentAmountCents);
  const initialStatus: GoalStatus =
    input.type === 'LONG_TERM_SAVINGS' &&
    currentAmountCents >= targetAmountCents
      ? 'COMPLETED'
      : 'ACTIVE';

  try {
    const created = await prisma.$transaction(async (tx) => {
      if (input.replaceExisting && input.type !== 'LONG_TERM_SAVINGS') {
        await tx.financialGoal.updateMany({
          where: {
            userId,
            type: input.type,
            referenceYear,
            referenceMonth,
            status: 'ACTIVE',
            deletedAt: null,
          },
          data: {
            status: 'ARCHIVED',
          },
        });
      }

      const record = await tx.financialGoal.create({
        data: {
          userId,
          type: input.type,
          status: initialStatus,
          name: input.name,
          targetAmountCents,
          currentAmountCents,
          referenceYear,
          referenceMonth,
          targetOn: targetOnIso ? parseIsoDateToUtc(targetOnIso) : null,
          notes: input.notes ?? null,
        },
      });

      await createAuditLog(tx, {
        userId,
        entityType: 'FINANCIAL_GOAL',
        entityId: record.id,
        action: 'CREATE',
        newValues: toFinancialGoalDto(record),
        context,
      });

      return record;
    });

    return toFinancialGoalDto(created);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw conflict(
        'Já existe uma meta mensal ativa para este tipo e período. Edite a meta existente ou utilize replaceExisting: true.',
      );
    }
    throw error;
  }
}

export async function updateGoal(
  userId: string,
  goalId: string,
  input: UpdateGoalBody,
  context: AuditContext,
): Promise<FinancialGoalDto> {
  const existing = await prisma.financialGoal.findFirst({
    where: {
      id: goalId,
      userId,
      deletedAt: null,
    },
  });

  if (!existing) {
    throw notFound('Meta financeira não encontrada.');
  }

  const nextTargetOnIso =
    input.targetOn !== undefined
      ? input.targetOn
      : existing.targetOn
        ? formatUtcDateToIso(existing.targetOn)
        : null;

  validateGoalTypeInvariants({
    type: existing.type,
    referenceYear: existing.referenceYear,
    referenceMonth: existing.referenceMonth,
    targetOn: nextTargetOnIso,
  });

  const nextTargetAmountCents =
    input.targetAmountCents !== undefined
      ? toBigIntCents(input.targetAmountCents)
      : existing.targetAmountCents;
  const nextCurrentAmountCents =
    input.currentAmountCents !== undefined
      ? toBigIntCents(input.currentAmountCents)
      : existing.currentAmountCents;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const record = await tx.financialGoal.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          targetAmountCents: nextTargetAmountCents,
          currentAmountCents: nextCurrentAmountCents,
          ...(input.targetOn !== undefined
            ? {
                targetOn: input.targetOn
                  ? parseIsoDateToUtc(input.targetOn)
                  : null,
              }
            : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });

      await createAuditLog(tx, {
        userId,
        entityType: 'FINANCIAL_GOAL',
        entityId: record.id,
        action: 'UPDATE',
        oldValues: toFinancialGoalDto(existing),
        newValues: toFinancialGoalDto(record),
        context,
      });

      return record;
    });

    return toFinancialGoalDto(updated);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw conflict(
        'Já existe outra meta mensal ativa para este mesmo tipo e período.',
      );
    }
    throw error;
  }
}

export async function contributeToGoal(
  userId: string,
  goalId: string,
  input: ContributeGoalBody,
  context: AuditContext,
): Promise<FinancialGoalDto> {
  const existing = await prisma.financialGoal.findFirst({
    where: {
      id: goalId,
      userId,
      deletedAt: null,
    },
  });

  if (!existing) {
    throw notFound('Meta financeira não encontrada.');
  }

  if (existing.type !== 'LONG_TERM_SAVINGS') {
    throw validationError(
      'Aportes e retiradas são permitidos apenas para metas do tipo LONG_TERM_SAVINGS.',
    );
  }

  if (existing.status === 'ARCHIVED') {
    throw conflict(
      'Não é possível registrar movimentação em uma meta arquivada.',
    );
  }

  const delta = toSignedBigIntCents(input.deltaCents);
  const nextCurrent = existing.currentAmountCents + delta;

  if (nextCurrent < 0n) {
    throw validationError(
      'O valor acumulado da meta não pode ficar negativo após a retirada.',
    );
  }

  const nextStatus: GoalStatus =
    nextCurrent >= existing.targetAmountCents ? 'COMPLETED' : 'ACTIVE';

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.financialGoal.update({
      where: { id: existing.id },
      data: {
        currentAmountCents: nextCurrent,
        status: nextStatus,
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'FINANCIAL_GOAL',
      entityId: record.id,
      action: 'GOAL_CONTRIBUTE',
      oldValues: {
        currentAmountCents: toSafeNumberCents(existing.currentAmountCents),
        status: existing.status,
      },
      newValues: {
        deltaCents: input.deltaCents,
        currentAmountCents: toSafeNumberCents(record.currentAmountCents),
        status: record.status,
      },
      context,
    });

    return record;
  });

  return toFinancialGoalDto(updated);
}

export async function deleteGoal(
  userId: string,
  goalId: string,
  context: AuditContext,
): Promise<void> {
  const existing = await prisma.financialGoal.findFirst({
    where: {
      id: goalId,
      userId,
      deletedAt: null,
    },
  });

  if (!existing) {
    throw notFound('Meta financeira não encontrada.');
  }

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.financialGoal.update({
      where: { id: existing.id },
      data: {
        deletedAt: now,
        status: 'ARCHIVED',
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'FINANCIAL_GOAL',
      entityId: existing.id,
      action: 'DELETE',
      oldValues: toFinancialGoalDto(existing),
      newValues: { deletedAt: now.toISOString(), status: 'ARCHIVED' },
      context,
    });
  });
}
