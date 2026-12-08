import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/server.js';
import { prisma } from '../../src/lib/prisma.js';
import {
  cleanupTestUsers,
  getSystemCategoryId,
  registerTestUser,
} from './helpers.js';

describe('Recurrences & Dashboard Summary/Cashflow Integration', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    app = await buildServer();
  });

  afterAll(async () => {
    await cleanupTestUsers(createdUserIds);
    await app.close();
  });

  it('materializa recorrências de forma idempotente e calcula Dashboard em Regime de Caixa vs Competência + undefinedPendingCount', async () => {
    const user = await registerTestUser(app, createdUserIds, 'dash');
    const headers = { authorization: `Bearer ${user.accessToken}` };

    const salaryCatId = await getSystemCategoryId('Salário');
    const housingCatId = await getSystemCategoryId('Moradia');
    const billsCatId = await getSystemCategoryId('Contas Fixas');
    const shoppingCatId = await getSystemCategoryId('Compras');

    // Criar cartão com fechamento dia 10, vencimento dia 17
    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: {
        name: 'Visa Infinite',
        closingDay: 10,
        dueDay: 17,
      },
    });
    expect(cardRes.statusCode).toBe(201);
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    // 1. Recorrência mensal fixa de aluguel (começa 2026-05-05, R$ 2000,00)
    const recFixedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences',
      headers,
      payload: {
        type: 'EXPENSE',
        description: 'Aluguel',
        defaultAmountCents: 200000,
        isAmountUndefined: false,
        categoryId: housingCatId,
        paymentMethod: 'PIX',
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-05-05',
        dayOfMonth: 5,
      },
    });
    expect(recFixedRes.statusCode).toBe(201);

    // 2. Recorrência mensal com valor indefinido (Energia Elétrica, dia 15)
    const recUndefRes = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences',
      headers,
      payload: {
        type: 'EXPENSE',
        description: 'Energia Elétrica',
        defaultAmountCents: null,
        isAmountUndefined: true,
        categoryId: billsCatId,
        paymentMethod: 'BOLETO',
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-05-15',
        dayOfMonth: 15,
      },
    });
    expect(recUndefRes.statusCode).toBe(201);

    // 3. Receita confirmada em Maio (Salário R$ 5000,00)
    const salaryRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers,
      payload: {
        type: 'INCOME',
        status: 'CONFIRMED',
        amountCents: 500000,
        description: 'Salário Maio',
        occurredOn: '2026-05-01',
        paymentMethod: 'BANK_TRANSFER',
        categoryId: salaryCatId,
      },
    });
    expect(salaryRes.statusCode).toBe(201);

    // 4. Compra no cartão em 2026-05-20 (após fechamento dia 10) ->
    //    occurredOn = 2026-05-20 (Maio - Competência), settlementOn = 2026-06-17 (Junho - Caixa)
    const creditPurchaseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 100000,
        description: 'Notebook Acessório',
        occurredOn: '2026-05-20',
        paymentMethod: 'CREDIT',
        categoryId: shoppingCatId,
        creditCardId: cardId,
      },
    });
    expect(creditPurchaseRes.statusCode).toBe(201);
    expect(
      creditPurchaseRes.json<{ data: { settlementOn: string } }>().data
        .settlementOn,
    ).toBe('2026-06-17');

    // Materialização explícita até 2026-05-31 e validação de idempotência
    const mat1 = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences/materialize',
      headers,
      payload: { until: '2026-05-31' },
    });
    expect(mat1.statusCode).toBe(200);
    expect(mat1.json<{ data: { createdCount: number } }>().data.createdCount).toBe(2);

    const mat2 = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences/materialize',
      headers,
      payload: { until: '2026-05-31' },
    });
    expect(mat2.statusCode).toBe(200);
    expect(mat2.json<{ data: { createdCount: number; skippedCount: number } }>().data).toEqual({
      until: '2026-05-31',
      createdCount: 0,
      skippedCount: 2,
    });

    // Dashboard Maio em REGIME DE CAIXA (settlement) — compra do cartão NÃO entra em Maio!
    const cashMayRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/summary?month=2026-05&dateMode=settlement',
      headers,
    });
    expect(cashMayRes.statusCode).toBe(200);
    const cashMay = cashMayRes.json<{
      period: { month: string; dateMode: string };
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
      upcomingPending: Array<{ description: string }>;
    }>();

    expect(cashMay.period.dateMode).toBe('settlement');
    expect(cashMay.totals).toEqual({
      incomeConfirmedCents: 500000,
      incomePendingCents: 0,
      incomeTotalCents: 500000,
      expenseConfirmedCents: 0,
      expensePendingCents: 200000,
      expenseTotalCents: 200000,
      balanceConfirmedCents: 500000,
      balanceProjectedCents: 300000,
      undefinedPendingCount: 1,
    });
    expect(cashMay.upcomingPending).toHaveLength(2);

    // Dashboard Maio em REGIME DE COMPETÊNCIA (occurred) — compra do cartão ENTRA em Maio!
    const accrualMayRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/summary?month=2026-05&dateMode=occurred',
      headers,
    });
    expect(accrualMayRes.statusCode).toBe(200);
    const accrualMay = accrualMayRes.json<{
      totals: {
        expenseConfirmedCents: number;
        expensePendingCents: number;
        expenseTotalCents: number;
        balanceProjectedCents: number;
        undefinedPendingCount: number;
      };
    }>();

    expect(accrualMay.totals.expenseConfirmedCents).toBe(100000);
    expect(accrualMay.totals.expensePendingCents).toBe(200000);
    expect(accrualMay.totals.expenseTotalCents).toBe(300000);
    expect(accrualMay.totals.balanceProjectedCents).toBe(200000);
    expect(accrualMay.totals.undefinedPendingCount).toBe(1);

    // Dashboard Junho em REGIME DE CAIXA — inclui fatura de Junho (100000) + recorrências materializadas
    const cashJuneRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/summary?month=2026-06&dateMode=settlement',
      headers,
    });
    expect(cashJuneRes.statusCode).toBe(200);
    const cashJune = cashJuneRes.json<{
      totals: { expenseConfirmedCents: number; expensePendingCents: number };
      statements: Array<{ totalAmountCents: number; itemsCount: number }>;
    }>();
    expect(cashJune.totals.expenseConfirmedCents).toBe(100000);
    expect(cashJune.totals.expensePendingCents).toBe(200000);
    expect(cashJune.statements).toHaveLength(1);
    expect(cashJune.statements[0]!.totalAmountCents).toBe(100000);

    // Cashflow de 6 meses encerrando em 2026-06
    const cashflowRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/cashflow?months=6&endMonth=2026-06&dateMode=settlement',
      headers,
    });
    expect(cashflowRes.statusCode).toBe(200);
    const cashflow = cashflowRes.json<{
      dateMode: string;
      series: Array<{
        month: string;
        incomeConfirmedCents: number;
        expenseConfirmedCents: number;
        expensePendingCents: number;
        balanceProjectedCents: number;
      }>;
    }>();
    expect(cashflow.dateMode).toBe('settlement');
    expect(cashflow.series).toHaveLength(6);
    expect(cashflow.series.map((p) => p.month)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
    ]);
    expect(cashflow.series[4]!.balanceProjectedCents).toBe(300000);
    expect(cashflow.series[5]!.expenseConfirmedCents).toBe(100000);
  });

  it('DELETE /recurrences/:id com padrão PENDING_ONLY remove pendências e preserva transações CONFIRMED', async () => {
    const user = await registerTestUser(app, createdUserIds, 'rec-del-pend');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const billsCatId = await getSystemCategoryId('Contas Fixas');

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences',
      headers,
      payload: {
        type: 'EXPENSE',
        description: 'Internet Fibra',
        defaultAmountCents: 12000,
        isAmountUndefined: false,
        categoryId: billsCatId,
        paymentMethod: 'BOLETO',
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-05-10',
        dayOfMonth: 10,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const ruleId = createRes.json<{ data: { id: string } }>().data.id;

    // Materializar 3 meses (Maio, Junho, Julho)
    const matRes = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences/materialize',
      headers,
      payload: { until: '2026-07-31' },
    });
    expect(matRes.statusCode).toBe(200);
    expect(matRes.json<{ data: { createdCount: number } }>().data.createdCount).toBe(3);

    // Confirmar a ocorrência de Maio
    const txs = await prisma.transaction.findMany({
      where: { userId: user.userId, recurrenceRuleId: ruleId, deletedAt: null },
      orderBy: { recurrenceOccurrenceOn: 'asc' },
    });
    expect(txs).toHaveLength(3);

    const confirmRes = await app.inject({
      method: 'POST',
      url: `/api/v1/transactions/${txs[0]!.id}/confirm`,
      headers,
      payload: {},
    });
    expect(confirmRes.statusCode).toBe(200);

    // Excluir recorrência sem query param (default = PENDING_ONLY)
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/recurrences/${ruleId}`,
      headers,
    });
    expect(delRes.statusCode).toBe(200);
    expect(
      delRes.json<{
        data: {
          deletedRecurrenceId: string;
          deleteTransactions: string;
          deletedTransactionsCount: number;
          preservedPaidTransactionsCount: number;
        };
      }>().data,
    ).toEqual({
      deletedRecurrenceId: ruleId,
      deleteTransactions: 'PENDING_ONLY',
      deletedTransactionsCount: 2,
      preservedPaidTransactionsCount: 0,
    });

    // Apenas a transação CONFIRMED de Maio permanece ativa
    const remaining = await prisma.transaction.findMany({
      where: { userId: user.userId, recurrenceRuleId: ruleId, deletedAt: null },
    });
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.id).toBe(txs[0]!.id);
    expect(remaining[0]!.status).toBe('CONFIRMED');
  });

  it('DELETE /recurrences/:id?deleteTransactions=ALL remove PENDING e CONFIRMED não pagas, mas protege faturas PAID e herda accountId do cartão', async () => {
    const user = await registerTestUser(app, createdUserIds, 'rec-del-all');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const subsCatId = await getSystemCategoryId('Assinaturas');

    // Criar conta + cartão vinculado à conta padrão
    const accRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers,
      payload: { name: 'Conta Cartão Rec', type: 'CHECKING' },
    });
    const accountId = accRes.json<{ data: { id: string } }>().data.id;

    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: {
        name: 'Cartão Streaming',
        accountId,
        closingDay: 10,
        dueDay: 17,
      },
    });
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    // Criar recorrência no crédito SEM informar accountId -> herda accountId do cartão
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences',
      headers,
      payload: {
        type: 'EXPENSE',
        description: 'Streaming HD',
        defaultAmountCents: 4990,
        isAmountUndefined: false,
        categoryId: subsCatId,
        paymentMethod: 'CREDIT',
        creditCardId: cardId,
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-05-05',
        dayOfMonth: 5,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const createdRule = createRes.json<{
      data: { id: string; accountId: string | null };
    }>().data;
    expect(createdRule.accountId).toBe(accountId);

    // Materializar 3 meses (Maio, Junho, Julho)
    await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences/materialize',
      headers,
      payload: { until: '2026-07-31' },
    });

    const txs = await prisma.transaction.findMany({
      where: {
        userId: user.userId,
        recurrenceRuleId: createdRule.id,
        deletedAt: null,
      },
      orderBy: { recurrenceOccurrenceOn: 'asc' },
    });
    expect(txs).toHaveLength(3);
    expect(txs.every((t) => t.accountId === accountId)).toBe(true);

    // Pagar fatura de Maio (protege tx[0]), confirmar tx[1] (fatura OPEN), deixar tx[2] PENDING (fatura OPEN)
    const payRes = await app.inject({
      method: 'POST',
      url: `/api/v1/statements/${txs[0]!.statementId}/pay`,
      headers,
    });
    expect(payRes.statusCode).toBe(200);

    const confirmJuneRes = await app.inject({
      method: 'POST',
      url: `/api/v1/transactions/${txs[1]!.id}/confirm`,
      headers,
      payload: {},
    });
    expect(confirmJuneRes.statusCode).toBe(200);

    // Excluir com deleteTransactions=ALL -> remove Junho (CONFIRMED) e Julho (PENDING), protege Maio (fatura PAID)
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/recurrences/${createdRule.id}?deleteTransactions=ALL`,
      headers,
    });
    expect(delRes.statusCode).toBe(200);
    expect(
      delRes.json<{
        data: {
          deleteTransactions: string;
          deletedTransactionsCount: number;
          preservedPaidTransactionsCount: number;
        };
      }>().data,
    ).toMatchObject({
      deleteTransactions: 'ALL',
      deletedTransactionsCount: 2,
      preservedPaidTransactionsCount: 1,
    });

    const remaining = await prisma.transaction.findMany({
      where: {
        userId: user.userId,
        recurrenceRuleId: createdRule.id,
        deletedAt: null,
      },
    });
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.id).toBe(txs[0]!.id);
  });

  it('DELETE /recurrences/:id?deleteTransactions=NONE preserva todas as movimentações geradas', async () => {
    const user = await registerTestUser(app, createdUserIds, 'rec-del-none');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const billsCatId = await getSystemCategoryId('Contas Fixas');

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences',
      headers,
      payload: {
        type: 'EXPENSE',
        description: 'Academia',
        defaultAmountCents: 9900,
        isAmountUndefined: false,
        categoryId: billsCatId,
        paymentMethod: 'PIX',
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-05-05',
        dayOfMonth: 5,
      },
    });
    const ruleId = createRes.json<{ data: { id: string } }>().data.id;

    await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences/materialize',
      headers,
      payload: { until: '2026-06-30' },
    });

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/recurrences/${ruleId}?deleteTransactions=NONE`,
      headers,
    });
    expect(delRes.statusCode).toBe(200);
    expect(
      delRes.json<{
        data: {
          deleteTransactions: string;
          deletedTransactionsCount: number;
          preservedPaidTransactionsCount: number;
        };
      }>().data,
    ).toMatchObject({
      deleteTransactions: 'NONE',
      deletedTransactionsCount: 0,
      preservedPaidTransactionsCount: 0,
    });

    const activeCount = await prisma.transaction.count({
      where: { userId: user.userId, recurrenceRuleId: ruleId, deletedAt: null },
    });
    expect(activeCount).toBe(2);
  });

  it('PATCH /recurrences/:id sincroniza pendências ao editar metadados/valor, alterar agenda e pausar (mantendo CONFIRMED intactas)', async () => {
    const user = await registerTestUser(app, createdUserIds, 'rec-patch-sync');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const housingCatId = await getSystemCategoryId('Moradia');

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences',
      headers,
      payload: {
        type: 'EXPENSE',
        description: 'Condomínio',
        defaultAmountCents: 50000,
        isAmountUndefined: false,
        categoryId: housingCatId,
        paymentMethod: 'BOLETO',
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-05-05',
        dayOfMonth: 5,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const ruleId = createRes.json<{ data: { id: string } }>().data.id;

    // Materializar 3 meses (2026-05-05, 2026-06-05, 2026-07-05)
    await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences/materialize',
      headers,
      payload: { until: '2026-07-31' },
    });

    const initialTxs = await prisma.transaction.findMany({
      where: { userId: user.userId, recurrenceRuleId: ruleId, deletedAt: null },
      orderBy: { recurrenceOccurrenceOn: 'asc' },
    });
    expect(initialTxs).toHaveLength(3);

    // Confirmar Maio (2026-05-05) -> nunca deve ser alterada nem apagada!
    await app.inject({
      method: 'POST',
      url: `/api/v1/transactions/${initialTxs[0]!.id}/confirm`,
      headers,
      payload: {},
    });

    // 1. Caso C: alterar descrição e valor -> atualiza apenas as 2 PENDING, mantém Maio intacta
    const metaPatchRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/recurrences/${ruleId}`,
      headers,
      payload: {
        description: 'Condomínio Reajustado',
        defaultAmountCents: 55000,
      },
    });
    expect(metaPatchRes.statusCode).toBe(200);
    expect(
      metaPatchRes.json<{
        sync: {
          updatedPendingCount: number;
          deletedPendingCount: number;
          recreatedPendingCount: number;
        };
      }>().sync,
    ).toEqual({
      updatedPendingCount: 2,
      deletedPendingCount: 0,
      recreatedPendingCount: 0,
    });

    const afterMetaTxs = await prisma.transaction.findMany({
      where: { userId: user.userId, recurrenceRuleId: ruleId, deletedAt: null },
      orderBy: { recurrenceOccurrenceOn: 'asc' },
    });
    expect(afterMetaTxs[0]!.description).toBe('Condomínio');
    expect(afterMetaTxs[0]!.amountCents).toBe(50000n);
    expect(afterMetaTxs[1]!.description).toBe('Condomínio Reajustado');
    expect(afterMetaTxs[1]!.amountCents).toBe(55000n);
    expect(afterMetaTxs[2]!.description).toBe('Condomínio Reajustado');
    expect(afterMetaTxs[2]!.amountCents).toBe(55000n);

    // 2. Caso B: alterar startOn para 2026-06-12 e dayOfMonth para 12 -> substitui PENDING antigas sem duplicar nem tocar em Maio CONFIRMED
    const schedulePatchRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/recurrences/${ruleId}`,
      headers,
      payload: {
        startOn: '2026-06-12',
        dayOfMonth: 12,
      },
    });
    expect(schedulePatchRes.statusCode).toBe(200);
    const scheduleSync = schedulePatchRes.json<{
      sync: {
        updatedPendingCount: number;
        deletedPendingCount: number;
        recreatedPendingCount: number;
      };
    }>().sync;
    expect(scheduleSync.deletedPendingCount).toBe(2);
    expect(scheduleSync.recreatedPendingCount).toBeGreaterThanOrEqual(2);

    const afterScheduleTxs = await prisma.transaction.findMany({
      where: { userId: user.userId, recurrenceRuleId: ruleId, deletedAt: null },
      orderBy: { recurrenceOccurrenceOn: 'asc' },
    });
    // Maio CONFIRMED preservada + novas ocorrências no dia 12 (Junho, Julho, ...)
    expect(afterScheduleTxs[0]!.id).toBe(initialTxs[0]!.id);
    expect(afterScheduleTxs[0]!.status).toBe('CONFIRMED');
    const pendingDates = afterScheduleTxs
      .filter((t) => t.status === 'PENDING')
      .map((t) => t.settlementOn.toISOString().slice(0, 10));
    expect(pendingDates).toContain('2026-06-12');
    expect(pendingDates).toContain('2026-07-12');
    expect(pendingDates).not.toContain('2026-06-05');
    expect(pendingDates).not.toContain('2026-07-05');

    // 3. Caso A: pausar regra (isActive: false) -> remove todas as PENDING mantendo CONFIRMED
    const pauseRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/recurrences/${ruleId}`,
      headers,
      payload: { isActive: false },
    });
    expect(pauseRes.statusCode).toBe(200);
    const pauseSync = pauseRes.json<{
      sync: {
        deletedPendingCount: number;
        recreatedPendingCount: number;
      };
    }>().sync;
    expect(pauseSync.deletedPendingCount).toBe(pendingDates.length);
    expect(pauseSync.recreatedPendingCount).toBe(0);

    const afterPauseTxs = await prisma.transaction.findMany({
      where: { userId: user.userId, recurrenceRuleId: ruleId, deletedAt: null },
    });
    expect(afterPauseTxs).toHaveLength(1);
    expect(afterPauseTxs[0]!.id).toBe(initialTxs[0]!.id);
    expect(afterPauseTxs[0]!.status).toBe('CONFIRMED');
  });
});
