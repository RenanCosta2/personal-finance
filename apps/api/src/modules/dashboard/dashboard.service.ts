import type {
  PaymentMethod,
  Prisma,
  StatementStatus,
  TransactionType,
} from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  addUtcMonths,
  formatUtcDateToIso,
  formatYearMonth,
  getCurrentUtcMonth,
  getMonthRangeUtc,
  getTodayUtcIso,
  parseIsoDateToUtc,
  parseYearMonth,
} from '../../lib/date.js';
import {
  toNullableSafeNumberCents,
  toSafeNumberCents,
  toSignedSafeNumberCents,
} from '../../lib/money.js';
import { resolveEffectiveStatementStatus } from '../../domain/statements.js';
import { materializeUserRecurrences } from '../recurrences/recurrences.service.js';
import type {
  DashboardCashflowQuery,
  DashboardDateMode,
  DashboardStatus,
  DashboardSummaryQuery,
} from './dashboard.schemas.js';

export interface DashboardAppliedFiltersDto {
  types: TransactionType[];
  statuses: DashboardStatus[];
  categoryIds: string[];
  accountIds: string[];
  creditCardIds: string[];
  paymentMethods: PaymentMethod[];
}

export interface CategoryBreakdownItemDto {
  categoryId: string;
  name: string;
  color: string | null;
  icon: string | null;
  totalCents: number;
  percentage: number;
  count: number;
}

export interface DashboardStatementItemDto {
  statementId: string;
  creditCardId: string;
  cardName: string;
  status: StatementStatus;
  closingOn: string;
  dueOn: string;
  totalAmountCents: number;
  itemsCount: number;
}

export interface DashboardUpcomingPendingItemDto {
  id: string;
  description: string;
  type: TransactionType;
  amountCents: number | null;
  settlementOn: string;
  category: {
    id: string;
    name: string;
    color: string | null;
    icon: string | null;
  };
  paymentMethod: PaymentMethod;
}

export interface DashboardNetWorthDto {
  initialBalanceCents: number;
  initialBalanceOn: string;
  currentBalanceCents: number;
  periodEndConfirmedBalanceCents: number;
  periodEndProjectedBalanceCents: number;
}

export interface DashboardSummaryDto {
  period: {
    month: string;
    from: string;
    to: string;
    dateMode: DashboardDateMode;
  };
  totals: {
    incomeConfirmedCents: number;
    incomePendingCents: number;
    incomeTotalCents: number;
    expenseConfirmedCents: number;
    expensePendingCents: number;
    expenseTotalCents: number;
    balanceConfirmedCents: number;
    balanceProjectedCents: number;
    undefinedPendingCount: number;
  };
  netWorth: DashboardNetWorthDto | null;
  expensesByCategory: CategoryBreakdownItemDto[];
  incomesByCategory: CategoryBreakdownItemDto[];
  statements: DashboardStatementItemDto[];
  upcomingPending: DashboardUpcomingPendingItemDto[];
  appliedFilters: DashboardAppliedFiltersDto;
}

export interface CashflowMonthPointDto {
  month: string;
  incomeConfirmedCents: number;
  incomePendingCents: number;
  expenseConfirmedCents: number;
  expensePendingCents: number;
  balanceProjectedCents: number;
}

export interface DashboardCashflowDto {
  dateMode: DashboardDateMode;
  series: CashflowMonthPointDto[];
  appliedFilters: DashboardAppliedFiltersDto;
}

function buildAppliedFilters(query: {
  types?: TransactionType[];
  statuses?: DashboardStatus[];
  categoryIds?: string[];
  accountIds?: string[];
  creditCardIds?: string[];
  paymentMethods?: PaymentMethod[];
}): DashboardAppliedFiltersDto {
  return {
    types: query.types ?? [],
    statuses: query.statuses ?? [],
    categoryIds: query.categoryIds ?? [],
    accountIds: query.accountIds ?? [],
    creditCardIds: query.creditCardIds ?? [],
    paymentMethods: query.paymentMethods ?? [],
  };
}

function buildDashboardTransactionFilters(
  applied: DashboardAppliedFiltersDto,
): Prisma.TransactionWhereInput {
  return {
    status:
      applied.statuses.length > 0
        ? { in: applied.statuses }
        : { not: 'CANCELLED' },
    ...(applied.types.length > 0 ? { type: { in: applied.types } } : {}),
    ...(applied.categoryIds.length > 0
      ? { categoryId: { in: applied.categoryIds } }
      : {}),
    ...(applied.accountIds.length > 0
      ? { accountId: { in: applied.accountIds } }
      : {}),
    ...(applied.creditCardIds.length > 0
      ? { creditCardId: { in: applied.creditCardIds } }
      : {}),
    ...(applied.paymentMethods.length > 0
      ? { paymentMethod: { in: applied.paymentMethods } }
      : {}),
  };
}

function buildCategoryBreakdown(
  map: Map<
    string,
    {
      categoryId: string;
      name: string;
      color: string | null;
      icon: string | null;
      totalCents: bigint;
      count: number;
    }
  >,
  grandTotal: bigint,
): CategoryBreakdownItemDto[] {
  return Array.from(map.values())
    .sort((a, b) => {
      if (b.totalCents > a.totalCents) return 1;
      if (b.totalCents < a.totalCents) return -1;
      return a.name.localeCompare(b.name);
    })
    .map((entry) => {
      const percentage =
        grandTotal > 0n
          ? Number((entry.totalCents * 10000n) / grandTotal) / 100
          : 0;

      return {
        categoryId: entry.categoryId,
        name: entry.name,
        color: entry.color,
        icon: entry.icon,
        totalCents: toSafeNumberCents(entry.totalCents),
        percentage,
        count: entry.count,
      };
    });
}

export async function getDashboardSummary(
  userId: string,
  query: DashboardSummaryQuery,
): Promise<DashboardSummaryDto> {
  const month = query.month ?? getCurrentUtcMonth();
  const dateMode = query.dateMode;
  const range = getMonthRangeUtc(month);

  await materializeUserRecurrences(userId, range.toIso, {
    enforceMaxLimit: false,
  });

  const appliedFilters = buildAppliedFilters(query);
  const transactionFilters = buildDashboardTransactionFilters(appliedFilters);

  const dateFilter = {
    gte: range.from,
    lte: range.to,
  };

  const [transactions, statements, userBalance] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        userId,
        deletedAt: null,
        ...transactionFilters,
        ...(dateMode === 'occurred'
          ? { occurredOn: dateFilter }
          : { settlementOn: dateFilter }),
      },
      include: {
        category: {
          select: {
            id: true,
            name: true,
            color: true,
            icon: true,
          },
        },
      },
      orderBy: [{ settlementOn: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.creditCardStatement.findMany({
      where: {
        userId,
        dueOn: dateFilter,
        ...(appliedFilters.creditCardIds.length > 0
          ? { creditCardId: { in: appliedFilters.creditCardIds } }
          : {}),
      },
      include: {
        creditCard: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: [{ dueOn: 'asc' }],
    }),
    prisma.user.findFirst({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        initialBalanceCents: true,
        initialBalanceOn: true,
      },
    }),
  ]);

  let incomeConfirmed = 0n;
  let incomePending = 0n;
  let expenseConfirmed = 0n;
  let expensePending = 0n;
  let undefinedPendingCount = 0;

  const expenseCategories = new Map<
    string,
    {
      categoryId: string;
      name: string;
      color: string | null;
      icon: string | null;
      totalCents: bigint;
      count: number;
    }
  >();

  const incomeCategories = new Map<
    string,
    {
      categoryId: string;
      name: string;
      color: string | null;
      icon: string | null;
      totalCents: bigint;
      count: number;
    }
  >();

  const pendingItems: DashboardUpcomingPendingItemDto[] = [];

  for (const tx of transactions) {
    const amount = tx.amountCents ?? 0n;

    if (tx.status === 'PENDING' && tx.amountCents === null) {
      undefinedPendingCount += 1;
    }

    if (tx.type === 'INCOME') {
      if (tx.status === 'CONFIRMED') {
        incomeConfirmed += amount;
      } else {
        incomePending += amount;
      }

      const current = incomeCategories.get(tx.category.id) ?? {
        categoryId: tx.category.id,
        name: tx.category.name,
        color: tx.category.color,
        icon: tx.category.icon,
        totalCents: 0n,
        count: 0,
      };
      current.totalCents += amount;
      current.count += 1;
      incomeCategories.set(tx.category.id, current);
    } else {
      if (tx.status === 'CONFIRMED') {
        expenseConfirmed += amount;
      } else {
        expensePending += amount;
      }

      const current = expenseCategories.get(tx.category.id) ?? {
        categoryId: tx.category.id,
        name: tx.category.name,
        color: tx.category.color,
        icon: tx.category.icon,
        totalCents: 0n,
        count: 0,
      };
      current.totalCents += amount;
      current.count += 1;
      expenseCategories.set(tx.category.id, current);
    }

    if (tx.status === 'PENDING' && pendingItems.length < 10) {
      pendingItems.push({
        id: tx.id,
        description: tx.description,
        type: tx.type,
        amountCents: toNullableSafeNumberCents(tx.amountCents),
        settlementOn: formatUtcDateToIso(tx.settlementOn),
        category: {
          id: tx.category.id,
          name: tx.category.name,
          color: tx.category.color,
          icon: tx.category.icon,
        },
        paymentMethod: tx.paymentMethod,
      });
    }
  }

  const incomeTotal = incomeConfirmed + incomePending;
  const expenseTotal = expenseConfirmed + expensePending;

  const statementIds = statements.map((s) => s.id);

  const hasInitialBalance =
    userBalance !== null &&
    userBalance.initialBalanceCents !== null &&
    userBalance.initialBalanceOn !== null;

  const todayUtcIso = getTodayUtcIso();
  const todayUtcDate = parseIsoDateToUtc(todayUtcIso);
  const periodEndDate = range.to;
  const maxEndDate =
    todayUtcDate.getTime() >= periodEndDate.getTime()
      ? todayUtcDate
      : periodEndDate;
  const maxEndIso = formatUtcDateToIso(maxEndDate);

  const initialBalanceCents = hasInitialBalance
    ? userBalance.initialBalanceCents!
    : null;
  const initialBalanceOn = hasInitialBalance
    ? userBalance.initialBalanceOn!
    : null;
  const initialBalanceOnIso = initialBalanceOn
    ? formatUtcDateToIso(initialBalanceOn)
    : null;

  const shouldQueryNetWorth =
    initialBalanceOn !== null &&
    initialBalanceOn.getTime() <= maxEndDate.getTime();

  interface NetWorthDeltaRow {
    current_confirmed_delta: bigint;
    period_confirmed_delta: bigint;
    period_pending_delta: bigint;
  }

  const [statementGroups, netWorthRows] = await Promise.all([
    statementIds.length > 0
      ? prisma.transaction.groupBy({
          by: ['statementId'],
          where: {
            userId,
            statementId: { in: statementIds },
            deletedAt: null,
            status: { not: 'CANCELLED' },
          },
          _sum: {
            amountCents: true,
          },
          _count: {
            _all: true,
          },
        })
      : Promise.resolve([]),
    shouldQueryNetWorth && initialBalanceOnIso
      ? prisma.$queryRaw<NetWorthDeltaRow[]>`
          SELECT
            COALESCE(
              SUM(
                CASE
                  WHEN status = 'CONFIRMED' AND settlement_on <= ${todayUtcIso}::date
                  THEN CASE WHEN type = 'INCOME' THEN amount_cents ELSE -amount_cents END
                  ELSE 0
                END
              ),
              0
            )::bigint AS current_confirmed_delta,
            COALESCE(
              SUM(
                CASE
                  WHEN status = 'CONFIRMED' AND settlement_on <= ${range.toIso}::date
                  THEN CASE WHEN type = 'INCOME' THEN amount_cents ELSE -amount_cents END
                  ELSE 0
                END
              ),
              0
            )::bigint AS period_confirmed_delta,
            COALESCE(
              SUM(
                CASE
                  WHEN status = 'PENDING' AND settlement_on <= ${range.toIso}::date
                  THEN CASE WHEN type = 'INCOME' THEN amount_cents ELSE -amount_cents END
                  ELSE 0
                END
              ),
              0
            )::bigint AS period_pending_delta
          FROM transactions
          WHERE user_id = ${userId}::uuid
            AND deleted_at IS NULL
            AND status <> 'CANCELLED'
            AND amount_cents IS NOT NULL
            AND settlement_on >= ${initialBalanceOnIso}::date
            AND settlement_on <= ${maxEndIso}::date
        `
      : Promise.resolve([]),
  ]);

  const statementTotals = new Map<
    string,
    { totalAmountCents: bigint; itemsCount: number }
  >();

  for (const row of statementGroups) {
    if (!row.statementId) continue;
    const itemsCount =
      typeof row._count === 'object' && row._count !== null
        ? (row._count._all ?? 0)
        : 0;
    statementTotals.set(row.statementId, {
      totalAmountCents: row._sum?.amountCents ?? 0n,
      itemsCount,
    });
  }

  const statementItems: DashboardStatementItemDto[] = statements.map((st) => {
    const agg = statementTotals.get(st.id) ?? {
      totalAmountCents: 0n,
      itemsCount: 0,
    };
    const closingOnIso = formatUtcDateToIso(st.closingOn);

    return {
      statementId: st.id,
      creditCardId: st.creditCard.id,
      cardName: st.creditCard.name,
      status: resolveEffectiveStatementStatus(
        st.status,
        closingOnIso,
        todayUtcIso,
      ),
      closingOn: closingOnIso,
      dueOn: formatUtcDateToIso(st.dueOn),
      totalAmountCents: toSafeNumberCents(agg.totalAmountCents),
      itemsCount: agg.itemsCount,
    };
  });

  let netWorth: DashboardNetWorthDto | null = null;
  if (
    initialBalanceCents !== null &&
    initialBalanceOnIso !== null
  ) {
    const aggRow = netWorthRows[0];
    const currentConfirmedDelta = aggRow
      ? BigInt(aggRow.current_confirmed_delta)
      : 0n;
    const periodConfirmedDelta = aggRow
      ? BigInt(aggRow.period_confirmed_delta)
      : 0n;
    const periodPendingDelta = aggRow
      ? BigInt(aggRow.period_pending_delta)
      : 0n;

    const currentBalance = initialBalanceCents + currentConfirmedDelta;
    const periodEndConfirmed = initialBalanceCents + periodConfirmedDelta;
    const periodEndProjected = periodEndConfirmed + periodPendingDelta;

    netWorth = {
      initialBalanceCents: toSignedSafeNumberCents(initialBalanceCents),
      initialBalanceOn: initialBalanceOnIso,
      currentBalanceCents: toSignedSafeNumberCents(currentBalance),
      periodEndConfirmedBalanceCents:
        toSignedSafeNumberCents(periodEndConfirmed),
      periodEndProjectedBalanceCents:
        toSignedSafeNumberCents(periodEndProjected),
    };
  }

  return {
    period: {
      month,
      from: range.fromIso,
      to: range.toIso,
      dateMode,
    },
    totals: {
      incomeConfirmedCents: toSafeNumberCents(incomeConfirmed),
      incomePendingCents: toSafeNumberCents(incomePending),
      incomeTotalCents: toSafeNumberCents(incomeTotal),
      expenseConfirmedCents: toSafeNumberCents(expenseConfirmed),
      expensePendingCents: toSafeNumberCents(expensePending),
      expenseTotalCents: toSafeNumberCents(expenseTotal),
      balanceConfirmedCents: toSafeNumberCents(
        incomeConfirmed - expenseConfirmed,
      ),
      balanceProjectedCents: toSafeNumberCents(incomeTotal - expenseTotal),
      undefinedPendingCount,
    },
    netWorth,
    expensesByCategory: buildCategoryBreakdown(expenseCategories, expenseTotal),
    incomesByCategory: buildCategoryBreakdown(incomeCategories, incomeTotal),
    statements: statementItems,
    upcomingPending: pendingItems,
    appliedFilters,
  };
}

export async function getDashboardCashflow(
  userId: string,
  query: DashboardCashflowQuery,
): Promise<DashboardCashflowDto> {
  const endMonthStr = query.endMonth ?? getCurrentUtcMonth();
  const { year: endYear, month: endMonth } = parseYearMonth(endMonthStr);
  const dateMode = query.dateMode;

  const monthKeys: string[] = [];
  for (let offset = -(query.months - 1); offset <= 0; offset += 1) {
    const shifted = addUtcMonths(endYear, endMonth, offset);
    monthKeys.push(formatYearMonth(shifted.year, shifted.month));
  }

  const firstRange = getMonthRangeUtc(monthKeys[0]!);
  const lastRange = getMonthRangeUtc(monthKeys[monthKeys.length - 1]!);

  await materializeUserRecurrences(userId, lastRange.toIso, {
    enforceMaxLimit: false,
  });

  const appliedFilters = buildAppliedFilters(query);
  const transactionFilters = buildDashboardTransactionFilters(appliedFilters);

  const dateFilter = {
    gte: firstRange.from,
    lte: lastRange.to,
  };

  const transactions = await prisma.transaction.findMany({
    where: {
      userId,
      deletedAt: null,
      ...transactionFilters,
      ...(dateMode === 'occurred'
        ? { occurredOn: dateFilter }
        : { settlementOn: dateFilter }),
    },
    select: {
      type: true,
      status: true,
      amountCents: true,
      occurredOn: true,
      settlementOn: true,
    },
  });

  const buckets = new Map<
    string,
    {
      incomeConfirmed: bigint;
      incomePending: bigint;
      expenseConfirmed: bigint;
      expensePending: bigint;
    }
  >();

  for (const key of monthKeys) {
    buckets.set(key, {
      incomeConfirmed: 0n,
      incomePending: 0n,
      expenseConfirmed: 0n,
      expensePending: 0n,
    });
  }

  for (const tx of transactions) {
    const dateValue =
      dateMode === 'occurred' ? tx.occurredOn : tx.settlementOn;
    const key = formatUtcDateToIso(dateValue).slice(0, 7);
    const bucket = buckets.get(key);
    if (!bucket) continue;

    const amount = tx.amountCents ?? 0n;
    if (tx.type === 'INCOME') {
      if (tx.status === 'CONFIRMED') {
        bucket.incomeConfirmed += amount;
      } else {
        bucket.incomePending += amount;
      }
    } else {
      if (tx.status === 'CONFIRMED') {
        bucket.expenseConfirmed += amount;
      } else {
        bucket.expensePending += amount;
      }
    }
  }

  const series: CashflowMonthPointDto[] = monthKeys.map((month) => {
    const bucket = buckets.get(month)!;
    const incomeTotal = bucket.incomeConfirmed + bucket.incomePending;
    const expenseTotal = bucket.expenseConfirmed + bucket.expensePending;

    return {
      month,
      incomeConfirmedCents: toSafeNumberCents(bucket.incomeConfirmed),
      incomePendingCents: toSafeNumberCents(bucket.incomePending),
      expenseConfirmedCents: toSafeNumberCents(bucket.expenseConfirmed),
      expensePendingCents: toSafeNumberCents(bucket.expensePending),
      balanceProjectedCents: toSafeNumberCents(incomeTotal - expenseTotal),
    };
  });

  return {
    dateMode,
    series,
    appliedFilters,
  };
}
