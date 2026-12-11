import type { CreditCardStatement, StatementStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  createAuditLog,
  type AuditContext,
  type PrismaClientOrTx,
} from '../../lib/audit.js';
import { formatUtcDateToIso, getTodayUtcIso } from '../../lib/date.js';
import { conflict, notFound } from '../../lib/errors.js';
import {
  toTransactionDto,
  transactionSummaryInclude,
  type TransactionDto,
} from '../../lib/mappers.js';
import { toSafeNumberCents } from '../../lib/money.js';
import { assertCreditCardOwnership } from '../../lib/ownership.js';
import {
  resolveEffectiveStatementStatus,
  type StatementPeriod,
} from '../../domain/statements.js';

export interface StatementDto {
  id: string;
  creditCardId: string;
  referenceYear: number;
  referenceMonth: number;
  closingOn: string;
  dueOn: string;
  status: StatementStatus;
  paidAt: string | null;
  totalAmountCents: number;
  itemsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StatementDetailDto extends StatementDto {
  creditCard: {
    id: string;
    name: string;
    lastFourDigits: string | null;
  };
  transactions: TransactionDto[];
}

function toStatementDto(
  statement: CreditCardStatement,
  totalAmountCents: bigint,
  itemsCount: number,
  todayIso?: string,
): StatementDto {
  const closingOnIso = formatUtcDateToIso(statement.closingOn);
  return {
    id: statement.id,
    creditCardId: statement.creditCardId,
    referenceYear: statement.referenceYear,
    referenceMonth: statement.referenceMonth,
    closingOn: closingOnIso,
    dueOn: formatUtcDateToIso(statement.dueOn),
    status: resolveEffectiveStatementStatus(
      statement.status,
      closingOnIso,
      todayIso,
    ),
    paidAt: statement.paidAt ? statement.paidAt.toISOString() : null,
    totalAmountCents: toSafeNumberCents(totalAmountCents),
    itemsCount,
    createdAt: statement.createdAt.toISOString(),
    updatedAt: statement.updatedAt.toISOString(),
  };
}

export async function upsertStatementForCard(
  db: PrismaClientOrTx,
  userId: string,
  creditCardId: string,
  period: StatementPeriod,
): Promise<CreditCardStatement> {
  const todayIso = getTodayUtcIso();
  const initialStatus: StatementStatus =
    period.closingOnIso <= todayIso ? 'CLOSED' : 'OPEN';

  return db.creditCardStatement.upsert({
    where: {
      creditCardId_referenceYear_referenceMonth: {
        creditCardId,
        referenceYear: period.referenceYear,
        referenceMonth: period.referenceMonth,
      },
    },
    create: {
      userId,
      creditCardId,
      referenceYear: period.referenceYear,
      referenceMonth: period.referenceMonth,
      closingOn: period.closingOn,
      dueOn: period.dueOn,
      status: initialStatus,
    },
    update: {},
  });
}

export function buildStatementPeriodKey(
  referenceYear: number,
  referenceMonth: number,
): string {
  return `${referenceYear}-${referenceMonth}`;
}

export async function ensureStatementsForCardBatch(
  db: PrismaClientOrTx,
  userId: string,
  creditCardId: string,
  periods: StatementPeriod[],
): Promise<Map<string, CreditCardStatement>> {
  const uniquePeriodsMap = new Map<string, StatementPeriod>();
  for (const period of periods) {
    const key = buildStatementPeriodKey(
      period.referenceYear,
      period.referenceMonth,
    );
    if (!uniquePeriodsMap.has(key)) {
      uniquePeriodsMap.set(key, period);
    }
  }

  const uniquePeriods = Array.from(uniquePeriodsMap.values());
  const result = new Map<string, CreditCardStatement>();

  if (uniquePeriods.length === 0) {
    return result;
  }

  const todayIso = getTodayUtcIso();

  await db.creditCardStatement.createMany({
    data: uniquePeriods.map((period) => ({
      userId,
      creditCardId,
      referenceYear: period.referenceYear,
      referenceMonth: period.referenceMonth,
      closingOn: period.closingOn,
      dueOn: period.dueOn,
      status:
        period.closingOnIso <= todayIso
          ? ('CLOSED' as const)
          : ('OPEN' as const),
    })),
    skipDuplicates: true,
  });

  const statements = await db.creditCardStatement.findMany({
    where: {
      userId,
      creditCardId,
      OR: uniquePeriods.map((period) => ({
        referenceYear: period.referenceYear,
        referenceMonth: period.referenceMonth,
      })),
    },
  });

  for (const statement of statements) {
    result.set(
      buildStatementPeriodKey(statement.referenceYear, statement.referenceMonth),
      statement,
    );
  }

  return result;
}

async function aggregateStatementTotals(
  db: PrismaClientOrTx,
  userId: string,
  statementIds: string[],
): Promise<Map<string, { totalAmountCents: bigint; itemsCount: number }>> {
  const result = new Map<
    string,
    { totalAmountCents: bigint; itemsCount: number }
  >();

  if (statementIds.length === 0) {
    return result;
  }

  const grouped = await db.transaction.groupBy({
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

  for (const row of grouped) {
    if (!row.statementId) {
      continue;
    }

    const itemsCount =
      typeof row._count === 'object' && row._count !== null
        ? (row._count._all ?? 0)
        : 0;

    result.set(row.statementId, {
      totalAmountCents: row._sum?.amountCents ?? 0n,
      itemsCount,
    });
  }

  return result;
}

export async function listStatementsByCard(
  userId: string,
  creditCardId: string,
  year?: number,
): Promise<StatementDto[]> {
  await assertCreditCardOwnership(prisma, userId, creditCardId);

  const statements = await prisma.creditCardStatement.findMany({
    where: {
      userId,
      creditCardId,
      ...(year !== undefined ? { referenceYear: year } : {}),
    },
    orderBy: [{ referenceYear: 'desc' }, { referenceMonth: 'desc' }],
  });

  const totalsMap = await aggregateStatementTotals(
    prisma,
    userId,
    statements.map((s) => s.id),
  );

  return statements.map((statement) => {
    const agg = totalsMap.get(statement.id) ?? {
      totalAmountCents: 0n,
      itemsCount: 0,
    };
    return toStatementDto(statement, agg.totalAmountCents, agg.itemsCount);
  });
}

export async function getStatementDetail(
  userId: string,
  statementId: string,
): Promise<StatementDetailDto> {
  const statement = await prisma.creditCardStatement.findFirst({
    where: {
      id: statementId,
      userId,
    },
    include: {
      creditCard: {
        select: {
          id: true,
          name: true,
          lastFourDigits: true,
        },
      },
    },
  });

  if (!statement) {
    throw notFound('Fatura não encontrada.');
  }

  const transactions = await prisma.transaction.findMany({
    where: {
      userId,
      statementId: statement.id,
      deletedAt: null,
      status: { not: 'CANCELLED' },
    },
    include: transactionSummaryInclude,
    orderBy: [{ occurredOn: 'asc' }, { createdAt: 'asc' }],
  });

  let totalAmountCents = 0n;
  for (const tx of transactions) {
    if (tx.amountCents !== null) {
      totalAmountCents += tx.amountCents;
    }
  }

  return {
    ...toStatementDto(statement, totalAmountCents, transactions.length),
    creditCard: statement.creditCard,
    transactions: transactions.map(toTransactionDto),
  };
}

export async function payStatement(
  userId: string,
  statementId: string,
  context: AuditContext,
): Promise<StatementDto> {
  const existing = await prisma.creditCardStatement.findFirst({
    where: {
      id: statementId,
      userId,
    },
  });

  if (!existing) {
    throw notFound('Fatura não encontrada.');
  }

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const statement = await tx.creditCardStatement.update({
      where: { id: existing.id },
      data: {
        status: 'PAID',
        paidAt: existing.paidAt ?? now,
      },
    });

    const confirmed = await tx.transaction.updateMany({
      where: {
        userId,
        statementId: existing.id,
        deletedAt: null,
        status: 'PENDING',
        amountCents: { not: null },
      },
      data: {
        status: 'CONFIRMED',
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'CREDIT_CARD_STATEMENT',
      entityId: statement.id,
      action: 'PAY_STATEMENT',
      oldValues: {
        status: existing.status,
        paidAt: existing.paidAt ? existing.paidAt.toISOString() : null,
      },
      newValues: {
        status: statement.status,
        paidAt: statement.paidAt ? statement.paidAt.toISOString() : null,
        confirmedTransactionsCount: confirmed.count,
      },
      context,
    });

    return statement;
  }, {
    maxWait: 10_000,
    timeout: 15_000,
  });

  const totalsMap = await aggregateStatementTotals(prisma, userId, [
    updated.id,
  ]);
  const agg = totalsMap.get(updated.id) ?? {
    totalAmountCents: 0n,
    itemsCount: 0,
  };

  return toStatementDto(updated, agg.totalAmountCents, agg.itemsCount);
}

export async function closeStatement(
  userId: string,
  statementId: string,
  context: AuditContext,
): Promise<StatementDto> {
  const existing = await prisma.creditCardStatement.findFirst({
    where: {
      id: statementId,
      userId,
    },
  });

  if (!existing) {
    throw notFound('Fatura não encontrada.');
  }

  if (existing.status === 'PAID') {
    throw conflict('Não é possível fechar uma fatura que já está paga.');
  }

  let targetStatement = existing;

  if (existing.status !== 'CLOSED') {
    targetStatement = await prisma.$transaction(
      async (tx) => {
        const statement = await tx.creditCardStatement.update({
          where: { id: existing.id },
          data: {
            status: 'CLOSED',
          },
        });

        await createAuditLog(tx, {
          userId,
          entityType: 'CREDIT_CARD_STATEMENT',
          entityId: statement.id,
          action: 'CLOSE',
          oldValues: {
            status: existing.status,
          },
          newValues: {
            status: statement.status,
          },
          context,
        });

        return statement;
      },
      {
        maxWait: 10_000,
        timeout: 15_000,
      },
    );
  }

  const totalsMap = await aggregateStatementTotals(prisma, userId, [
    targetStatement.id,
  ]);
  const agg = totalsMap.get(targetStatement.id) ?? {
    totalAmountCents: 0n,
    itemsCount: 0,
  };

  return toStatementDto(targetStatement, agg.totalAmountCents, agg.itemsCount);
}
