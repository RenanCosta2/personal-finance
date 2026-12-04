import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/server.js';
import {
  cleanupTestUsers,
  getSystemCategoryId,
  registerTestUser,
} from './helpers.js';

describe('Multi-Tenant Isolation (Anti-IDOR) & Categories Rules', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    app = await buildServer();
  });

  afterAll(async () => {
    await cleanupTestUsers(createdUserIds);
    await app.close();
  });

  it('bloqueia acesso cross-tenant (anti-IDOR) em contas, cartões, categorias e transações', async () => {
    const userA = await registerTestUser(app, createdUserIds, 'tenantA');
    const userB = await registerTestUser(app, createdUserIds, 'tenantB');
    const foodCategoryId = await getSystemCategoryId('Alimentação');

    // User A cria conta
    const accRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: {
        name: 'Conta Nubank',
        institution: 'Nubank',
        type: 'CHECKING',
        color: '#820AD1',
      },
    });
    expect(accRes.statusCode).toBe(201);
    const accountAId = accRes.json<{ data: { id: string } }>().data.id;

    // User A cria cartão
    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: {
        name: 'Cartão A',
        accountId: accountAId,
        lastFourDigits: '1234',
        creditLimitCents: 500000,
        closingDay: 10,
        dueDay: 17,
      },
    });
    expect(cardRes.statusCode).toBe(201);
    const cardAId = cardRes.json<{ data: { id: string } }>().data.id;

    // User A cria categoria customizada
    const catRes = await app.inject({
      method: 'POST',
      url: '/api/v1/categories',
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: {
        name: 'Pets Exclusivo',
        type: 'EXPENSE',
        color: '#10B981',
      },
    });
    expect(catRes.statusCode).toBe(201);
    const catAId = catRes.json<{ data: { id: string } }>().data.id;

    // User A cria transação pendente
    const txRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: { authorization: `Bearer ${userA.accessToken}` },
      payload: {
        type: 'EXPENSE',
        status: 'PENDING',
        amountCents: 4500,
        description: 'Almoço User A',
        occurredOn: '2026-05-05',
        paymentMethod: 'PIX',
        categoryId: foodCategoryId,
        accountId: accountAId,
      },
    });
    expect(txRes.statusCode).toBe(201);
    const txAId = txRes.json<{ data: { id: string } }>().data.id;

    // User B tenta ler/editar/confirmar/deletar recursos do User A -> tudo 404
    const bHeaders = { authorization: `Bearer ${userB.accessToken}` };

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/v1/accounts/${accountAId}`,
          headers: bHeaders,
          payload: { name: 'Hackeada' },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/v1/accounts/${accountAId}`,
          headers: bHeaders,
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/v1/credit-cards/${cardAId}`,
          headers: bHeaders,
          payload: { name: 'Hackeado' },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/transactions/${txAId}`,
          headers: bHeaders,
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/v1/transactions/${txAId}`,
          headers: bHeaders,
          payload: { description: 'Hackeada' },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/v1/transactions/${txAId}/confirm`,
          headers: bHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/v1/transactions/${txAId}`,
          headers: bHeaders,
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/v1/categories/${catAId}`,
          headers: bHeaders,
          payload: { name: 'Hack' },
        })
      ).statusCode,
    ).toBe(404);

    // User B tenta criar transação referenciando accountId do User A -> 404
    const crossFkRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: bHeaders,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 1000,
        description: 'FK cross-tenant',
        occurredOn: '2026-05-05',
        paymentMethod: 'PIX',
        categoryId: foodCategoryId,
        accountId: accountAId,
      },
    });
    expect(crossFkRes.statusCode).toBe(404);
  });

  it('protege categorias padrão do sistema contra edição/exclusão (403) e inclui BOTH ao filtrar por tipo', async () => {
    const user = await registerTestUser(app, createdUserIds, 'cat');
    const headers = { authorization: `Bearer ${user.accessToken}` };

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/v1/categories?type=EXPENSE',
      headers,
    });
    expect(listRes.statusCode).toBe(200);
    const categories = listRes.json<{
      data: Array<{ id: string; name: string; type: string; isSystem: boolean }>;
    }>().data;

    expect(categories.some((c) => c.name === 'Alimentação')).toBe(true);
    expect(categories.some((c) => c.name === 'Outros' && c.type === 'BOTH')).toBe(
      true,
    );
    expect(categories.some((c) => c.name === 'Salário')).toBe(false);

    const systemCat = categories.find((c) => c.isSystem)!;

    const patchSysRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/categories/${systemCat.id}`,
      headers,
      payload: { name: 'Alterada' },
    });
    expect(patchSysRes.statusCode).toBe(403);
    expect(patchSysRes.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });

    const delSysRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/categories/${systemCat.id}`,
      headers,
    });
    expect(delSysRes.statusCode).toBe(403);
    expect(delSysRes.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
  });
});
