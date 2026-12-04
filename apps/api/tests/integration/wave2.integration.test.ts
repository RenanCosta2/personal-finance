import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/server.js';
import { prisma } from '../../src/lib/prisma.js';
import {
  cleanupTestUsers,
  extractRefreshCookie,
  getSystemCategoryId,
  registerTestUser,
} from './helpers.js';

describe('Wave 2 Integration — Multi-filters, Summary, Dashboard Filters & Account Settings', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    app = await buildServer();
  });

  afterAll(async () => {
    await cleanupTestUsers(createdUserIds);
    await app.close();
  });

  it('filtra GET /transactions por meses não consecutivos, multi-categorias/statuses e calcula summary total independente da paginação', async () => {
    const user = await registerTestUser(app, createdUserIds, 'w2-tx');
    const headers = { authorization: `Bearer ${user.accessToken}` };

    const foodCatId = await getSystemCategoryId('Alimentação');
    const housingCatId = await getSystemCategoryId('Moradia');
    const salaryCatId = await getSystemCategoryId('Salário');
    const leisureCatId = await getSystemCategoryId('Lazer');

    // Criar transações em Abril (2026-04), Maio (2026-05) e Junho (2026-06)
    const payloads = [
      // Abril: Receita confirmada 500000
      {
        type: 'INCOME',
        status: 'CONFIRMED',
        amountCents: 500000,
        description: 'Salário Abril',
        occurredOn: '2026-04-05',
        paymentMethod: 'BANK_TRANSFER',
        categoryId: salaryCatId,
      },
      // Abril: Despesa confirmada 12000 (Alimentação)
      {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 12000,
        description: 'Mercado Abril',
        occurredOn: '2026-04-10',
        paymentMethod: 'PIX',
        categoryId: foodCatId,
      },
      // Abril: Despesa pendente indefinida (Moradia)
      {
        type: 'EXPENSE',
        status: 'PENDING',
        amountCents: null,
        description: 'Condomínio Abril',
        occurredOn: '2026-04-15',
        paymentMethod: 'BOLETO',
        categoryId: housingCatId,
      },
      // Maio (fora do filtro months=2026-04,2026-06!)
      {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 99999,
        description: 'Despesa Maio Ignorada',
        occurredOn: '2026-05-12',
        paymentMethod: 'PIX',
        categoryId: foodCatId,
      },
      // Junho: Despesa pendente 25000 (Moradia)
      {
        type: 'EXPENSE',
        status: 'PENDING',
        amountCents: 25000,
        description: 'Aluguel Junho',
        occurredOn: '2026-06-05',
        paymentMethod: 'PIX',
        categoryId: housingCatId,
      },
      // Junho: Despesa cancelada 80000 (Alimentação) -> não soma, mas conta em cancelledCount
      {
        type: 'EXPENSE',
        status: 'CANCELLED',
        amountCents: 80000,
        description: 'Compra Cancelada Junho',
        occurredOn: '2026-06-10',
        paymentMethod: 'DEBIT',
        categoryId: foodCatId,
      },
      // Junho: Lazer (fora do filtro de categorias)
      {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 15000,
        description: 'Cinema Junho',
        occurredOn: '2026-06-12',
        paymentMethod: 'PIX',
        categoryId: leisureCatId,
      },
    ];

    for (const payload of payloads) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/transactions',
        headers,
        payload,
      });
      expect(res.statusCode).toBe(201);
    }

    // Consultar months=2026-04,2026-06 com categoryIds múltiplos e pageSize=1
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/transactions?months=2026-04,2026-06&categoryIds=${foodCatId},${housingCatId}&categoryId=${salaryCatId}&page=1&pageSize=1`,
      headers,
    });
    expect(res.statusCode).toBe(200);

    const body = res.json<{
      data: Array<{ id: string; description: string }>;
      meta: { page: number; pageSize: number; total: number; totalPages: number };
      summary: {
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
      };
    }>();

    // Apenas 1 item na página, mas 5 itens totais no filtro (exclui Maio e exclui Lazer)
    expect(body.data).toHaveLength(1);
    expect(body.meta).toEqual({
      page: 1,
      pageSize: 1,
      total: 5,
      totalPages: 5,
    });

    // Summary agrega TODOS os 5 registros do filtro (ignorando CANCELLED nos valores)
    expect(body.summary).toEqual({
      totalCount: 5,
      incomeConfirmedCents: 500000,
      incomePendingCents: 0,
      incomeTotalCents: 500000,
      expenseConfirmedCents: 12000,
      expensePendingCents: 25000,
      expenseTotalCents: 37000,
      netTotalCents: 463000,
      undefinedAmountCount: 1,
      cancelledCount: 1,
    });

    // Filtrar apenas por statuses=CONFIRMED,PENDING usando query params repetidos
    const noCancelledRes = await app.inject({
      method: 'GET',
      url: `/api/v1/transactions?months=2026-04&months=2026-06&categoryIds=${foodCatId}&categoryIds=${housingCatId}&statuses=CONFIRMED&statuses=PENDING`,
      headers,
    });
    expect(noCancelledRes.statusCode).toBe(200);
    const noCancelledBody = noCancelledRes.json<{
      meta: { total: number };
      summary: { cancelledCount: number; expenseTotalCents: number };
    }>();
    expect(noCancelledBody.meta.total).toBe(3);
    expect(noCancelledBody.summary.cancelledCount).toBe(0);
    expect(noCancelledBody.summary.expenseTotalCents).toBe(37000);
  });

  it('aplica filtros opcionais em GET /dashboard/summary e GET /dashboard/cashflow comparando com visão geral', async () => {
    const user = await registerTestUser(app, createdUserIds, 'w2-dash');
    const headers = { authorization: `Bearer ${user.accessToken}` };

    const foodCatId = await getSystemCategoryId('Alimentação');
    const shoppingCatId = await getSystemCategoryId('Compras');
    const salaryCatId = await getSystemCategoryId('Salário');

    // Criar 2 cartões
    const card1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: { name: 'Cartão Visa', closingDay: 10, dueDay: 17 },
    });
    const card1Id = card1Res.json<{ data: { id: string } }>().data.id;

    const card2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: { name: 'Cartão Master', closingDay: 10, dueDay: 17 },
    });
    const card2Id = card2Res.json<{ data: { id: string } }>().data.id;

    // Transações em Maio 2026 (compras antes do fechamento dia 10 -> vencimento 2026-05-17)
    const txs = [
      {
        type: 'INCOME',
        status: 'CONFIRMED',
        amountCents: 400000,
        description: 'Salário',
        occurredOn: '2026-05-01',
        paymentMethod: 'BANK_TRANSFER',
        categoryId: salaryCatId,
      },
      {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 30000,
        description: 'Restaurante Visa',
        occurredOn: '2026-05-03',
        paymentMethod: 'CREDIT',
        categoryId: foodCatId,
        creditCardId: card1Id,
      },
      {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 70000,
        description: 'Loja Master',
        occurredOn: '2026-05-04',
        paymentMethod: 'CREDIT',
        categoryId: shoppingCatId,
        creditCardId: card2Id,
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

    // 1. Visão geral sem filtros
    const allSummaryRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/summary?month=2026-05',
      headers,
    });
    expect(allSummaryRes.statusCode).toBe(200);
    const allSummary = allSummaryRes.json<{
      totals: { incomeTotalCents: number; expenseTotalCents: number };
      statements: Array<{ creditCardId: string }>;
      appliedFilters: { categoryIds: string[]; creditCardIds: string[] };
    }>();
    expect(allSummary.totals.incomeTotalCents).toBe(400000);
    expect(allSummary.totals.expenseTotalCents).toBe(100000);
    expect(allSummary.statements).toHaveLength(2);
    expect(allSummary.appliedFilters.categoryIds).toEqual([]);
    expect(allSummary.appliedFilters.creditCardIds).toEqual([]);

    // 2. Filtrado por categoryIds=foodCatId
    const catSummaryRes = await app.inject({
      method: 'GET',
      url: `/api/v1/dashboard/summary?month=2026-05&categoryIds=${foodCatId}`,
      headers,
    });
    expect(catSummaryRes.statusCode).toBe(200);
    const catSummary = catSummaryRes.json<{
      totals: { incomeTotalCents: number; expenseTotalCents: number };
      appliedFilters: { categoryIds: string[] };
    }>();
    expect(catSummary.totals.incomeTotalCents).toBe(0);
    expect(catSummary.totals.expenseTotalCents).toBe(30000);
    expect(catSummary.appliedFilters.categoryIds).toEqual([foodCatId]);

    // 3. Filtrado por creditCardIds=card1Id -> filtra transações E statements!
    const cardSummaryRes = await app.inject({
      method: 'GET',
      url: `/api/v1/dashboard/summary?month=2026-05&creditCardIds=${card1Id}`,
      headers,
    });
    expect(cardSummaryRes.statusCode).toBe(200);
    const cardSummary = cardSummaryRes.json<{
      totals: { expenseTotalCents: number };
      statements: Array<{ creditCardId: string; totalAmountCents: number }>;
      appliedFilters: { creditCardIds: string[] };
    }>();
    expect(cardSummary.totals.expenseTotalCents).toBe(30000);
    expect(cardSummary.statements).toHaveLength(1);
    expect(cardSummary.statements[0]!.creditCardId).toBe(card1Id);
    expect(cardSummary.appliedFilters.creditCardIds).toEqual([card1Id]);

    // 4. Cashflow filtrado por creditCardIds=card2Id vs visão geral
    const allCashflowRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/cashflow?months=2&endMonth=2026-05',
      headers,
    });
    expect(allCashflowRes.statusCode).toBe(200);
    expect(
      allCashflowRes.json<{ series: Array<{ expenseConfirmedCents: number }> }>()
        .series[1]!.expenseConfirmedCents,
    ).toBe(100000);

    const card2CashflowRes = await app.inject({
      method: 'GET',
      url: `/api/v1/dashboard/cashflow?months=2&endMonth=2026-05&creditCardIds=${card2Id}`,
      headers,
    });
    expect(card2CashflowRes.statusCode).toBe(200);
    const card2Cashflow = card2CashflowRes.json<{
      series: Array<{ expenseConfirmedCents: number; incomeConfirmedCents: number }>;
      appliedFilters: { creditCardIds: string[] };
    }>();
    expect(card2Cashflow.series[1]!.expenseConfirmedCents).toBe(70000);
    expect(card2Cashflow.series[1]!.incomeConfirmedCents).toBe(0);
    expect(card2Cashflow.appliedFilters.creditCardIds).toEqual([card2Id]);
  });

  it('valida PATCH /auth/me (nome sem senha, e-mail exigindo senha atual, conflito 409 e sucesso 200)', async () => {
    const userA = await registerTestUser(app, createdUserIds, 'w2-meA');
    const userB = await registerTestUser(app, createdUserIds, 'w2-meB');
    const headersA = { authorization: `Bearer ${userA.accessToken}` };

    // 1. Alterar apenas nome sem senha -> 200
    const nameRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: headersA,
      payload: { name: 'Novo Nome User A' },
    });
    expect(nameRes.statusCode).toBe(200);
    expect(nameRes.json<{ user: { name: string } }>().user.name).toBe(
      'Novo Nome User A',
    );

    // 2. Alterar e-mail sem currentPassword -> 400 VALIDATION_ERROR
    const noPassRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: headersA,
      payload: { email: `novo-${randomUUID()}@test.financas.local` },
    });
    expect(noPassRes.statusCode).toBe(400);
    expect(noPassRes.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });

    // 3. Alterar e-mail com currentPassword incorreta -> 401 UNAUTHORIZED
    const wrongPassRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: headersA,
      payload: {
        email: `novo-${randomUUID()}@test.financas.local`,
        currentPassword: 'WrongPassword#999',
      },
    });
    expect(wrongPassRes.statusCode).toBe(401);
    expect(wrongPassRes.json()).toMatchObject({
      error: { code: 'UNAUTHORIZED' },
    });

    // 4. Alterar e-mail para e-mail do User B -> 409 CONFLICT
    const dupEmailRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: headersA,
      payload: {
        email: userB.email.toUpperCase(),
        currentPassword: userA.password,
      },
    });
    expect(dupEmailRes.statusCode).toBe(409);
    expect(dupEmailRes.json()).toMatchObject({
      error: { code: 'CONFLICT' },
    });

    // 5. Alterar e-mail com senha correta -> 200
    const newEmail = `updated-${randomUUID()}@test.financas.local`;
    const okEmailRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: headersA,
      payload: {
        email: newEmail.toUpperCase(),
        currentPassword: userA.password,
      },
    });
    expect(okEmailRes.statusCode).toBe(200);
    expect(okEmailRes.json<{ user: { email: string } }>().user.email).toBe(
      newEmail,
    );

    const profileAudit = await prisma.auditLog.findFirst({
      where: { userId: userA.userId, action: 'UPDATE_PROFILE' },
    });
    expect(profileAudit).not.toBeNull();
  });

  it('valida POST /auth/change-password (senha atual errada -> 401, mesma senha -> 400, sucesso revoga sessões antigas)', async () => {
    const user = await registerTestUser(app, createdUserIds, 'w2-pwd');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const oldRefreshCookie = user.refreshCookie;

    // 1. Senha atual errada -> 401 + audit CHANGE_PASSWORD_FAILED
    const wrongRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers,
      payload: {
        currentPassword: 'WrongPassword#1',
        newPassword: 'NewStrongPassword#2027',
      },
    });
    expect(wrongRes.statusCode).toBe(401);
    expect(wrongRes.json()).toMatchObject({
      error: { code: 'UNAUTHORIZED', message: 'Senha atual incorreta.' },
    });

    const failedAudit = await prisma.auditLog.findFirst({
      where: { userId: user.userId, action: 'CHANGE_PASSWORD_FAILED' },
    });
    expect(failedAudit).not.toBeNull();

    // 2. Nova senha igual à atual -> 400 VALIDATION_ERROR
    const sameRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers,
      payload: {
        currentPassword: user.password,
        newPassword: user.password,
      },
    });
    expect(sameRes.statusCode).toBe(400);
    expect(sameRes.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });

    // 3. Troca com sucesso -> 200 { user, accessToken } + novo cookie
    const newPassword = 'NewStrongPassword#2027';
    const okRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers,
      payload: {
        currentPassword: user.password,
        newPassword,
      },
    });
    expect(okRes.statusCode).toBe(200);
    const okBody = okRes.json<{ user: { id: string }; accessToken: string }>();
    expect(okBody.user.id).toBe(user.userId);
    expect(okBody.accessToken).toBeTruthy();

    const newRefreshCookie = extractRefreshCookie(okRes.headers['set-cookie']);
    expect(newRefreshCookie).not.toBe(oldRefreshCookie);

    // 4. Refresh token antigo foi revogado -> 401
    const oldRefreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: oldRefreshCookie },
    });
    expect(oldRefreshRes.statusCode).toBe(401);

    // 5. Novo refresh token continua ativo (em nova familyId, não afetado pelo reuso do antigo!)
    const newRefreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: newRefreshCookie },
    });
    expect(newRefreshRes.statusCode).toBe(200);

    // 6. Login com senha antiga falha (401) e com nova senha funciona (200)
    const oldLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: user.email, password: user.password },
    });
    expect(oldLoginRes.statusCode).toBe(401);

    const newLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: user.email, password: newPassword },
    });
    expect(newLoginRes.statusCode).toBe(200);

    const changeAudit = await prisma.auditLog.findFirst({
      where: { userId: user.userId, action: 'CHANGE_PASSWORD' },
    });
    expect(changeAudit).not.toBeNull();
  });
});
