import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/server.js';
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
});
