import type {
  PaymentMethod,
  StatementStatus,
  TransactionStatus,
  TransactionType,
} from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  formatUtcDateToIso,
  getCurrentUtcMonth,
  getMonthRangeUtc,
  getTodayUtcIso,
} from '../../lib/date.js';
import {
  transactionSummaryInclude,
  type AccountSummaryDto,
  type CategorySummaryDto,
  type CreditCardSummaryDto,
} from '../../lib/mappers.js';
import {
  toNullableSafeNumberCents,
  toSafeNumberCents,
} from '../../lib/money.js';
import { resolveEffectiveStatementStatus } from '../../domain/statements.js';
import { materializeUserRecurrences } from '../recurrences/recurrences.service.js';

export interface CalendarTransactionEventDto {
  kind: 'TRANSACTION';
  id: string;
  date: string;
  type: TransactionType;
  status: TransactionStatus;
  description: string;
  amountCents: number | null;
  paymentMethod: PaymentMethod;
  category: CategorySummaryDto;
  account: AccountSummaryDto | null;
  creditCard: CreditCardSummaryDto | null;
  isRecurrent: boolean;
  installmentNumber: number | null;
  totalInstallments: number | null;
}

export interface CalendarStatementDueEventDto {
  kind: 'STATEMENT_DUE';
  id: string;
  statementId: string;
  creditCardId: string;
  cardName: string;
  date: string;
  closingOn: string;
  status: StatementStatus;
  totalAmountCents: number;
  itemsCount: number;
}

export interface CalendarStatementClosingEventDto {
  kind: 'STATEMENT_CLOSING';
  id: string;
  statementId: string;
  creditCardId: string;
  cardName: string;
  date: string;
  dueOn: string;
  status: StatementStatus;
  totalAmountCents: number;
  itemsCount: number;
}

export type CalendarEventDto =
  | CalendarTransactionEventDto
  | CalendarStatementDueEventDto
  | CalendarStatementClosingEventDto;

export interface CalendarDayDto {
  date: string;
  events: CalendarEventDto[];
  incomeTotalCents: number;
  expenseTotalCents: number;
  hasPending: boolean;
  hasUndefinedAmount: boolean;
}

export interface CalendarResponseDto {
  summary: {
    month: string;
    from: string;
    to: string;
    totalEvents: number;
    pendingCount: number;
    undefinedAmountCount: number;
    statementsDueCount: number;
    incomeTotalCents: number;
    expenseTotalCents: number;
  };
  days: CalendarDayDto[];
}

export async function getMonthlyCalendar(
  userId: string,
  monthInput?: string,
): Promise<CalendarResponseDto> {
  const month = monthInput ?? getCurrentUtcMonth();
  const range = getMonthRangeUtc(month);

  await materializeUserRecurrences(userId, range.toIso, {
    enforceMaxLimit: false,
  });

  const dateRangeFilter = {
    gte: range.from,
    lte: range.to,
  };

  const [transactions, statements] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        userId,
        deletedAt: null,
        status: { not: 'CANCELLED' },
        settlementOn: dateRangeFilter,
      },
      include: transactionSummaryInclude,
      orderBy: [{ settlementOn: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.creditCardStatement.findMany({
      where: {
        userId,
        OR: [{ dueOn: dateRangeFilter }, { closingOn: dateRangeFilter }],
      },
      include: {
        creditCard: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: [{ dueOn: 'asc' }, { closingOn: 'asc' }],
    }),
  ]);

  const statementIds = statements.map((s) => s.id);
  const statementTotals = new Map<
    string,
    { totalAmountCents: bigint; itemsCount: number }
  >();

  if (statementIds.length > 0) {
    const statementGroups = await prisma.transaction.groupBy({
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
    });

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
  }

  interface MutableDay {
    date: string;
    events: CalendarEventDto[];
    incomeTotal: bigint;
    expenseTotal: bigint;
    hasPending: boolean;
    hasUndefinedAmount: boolean;
  }

  const dayMap = new Map<string, MutableDay>();
  const getOrCreateDay = (dateIso: string): MutableDay => {
    let day = dayMap.get(dateIso);
    if (!day) {
      day = {
        date: dateIso,
        events: [],
        incomeTotal: 0n,
        expenseTotal: 0n,
        hasPending: false,
        hasUndefinedAmount: false,
      };
      dayMap.set(dateIso, day);
    }
    return day;
  };

  let totalEvents = 0;
  let pendingCount = 0;
  let undefinedAmountCount = 0;
  let statementsDueCount = 0;
  let monthIncomeTotal = 0n;
  let monthExpenseTotal = 0n;

  for (const tx of transactions) {
    const dateIso = formatUtcDateToIso(tx.settlementOn);
    const day = getOrCreateDay(dateIso);
    const amount = tx.amountCents ?? 0n;

    if (tx.type === 'INCOME') {
      day.incomeTotal += amount;
      monthIncomeTotal += amount;
    } else {
      day.expenseTotal += amount;
      monthExpenseTotal += amount;
    }

    if (tx.status === 'PENDING') {
      day.hasPending = true;
      pendingCount += 1;
      if (tx.amountCents === null) {
        day.hasUndefinedAmount = true;
        undefinedAmountCount += 1;
      }
    }

    day.events.push({
      kind: 'TRANSACTION',
      id: tx.id,
      date: dateIso,
      type: tx.type,
      status: tx.status,
      description: tx.description,
      amountCents: toNullableSafeNumberCents(tx.amountCents),
      paymentMethod: tx.paymentMethod,
      category: {
        id: tx.category.id,
        name: tx.category.name,
        type: tx.category.type,
        icon: tx.category.icon,
        color: tx.category.color,
        isSystem: tx.category.isSystem,
      },
      account: tx.account
        ? {
            id: tx.account.id,
            name: tx.account.name,
            type: tx.account.type,
            color: tx.account.color,
          }
        : null,
      creditCard: tx.creditCard
        ? {
            id: tx.creditCard.id,
            name: tx.creditCard.name,
            lastFourDigits: tx.creditCard.lastFourDigits,
          }
        : null,
      isRecurrent: tx.recurrenceRuleId !== null,
      installmentNumber: tx.installmentNumber,
      totalInstallments: tx.totalInstallments,
    });

    totalEvents += 1;
  }

  const todayIso = getTodayUtcIso();

  for (const st of statements) {
    const agg = statementTotals.get(st.id) ?? {
      totalAmountCents: 0n,
      itemsCount: 0,
    };
    const totalAmountCents = toSafeNumberCents(agg.totalAmountCents);
    const dueOnIso = formatUtcDateToIso(st.dueOn);
    const closingOnIso = formatUtcDateToIso(st.closingOn);
    const effectiveStatus = resolveEffectiveStatementStatus(
      st.status,
      closingOnIso,
      todayIso,
    );

    if (dueOnIso >= range.fromIso && dueOnIso <= range.toIso) {
      const day = getOrCreateDay(dueOnIso);
      day.events.push({
        kind: 'STATEMENT_DUE',
        id: st.id,
        statementId: st.id,
        creditCardId: st.creditCard.id,
        cardName: st.creditCard.name,
        date: dueOnIso,
        closingOn: closingOnIso,
        status: effectiveStatus,
        totalAmountCents,
        itemsCount: agg.itemsCount,
      });
      statementsDueCount += 1;
      totalEvents += 1;
    }

    if (closingOnIso >= range.fromIso && closingOnIso <= range.toIso) {
      const day = getOrCreateDay(closingOnIso);
      day.events.push({
        kind: 'STATEMENT_CLOSING',
        id: st.id,
        statementId: st.id,
        creditCardId: st.creditCard.id,
        cardName: st.creditCard.name,
        date: closingOnIso,
        dueOn: dueOnIso,
        status: effectiveStatus,
        totalAmountCents,
        itemsCount: agg.itemsCount,
      });
      totalEvents += 1;
    }
  }

  const days: CalendarDayDto[] = Array.from(dayMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => ({
      date: day.date,
      events: day.events,
      incomeTotalCents: toSafeNumberCents(day.incomeTotal),
      expenseTotalCents: toSafeNumberCents(day.expenseTotal),
      hasPending: day.hasPending,
      hasUndefinedAmount: day.hasUndefinedAmount,
    }));

  return {
    summary: {
      month,
      from: range.fromIso,
      to: range.toIso,
      totalEvents,
      pendingCount,
      undefinedAmountCount,
      statementsDueCount,
      incomeTotalCents: toSafeNumberCents(monthIncomeTotal),
      expenseTotalCents: toSafeNumberCents(monthExpenseTotal),
    },
    days,
  };
}
