import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/server.js';
import {
  cleanupTestUsers,
  getSystemCategoryId,
  registerTestUser,
} from './helpers.js';

describe('Phase 2 (Wave 3) Integration — Net Worth, Goals, Wishlist & Calendar', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    app = await buildServer();
  });

  afterAll(async () => {
    await cleanupTestUsers(createdUserIds);
    await app.close();
  });

  it('gerencia PUT /auth/me/initial-balance e calcula bloco netWorth em GET /dashboard/summary', async () => {
    const user = await registerTestUser(app, createdUserIds, 'p2-nw');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const salaryCatId = await getSystemCategoryId('Salário');
    const foodCatId = await getSystemCategoryId('Alimentação');

    // Sem saldo inicial configurado -> netWorth = null
    const emptySummaryRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/summary?month=2026-05',
      headers,
    });
    expect(emptySummaryRes.statusCode).toBe(200);
    expect(emptySummaryRes.json<{ netWorth: unknown }>().netWorth).toBeNull();

    // Erro 400 se enviar apenas um dos dois campos
    const invalidPairRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/auth/me/initial-balance',
      headers,
      payload: {
        initialBalanceCents: 100000,
        initialBalanceOn: null,
      },
    });
    expect(invalidPairRes.statusCode).toBe(400);
    expect(invalidPairRes.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });

    // Aceita valor negativo (cheque especial)
    const negRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/auth/me/initial-balance',
      headers,
      payload: {
        initialBalanceCents: -50000,
        initialBalanceOn: '2026-04-01',
      },
    });
    expect(negRes.statusCode).toBe(200);
    expect(
      negRes.json<{
        user: { initialBalanceCents: number; initialBalanceOn: string };
      }>().user,
    ).toMatchObject({
      initialBalanceCents: -50000,
      initialBalanceOn: '2026-04-01',
    });

    // Atualizar para saldo positivo R$ 1.000,00 em 2026-04-01
    const posRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/auth/me/initial-balance',
      headers,
      payload: {
        initialBalanceCents: 100000,
        initialBalanceOn: '2026-04-01',
      },
    });
    expect(posRes.statusCode).toBe(200);

    // Transações:
    // 1. Antes de initialBalanceOn (2026-03-20): IGNORADA no netWorth
    // 2. Abril confirmada (+200000) -> entra em currentBalance e periodEndConfirmed
    // 3. Maio confirmada (-50000) -> entra em currentBalance (hoje é 2026-12-04) e periodEndConfirmed
    // 4. Maio pendente (-30000) -> entra APENAS em periodEndProjected
    // 5. Junho confirmada (+400000) -> entra em currentBalance (<= hoje 2026-12-04), NÃO entra em periodEnd de Maio
    const txs = [
      {
        type: 'INCOME',
        status: 'CONFIRMED',
        amountCents: 999999,
        description: 'Antes da data base',
        occurredOn: '2026-03-20',
        paymentMethod: 'PIX',
        categoryId: salaryCatId,
      },
      {
        type: 'INCOME',
        status: 'CONFIRMED',
        amountCents: 200000,
        description: 'Receita Abril',
        occurredOn: '2026-04-10',
        paymentMethod: 'PIX',
        categoryId: salaryCatId,
      },
      {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 50000,
        description: 'Despesa Maio Confirmada',
        occurredOn: '2026-05-05',
        paymentMethod: 'DEBIT',
        categoryId: foodCatId,
      },
      {
        type: 'EXPENSE',
        status: 'PENDING',
        amountCents: 30000,
        description: 'Despesa Maio Pendente',
        occurredOn: '2026-05-20',
        paymentMethod: 'BOLETO',
        categoryId: foodCatId,
      },
      {
        type: 'INCOME',
        status: 'CONFIRMED',
        amountCents: 400000,
        description: 'Receita Junho',
        occurredOn: '2026-06-05',
        paymentMethod: 'PIX',
        categoryId: salaryCatId,
      },
    ];

    for (const payload of txs) {
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/transactions',
            headers,
            payload,
          })
        ).statusCode,
      ).toBe(201);
    }

    // Consultar Maio (mesmo passando filtro parcial categoryIds=foodCatId, netWorth reflete patrimônio global!)
    const summaryRes = await app.inject({
      method: 'GET',
      url: `/api/v1/dashboard/summary?month=2026-05&categoryIds=${foodCatId}`,
      headers,
    });
    expect(summaryRes.statusCode).toBe(200);
    const summary = summaryRes.json<{
      netWorth: {
        initialBalanceCents: number;
        initialBalanceOn: string;
        currentBalanceCents: number;
        periodEndConfirmedBalanceCents: number;
        periodEndProjectedBalanceCents: number;
      };
    }>();

    // Base 100000 + Abril(200000) - MaioConf(50000) = 250000 (fim de maio confirmado)
    // Fim de maio projetado = 250000 - MaioPend(30000) = 220000
    // Current (até hoje 2026-12-04) = 250000 + Junho(400000) = 650000
    expect(summary.netWorth).toEqual({
      initialBalanceCents: 100000,
      initialBalanceOn: '2026-04-01',
      currentBalanceCents: 650000,
      periodEndConfirmedBalanceCents: 250000,
      periodEndProjectedBalanceCents: 220000,
    });

    // Limpar saldo inicial para null
    const clearRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/auth/me/initial-balance',
      headers,
      payload: {
        initialBalanceCents: null,
        initialBalanceOn: null,
      },
    });
    expect(clearRes.statusCode).toBe(200);
    expect(
      clearRes.json<{
        user: { initialBalanceCents: null; initialBalanceOn: null };
      }>().user,
    ).toMatchObject({
      initialBalanceCents: null,
      initialBalanceOn: null,
    });
  });

  it('valida Metas (precedência padrão vs override, conflito 409, replaceExisting e contribute -> COMPLETED)', async () => {
    const user = await registerTestUser(app, createdUserIds, 'p2-goals');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const salaryCatId = await getSystemCategoryId('Salário');
    const foodCatId = await getSystemCategoryId('Alimentação');

    // Criar transações em Maio 2026: +500000 receita, -200000 despesa -> projectedSavings = 300000
    await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers,
      payload: {
        type: 'INCOME',
        status: 'CONFIRMED',
        amountCents: 500000,
        description: 'Salário Maio',
        occurredOn: '2026-05-01',
        paymentMethod: 'PIX',
        categoryId: salaryCatId,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 200000,
        description: 'Despesas Maio',
        occurredOn: '2026-05-10',
        paymentMethod: 'DEBIT',
        categoryId: foodCatId,
      },
    });

    // 1. Criar meta mensal padrão de economia (100000)
    const defaultGoalRes = await app.inject({
      method: 'POST',
      url: '/api/v1/goals',
      headers,
      payload: {
        type: 'MONTHLY_SAVINGS',
        name: 'Economia Padrão',
        targetAmountCents: 100000,
      },
    });
    expect(defaultGoalRes.statusCode).toBe(201);

    // 2. Tentar criar segunda meta padrão sem replaceExisting -> 409 CONFLICT
    const dupGoalRes = await app.inject({
      method: 'POST',
      url: '/api/v1/goals',
      headers,
      payload: {
        type: 'MONTHLY_SAVINGS',
        name: 'Economia Duplicada',
        targetAmountCents: 150000,
      },
    });
    expect(dupGoalRes.statusCode).toBe(409);
    expect(dupGoalRes.json()).toMatchObject({ error: { code: 'CONFLICT' } });

    // 3. Substituir com replaceExisting: true -> 201 (arquiva anterior)
    const replaceRes = await app.inject({
      method: 'POST',
      url: '/api/v1/goals',
      headers,
      payload: {
        type: 'MONTHLY_SAVINGS',
        name: 'Economia Padrão v2',
        targetAmountCents: 150000,
        replaceExisting: true,
      },
    });
    expect(replaceRes.statusCode).toBe(201);

    // 4. Criar override específico para 2026-05 (250000)
    const overrideRes = await app.inject({
      method: 'POST',
      url: '/api/v1/goals',
      headers,
      payload: {
        type: 'MONTHLY_SAVINGS',
        name: 'Economia Especial Maio',
        targetAmountCents: 250000,
        referenceYear: 2026,
        referenceMonth: 5,
      },
    });
    expect(overrideRes.statusCode).toBe(201);

    // 5. Conferir precedência: Maio usa override (250000, isDefault: false), Junho usa padrão (150000, isDefault: true)
    const mayOverviewRes = await app.inject({
      method: 'GET',
      url: '/api/v1/goals/overview?month=2026-05',
      headers,
    });
    expect(mayOverviewRes.statusCode).toBe(200);
    const mayOverview = mayOverviewRes.json<{
      monthlyFlow: { availableForWishlistCents: number; projectedSavingsCents: number };
      monthlySavings: { isDefault: boolean; targetAmountCents: number; isOnTrack: boolean };
    }>();
    expect(mayOverview.monthlySavings.isDefault).toBe(false);
    expect(mayOverview.monthlySavings.targetAmountCents).toBe(250000);
    expect(mayOverview.monthlySavings.isOnTrack).toBe(true);
    expect(mayOverview.monthlyFlow.availableForWishlistCents).toBe(50000);

    const juneOverviewRes = await app.inject({
      method: 'GET',
      url: '/api/v1/goals/overview?month=2026-06',
      headers,
    });
    expect(juneOverviewRes.statusCode).toBe(200);
    expect(
      juneOverviewRes.json<{
        monthlySavings: { isDefault: boolean; targetAmountCents: number };
      }>().monthlySavings,
    ).toMatchObject({
      isDefault: true,
      targetAmountCents: 150000,
    });

    // 6. Meta de longo prazo + contribute atingindo COMPLETED
    const ltRes = await app.inject({
      method: 'POST',
      url: '/api/v1/goals',
      headers,
      payload: {
        type: 'LONG_TERM_SAVINGS',
        name: 'Reserva de Emergência',
        targetAmountCents: 100000,
        currentAmountCents: 40000,
        targetOn: '2026-11-01',
      },
    });
    expect(ltRes.statusCode).toBe(201);
    const ltGoalId = ltRes.json<{ data: { id: string } }>().data.id;

    // Retirada maior que o saldo acumulado -> 400 VALIDATION_ERROR
    const invalidWithdraw = await app.inject({
      method: 'POST',
      url: `/api/v1/goals/${ltGoalId}/contribute`,
      headers,
      payload: { deltaCents: -50000 },
    });
    expect(invalidWithdraw.statusCode).toBe(400);

    // Aporte atingindo meta -> status COMPLETED
    const completeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/goals/${ltGoalId}/contribute`,
      headers,
      payload: { deltaCents: 60000 },
    });
    expect(completeRes.statusCode).toBe(200);
    expect(
      completeRes.json<{ data: { currentAmountCents: number; status: string } }>()
        .data,
    ).toMatchObject({
      currentAmountCents: 100000,
      status: 'COMPLETED',
    });
  });

  it('valida Wishlist (semáforo GREEN/YELLOW/RED, alerta indefinido, purchase, reversão e anti-IDOR)', async () => {
    const userA = await registerTestUser(app, createdUserIds, 'p2-wishA');
    const userB = await registerTestUser(app, createdUserIds, 'p2-wishB');
    const headersA = { authorization: `Bearer ${userA.accessToken}` };
    const headersB = { authorization: `Bearer ${userB.accessToken}` };

    const salaryCatId = await getSystemCategoryId('Salário');
    const billsCatId = await getSystemCategoryId('Contas Fixas');
    const shoppingCatId = await getSystemCategoryId('Compras');

    // User A: +200000 receita, -100000 despesa -> saldo livre = 100000 + 1 pendência indefinida
    await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: headersA,
      payload: {
        type: 'INCOME',
        status: 'CONFIRMED',
        amountCents: 200000,
        description: 'Receita Maio',
        occurredOn: '2026-05-01',
        paymentMethod: 'PIX',
        categoryId: salaryCatId,
      },
    });
    const txBuyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: headersA,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 100000,
        description: 'Gasto Maio',
        occurredOn: '2026-05-05',
        paymentMethod: 'PIX',
        categoryId: shoppingCatId,
      },
    });
    const txAId = txBuyRes.json<{ data: { id: string } }>().data.id;

    await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: headersA,
      payload: {
        type: 'EXPENSE',
        status: 'PENDING',
        amountCents: null,
        description: 'Conta Variável',
        occurredOn: '2026-05-15',
        paymentMethod: 'BOLETO',
        categoryId: billsCatId,
      },
    });

    // Criar 3 itens na wishlist: GREEN (50000), YELLOW (80000), RED (150000)
    const greenRes = await app.inject({
      method: 'POST',
      url: '/api/v1/wishlist',
      headers: headersA,
      payload: {
        name: 'Teclado Mecânico',
        priceCents: 50000,
        priority: 'HIGH',
        targetMonth: '2026-05',
      },
    });
    expect(greenRes.statusCode).toBe(201);
    const greenId = greenRes.json<{ data: { id: string } }>().data.id;

    await app.inject({
      method: 'POST',
      url: '/api/v1/wishlist',
      headers: headersA,
      payload: {
        name: 'Cadeira Ergonômica',
        priceCents: 80000,
        priority: 'MEDIUM',
      },
    });

    await app.inject({
      method: 'POST',
      url: '/api/v1/wishlist',
      headers: headersA,
      payload: {
        name: 'Notebook Pro',
        priceCents: 150000,
        priority: 'LOW',
      },
    });

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/v1/wishlist?month=2026-05',
      headers: headersA,
    });
    expect(listRes.statusCode).toBe(200);
    const listBody = listRes.json<{
      context: { availableForWishlistCents: number; undefinedPendingCount: number };
      data: Array<{
        name: string;
        viability: {
          trafficLight: string;
          hasUndefinedPendingWarning: boolean;
        };
      }>;
    }>();

    expect(listBody.context.availableForWishlistCents).toBe(100000);
    expect(listBody.context.undefinedPendingCount).toBe(1);
    expect(listBody.data.map((i) => i.name)).toEqual([
      'Teclado Mecânico',
      'Cadeira Ergonômica',
      'Notebook Pro',
    ]);
    expect(listBody.data.map((i) => i.viability.trafficLight)).toEqual([
      'GREEN',
      'YELLOW',
      'RED',
    ]);
    expect(
      listBody.data.every((i) => i.viability.hasUndefinedPendingWarning),
    ).toBe(true);

    // Marcar como comprado vinculando transação do User A
    const purchaseRes = await app.inject({
      method: 'POST',
      url: `/api/v1/wishlist/${greenId}/purchase`,
      headers: headersA,
      payload: { purchasedTransactionId: txAId },
    });
    expect(purchaseRes.statusCode).toBe(200);
    const purchased = purchaseRes.json<{
      data: {
        status: string;
        purchasedAt: string | null;
        purchasedTransactionId: string | null;
      };
    }>().data;
    expect(purchased.status).toBe('PURCHASED');
    expect(purchased.purchasedAt).not.toBeNull();
    expect(purchased.purchasedTransactionId).toBe(txAId);

    // Reverter PURCHASED -> WANTING limpa purchasedAt e purchasedTransactionId
    const revertRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/wishlist/${greenId}`,
      headers: headersA,
      payload: { status: 'WANTING' },
    });
    expect(revertRes.statusCode).toBe(200);
    expect(
      revertRes.json<{
        data: {
          status: string;
          purchasedAt: null;
          purchasedTransactionId: null;
        };
      }>().data,
    ).toMatchObject({
      status: 'WANTING',
      purchasedAt: null,
      purchasedTransactionId: null,
    });

    // Anti-IDOR: User B não consegue editar, comprar ou deletar item do User A
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/v1/wishlist/${greenId}`,
          headers: headersB,
          payload: { name: 'Hack' },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/v1/wishlist/${greenId}/purchase`,
          headers: headersB,
          payload: {},
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/v1/wishlist/${greenId}`,
          headers: headersB,
        })
      ).statusCode,
    ).toBe(404);

    // User A também cria meta e User B não consegue editar/contribuir/deletar
    const goalARes = await app.inject({
      method: 'POST',
      url: '/api/v1/goals',
      headers: headersA,
      payload: {
        type: 'LONG_TERM_SAVINGS',
        name: 'Viagem',
        targetAmountCents: 300000,
        targetOn: '2026-12-01',
      },
    });
    const goalAId = goalARes.json<{ data: { id: string } }>().data.id;

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/v1/goals/${goalAId}/contribute`,
          headers: headersB,
          payload: { deltaCents: 1000 },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/v1/goals/${goalAId}`,
          headers: headersB,
        })
      ).statusCode,
    ).toBe(404);
  });

  it('consolida GET /calendar com TRANSACTION (incluindo recorrência e indefinida), STATEMENT_DUE e STATEMENT_CLOSING', async () => {
    const user = await registerTestUser(app, createdUserIds, 'p2-cal');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const shoppingCatId = await getSystemCategoryId('Compras');
    const billsCatId = await getSystemCategoryId('Contas Fixas');

    // Criar cartão fechamento dia 10, vencimento dia 17
    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: { name: 'Cartão Calendário', closingDay: 10, dueDay: 17 },
    });
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    // Compra no cartão em 2026-05-05 -> fatura fecha 2026-05-10 e vence 2026-05-17
    await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 45000,
        description: 'Compra Cartão',
        occurredOn: '2026-05-05',
        paymentMethod: 'CREDIT',
        categoryId: shoppingCatId,
        creditCardId: cardId,
      },
    });

    // Recorrência mensal indefinida no dia 20
    await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences',
      headers,
      payload: {
        type: 'EXPENSE',
        description: 'Água Mensal',
        defaultAmountCents: null,
        isAmountUndefined: true,
        categoryId: billsCatId,
        paymentMethod: 'BOLETO',
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-05-20',
        dayOfMonth: 20,
      },
    });

    const calRes = await app.inject({
      method: 'GET',
      url: '/api/v1/calendar?month=2026-05',
      headers,
    });
    expect(calRes.statusCode).toBe(200);

    const cal = calRes.json<{
      summary: {
        month: string;
        totalEvents: number;
        pendingCount: number;
        undefinedAmountCount: number;
        statementsDueCount: number;
        expenseTotalCents: number;
      };
      days: Array<{
        date: string;
        hasPending: boolean;
        hasUndefinedAmount: boolean;
        events: Array<{ kind: string; isRecurrent?: boolean }>;
      }>;
    }>();

    // Eventos esperados:
    // 2026-05-10: STATEMENT_CLOSING
    // 2026-05-17: TRANSACTION (Compra Cartão) + STATEMENT_DUE
    // 2026-05-20: TRANSACTION (Água Mensal - recorrente, PENDING, indefinida)
    expect(cal.summary.month).toBe('2026-05');
    expect(cal.summary.totalEvents).toBe(4);
    expect(cal.summary.pendingCount).toBe(1);
    expect(cal.summary.undefinedAmountCount).toBe(1);
    expect(cal.summary.statementsDueCount).toBe(1);
    expect(cal.summary.expenseTotalCents).toBe(45000);

    expect(cal.days.map((d) => d.date)).toEqual([
      '2026-05-10',
      '2026-05-17',
      '2026-05-20',
    ]);
    expect(cal.days[0]!.events.map((e) => e.kind)).toEqual([
      'STATEMENT_CLOSING',
    ]);
    expect(cal.days[1]!.events.map((e) => e.kind)).toEqual([
      'TRANSACTION',
      'STATEMENT_DUE',
    ]);
    expect(cal.days[2]!.hasPending).toBe(true);
    expect(cal.days[2]!.hasUndefinedAmount).toBe(true);
    expect(cal.days[2]!.events[0]).toMatchObject({
      kind: 'TRANSACTION',
      isRecurrent: true,
    });
  });
});
