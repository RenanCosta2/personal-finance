import { gunzipSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../../src/server.js';
import { prisma } from '../../src/lib/prisma.js';
import {
  addUtcMonths,
  formatYearMonth,
  getCurrentUtcMonth,
  getMonthRangeUtc,
  getTodayUtcIso,
  parseYearMonth,
} from '../../src/lib/date.js';
import {
  getRecurrenceMaterializationCacheStats,
  invalidateRecurrenceMaterializationCache,
  materializeUserRecurrences,
} from '../../src/modules/recurrences/recurrences.service.js';
import {
  cleanupTestUsers,
  getSystemCategoryId,
  registerTestUser,
} from './helpers.js';

describe('Wave 6 Performance, Caching, SQL Aggregation & HTTP Compression (integration)', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];
  let expenseCategoryId: string;
  let incomeCategoryId: string;

  beforeAll(async () => {
    app = await buildServer();
    await app.ready();
    expenseCategoryId = await getSystemCategoryId('Moradia');
    incomeCategoryId = await getSystemCategoryId('Salário');
  });

  afterAll(async () => {
    await cleanupTestUsers(createdUserIds);
    await app.close();
  });

  it('caches materializeUserRecurrences, deduplicates in-flight calls and invalidates on recurrence CRUD', async () => {
    const user = await registerTestUser(app, createdUserIds, 'wave6-cache');
    const authHeaders = { authorization: `Bearer ${user.accessToken}` };

    const currentMonth = getCurrentUtcMonth();
    const { year, month } = parseYearMonth(currentMonth);
    const nextMonthRef = addUtcMonths(year, month, 1);
    const nextMonthStr = formatYearMonth(nextMonthRef.year, nextMonthRef.month);
    const currentRange = getMonthRangeUtc(currentMonth);
    const nextRange = getMonthRangeUtc(nextMonthStr);

    const createRule1 = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences',
      headers: authHeaders,
      payload: {
        type: 'EXPENSE',
        description: 'Internet Fibra Cache',
        defaultAmountCents: 12000,
        isAmountUndefined: false,
        categoryId: expenseCategoryId,
        paymentMethod: 'PIX',
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: currentRange.fromIso,
        dayOfMonth: 10,
      },
    });
    expect(createRule1.statusCode).toBe(201);
    const rule1Id = createRule1.json<{ data: { id: string } }>().data.id;

    // 1. Primeira chamada consulta o banco e popula o cache até nextRange.toIso
    const statsBeforeFirst = getRecurrenceMaterializationCacheStats();
    const first = await materializeUserRecurrences(
      user.userId,
      nextRange.toIso,
    );
    const statsAfterFirst = getRecurrenceMaterializationCacheStats();
    expect(first.createdCount).toBe(2);
    expect(statsAfterFirst.dbExecutions - statsBeforeFirst.dbExecutions).toBe(
      1,
    );

    // 2. Chamada repetida (mesmo horizonte ou menor) usa cache em memória sem consultar o banco
    const secondSame = await materializeUserRecurrences(
      user.userId,
      nextRange.toIso,
    );
    const secondSmaller = await materializeUserRecurrences(
      user.userId,
      currentRange.toIso,
    );
    const statsAfterCacheHits = getRecurrenceMaterializationCacheStats();
    expect(secondSame).toEqual({
      until: nextRange.toIso,
      createdCount: 0,
      skippedCount: 0,
    });
    expect(secondSmaller).toEqual({
      until: currentRange.toIso,
      createdCount: 0,
      skippedCount: 0,
    });
    expect(
      statsAfterCacheHits.dbExecutions - statsAfterFirst.dbExecutions,
    ).toBe(0);
    expect(statsAfterCacheHits.cacheHits - statsAfterFirst.cacheHits).toBe(2);

    // 3. Criar nova recorrência invalida o cache e rematerializa corretamente
    const createRule2 = await app.inject({
      method: 'POST',
      url: '/api/v1/recurrences',
      headers: authHeaders,
      payload: {
        type: 'EXPENSE',
        description: 'Streaming Cache',
        defaultAmountCents: 5000,
        isAmountUndefined: false,
        categoryId: expenseCategoryId,
        paymentMethod: 'PIX',
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: currentRange.fromIso,
        dayOfMonth: 15,
      },
    });
    expect(createRule2.statusCode).toBe(201);

    const statsBeforeAfterCreate = getRecurrenceMaterializationCacheStats();
    const afterCreate = await materializeUserRecurrences(
      user.userId,
      nextRange.toIso,
    );
    const statsAfterCreate = getRecurrenceMaterializationCacheStats();
    expect(afterCreate.createdCount).toBe(2);
    expect(
      statsAfterCreate.dbExecutions - statsBeforeAfterCreate.dbExecutions,
    ).toBe(1);

    // 4. Editar e excluir recorrência também invalidam o cache
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/recurrences/${rule1Id}`,
      headers: authHeaders,
      payload: {
        description: 'Internet Fibra Atualizada',
      },
    });
    expect(patchRes.statusCode).toBe(200);

    const statsBeforePatchMat = getRecurrenceMaterializationCacheStats();
    await materializeUserRecurrences(user.userId, nextRange.toIso);
    const statsAfterPatchMat = getRecurrenceMaterializationCacheStats();
    expect(
      statsAfterPatchMat.dbExecutions - statsBeforePatchMat.dbExecutions,
    ).toBe(1);

    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/recurrences/${rule1Id}?deleteTransactions=PENDING_ONLY`,
      headers: authHeaders,
    });
    expect(deleteRes.statusCode).toBe(200);

    const statsBeforeDeleteMat = getRecurrenceMaterializationCacheStats();
    await materializeUserRecurrences(user.userId, nextRange.toIso);
    const statsAfterDeleteMat = getRecurrenceMaterializationCacheStats();
    expect(
      statsAfterDeleteMat.dbExecutions - statsBeforeDeleteMat.dbExecutions,
    ).toBe(1);

    // 5. Deduplicação in-flight: chamadas simultâneas após invalidação consultam o banco apenas 1 vez
    invalidateRecurrenceMaterializationCache(user.userId);
    const statsBeforeConcurrent = getRecurrenceMaterializationCacheStats();

    const [concurrentA, concurrentB] = await Promise.all([
      materializeUserRecurrences(user.userId, nextRange.toIso),
      materializeUserRecurrences(user.userId, nextRange.toIso),
    ]);
    const statsAfterConcurrent = getRecurrenceMaterializationCacheStats();
    expect(concurrentA.until).toBe(nextRange.toIso);
    expect(concurrentB.until).toBe(nextRange.toIso);
    expect(
      statsAfterConcurrent.dbExecutions - statsBeforeConcurrent.dbExecutions,
    ).toBe(1);
    expect(
      statsAfterConcurrent.inFlightDedups -
        statsBeforeConcurrent.inFlightDedups,
    ).toBe(1);
  });

  it('handles optimized withIdempotency: create, replay, payload conflict (409) and expired key reuse', async () => {
    const user = await registerTestUser(app, createdUserIds, 'wave6-idem');
    const authHeaders = { authorization: `Bearer ${user.accessToken}` };
    const key = `wave6-key-${Date.now()}`;
    const todayIso = getTodayUtcIso();

    const payload = {
      type: 'EXPENSE',
      status: 'CONFIRMED',
      amountCents: 7500,
      description: 'Compra Idempotente Wave 6',
      occurredOn: todayIso,
      paymentMethod: 'PIX',
      categoryId: expenseCategoryId,
    };

    const firstRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: {
        ...authHeaders,
        'idempotency-key': key,
      },
      payload,
    });
    expect(firstRes.statusCode).toBe(201);
    const firstId = firstRes.json<{ data: { id: string } }>().data.id;

    // Replay exato com mesma chave e payload
    const replayRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: {
        ...authHeaders,
        'idempotency-key': key,
      },
      payload,
    });
    expect(replayRes.statusCode).toBe(201);
    expect(replayRes.json<{ data: { id: string } }>().data.id).toBe(firstId);

    // Conflito 409 com payload diferente
    const conflictRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: {
        ...authHeaders,
        'idempotency-key': key,
      },
      payload: {
        ...payload,
        amountCents: 9900,
      },
    });
    expect(conflictRes.statusCode).toBe(409);
    expect(conflictRes.json<{ error: { code: string } }>().error.code).toBe(
      'CONFLICT',
    );

    // Simula expiração da chave no banco -> deve limpar expirada e criar nova transação
    await prisma.idempotencyKey.updateMany({
      where: {
        userId: user.userId,
        key,
      },
      data: {
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const afterExpiryRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: {
        ...authHeaders,
        'idempotency-key': key,
      },
      payload: {
        ...payload,
        amountCents: 8800,
        description: 'Compra Pós-Expiração',
      },
    });
    expect(afterExpiryRes.statusCode).toBe(201);
    const secondId = afterExpiryRes.json<{ data: { id: string } }>().data.id;
    expect(secondId).not.toBe(firstId);
  });

  it('preserves exact netWorth SQL aggregation and statement groupBy totals in dashboard and calendar', async () => {
    const user = await registerTestUser(app, createdUserIds, 'wave6-sql');
    const authHeaders = { authorization: `Bearer ${user.accessToken}` };

    // Saldo inicial de R$ 1.000,00 em 2026-01-01
    const balanceRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/auth/me/initial-balance',
      headers: authHeaders,
      payload: {
        initialBalanceCents: 100_000,
        initialBalanceOn: '2026-01-01',
      },
    });
    expect(balanceRes.statusCode).toBe(200);

    // Cartão com fechamento dia 10 e vencimento dia 15
    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers: authHeaders,
      payload: {
        name: 'Cartão Wave 6',
        closingDay: 10,
        dueDay: 15,
      },
    });
    expect(cardRes.statusCode).toBe(201);
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    // 1. Receita confirmada anterior (2026-02-05): +50000
    const inc1 = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders,
      payload: {
        type: 'INCOME',
        status: 'CONFIRMED',
        amountCents: 50_000,
        description: 'Freela Fevereiro',
        occurredOn: '2026-02-05',
        paymentMethod: 'PIX',
        categoryId: incomeCategoryId,
      },
    });
    expect(inc1.statusCode).toBe(201);

    // 2. Despesa no cartão em 2026-03-05 -> fatura vencimento 2026-03-15: -15000 (CONFIRMED)
    const cc1 = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 15_000,
        description: 'Supermercado Cartão',
        occurredOn: '2026-03-05',
        paymentMethod: 'CREDIT',
        categoryId: expenseCategoryId,
        creditCardId: cardId,
      },
    });
    expect(cc1.statusCode).toBe(201);

    // 3. Despesa pendente sem valor no mesmo cartão em 2026-03-06 (entra em itemsCount, soma 0)
    const ccPendingNull = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders,
      payload: {
        type: 'EXPENSE',
        status: 'PENDING',
        amountCents: null,
        description: 'Assinatura Variável',
        occurredOn: '2026-03-06',
        paymentMethod: 'CREDIT',
        categoryId: expenseCategoryId,
        creditCardId: cardId,
      },
    });
    expect(ccPendingNull.statusCode).toBe(201);

    // 4. Despesa no mesmo cartão cancelada (NÃO deve entrar em totalAmountCents nem itemsCount)
    const ccCancelled = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 99_999,
        description: 'Compra Cancelada',
        occurredOn: '2026-03-07',
        paymentMethod: 'CREDIT',
        categoryId: expenseCategoryId,
        creditCardId: cardId,
      },
    });
    expect(ccCancelled.statusCode).toBe(201);
    const cancelledId = ccCancelled.json<{ data: { id: string } }>().data.id;
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/transactions/${cancelledId}/cancel`,
      headers: authHeaders,
    });
    expect(cancelRes.statusCode).toBe(200);

    // 5. Despesa pendente em 2026-03-20: -20000 (PENDING)
    const expPending = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders,
      payload: {
        type: 'EXPENSE',
        status: 'PENDING',
        amountCents: 20_000,
        description: 'Conta de Luz Março',
        occurredOn: '2026-03-20',
        paymentMethod: 'BOLETO',
        categoryId: expenseCategoryId,
      },
    });
    expect(expPending.statusCode).toBe(201);

    const summaryRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/summary?month=2026-03',
      headers: authHeaders,
    });
    expect(summaryRes.statusCode).toBe(200);

    const summary = summaryRes.json<{
      statements: Array<{
        cardName: string;
        totalAmountCents: number;
        itemsCount: number;
      }>;
      netWorth: {
        initialBalanceCents: number;
        initialBalanceOn: string;
        currentBalanceCents: number;
        periodEndConfirmedBalanceCents: number;
        periodEndProjectedBalanceCents: number;
      } | null;
    }>();

    // Fatura de Março: 15000 (CONFIRMED) + null (PENDING) -> total 15000, itemsCount 2 (cancelada excluída)
    expect(summary.statements).toHaveLength(1);
    expect(summary.statements[0]?.cardName).toBe('Cartão Wave 6');
    expect(summary.statements[0]?.totalAmountCents).toBe(15_000);
    expect(summary.statements[0]?.itemsCount).toBe(2);

    // Patrimônio até fim de Março:
    // initial 100000 + confirmed (+50000 -15000) = 135000
    // projected: 135000 + pending (-20000) = 115000
    expect(summary.netWorth).not.toBeNull();
    expect(summary.netWorth?.initialBalanceCents).toBe(100_000);
    expect(summary.netWorth?.initialBalanceOn).toBe('2026-01-01');
    expect(summary.netWorth?.periodEndConfirmedBalanceCents).toBe(135_000);
    expect(summary.netWorth?.periodEndProjectedBalanceCents).toBe(115_000);

    // Calendário de Março: STATEMENT_DUE e STATEMENT_CLOSING com mesmos agregados groupBy
    const calendarRes = await app.inject({
      method: 'GET',
      url: '/api/v1/calendar?month=2026-03',
      headers: authHeaders,
    });
    expect(calendarRes.statusCode).toBe(200);
    const calendar = calendarRes.json<{
      days: Array<{
        date: string;
        events: Array<{
          kind: string;
          totalAmountCents?: number;
          itemsCount?: number;
        }>;
      }>;
    }>();

    const dueDay = calendar.days.find((d) => d.date === '2026-03-15');
    const dueEvent = dueDay?.events.find((e) => e.kind === 'STATEMENT_DUE');
    expect(dueEvent?.totalAmountCents).toBe(15_000);
    expect(dueEvent?.itemsCount).toBe(2);
  });

  it('compresses JSON payloads above 1024 bytes when client sends Accept-Encoding: gzip', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/docs/json',
      headers: {
        'accept-encoding': 'gzip',
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');

    const decompressed = gunzipSync(res.rawPayload).toString('utf8');
    const parsed = JSON.parse(decompressed) as { openapi?: string };
    expect(parsed.openapi).toBeTruthy();
  });
});
