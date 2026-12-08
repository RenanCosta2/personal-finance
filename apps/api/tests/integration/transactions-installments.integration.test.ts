import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/server.js';
import { prisma } from '../../src/lib/prisma.js';
import {
  cleanupTestUsers,
  getSystemCategoryId,
  registerTestUser,
} from './helpers.js';

describe('Transactions, Installments, Statements & Idempotency Integration', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    app = await buildServer();
  });

  afterAll(async () => {
    await cleanupTestUsers(createdUserIds);
    await app.close();
  });

  it('valida transação PENDING com amountCents null -> erro 400 sem valor -> 200 CONFIRMED com valor', async () => {
    const user = await registerTestUser(app, createdUserIds, 'pending');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const categoryId = await getSystemCategoryId('Contas Fixas');

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers,
      payload: {
        type: 'EXPENSE',
        status: 'PENDING',
        amountCents: null,
        description: 'Conta de Luz',
        occurredOn: '2026-05-10',
        paymentMethod: 'BOLETO',
        categoryId,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json<{
      data: { id: string; status: string; amountCents: number | null };
    }>().data;
    expect(created.status).toBe('PENDING');
    expect(created.amountCents).toBeNull();

    // Tentar confirmar sem valor -> 400 VALIDATION_ERROR
    const failConfirmRes = await app.inject({
      method: 'POST',
      url: `/api/v1/transactions/${created.id}/confirm`,
      headers,
      payload: {},
    });
    expect(failConfirmRes.statusCode).toBe(400);
    expect(failConfirmRes.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });

    // Confirmar com valor -> 200 CONFIRMED
    const okConfirmRes = await app.inject({
      method: 'POST',
      url: `/api/v1/transactions/${created.id}/confirm`,
      headers,
      payload: { amountCents: 18450 },
    });
    expect(okConfirmRes.statusCode).toBe(200);
    const confirmed = okConfirmRes.json<{
      data: { status: string; amountCents: number };
    }>().data;
    expect(confirmed.status).toBe('CONFIRMED');
    expect(confirmed.amountCents).toBe(18450);
  });

  it('cria parcelamento 3x no cartão gerando 1 InstallmentGroup, 3 faturas e 3 parcelas com soma exata + pagamento de fatura + exclusão do grupo', async () => {
    const user = await registerTestUser(app, createdUserIds, 'inst');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const categoryId = await getSystemCategoryId('Compras');

    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: {
        name: 'Mastercard Black',
        lastFourDigits: '9876',
        creditLimitCents: 1000000,
        closingDay: 10,
        dueDay: 17,
      },
    });
    expect(cardRes.statusCode).toBe(201);
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    const instRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions/installments',
      headers,
      payload: {
        description: 'Monitor 4K',
        totalAmountCents: 10000,
        totalInstallments: 3,
        purchaseOn: '2026-05-05',
        categoryId,
        creditCardId: cardId,
        status: 'PENDING',
      },
    });
    expect(instRes.statusCode).toBe(201);

    const payload = instRes.json<{
      data: {
        installmentGroup: {
          id: string;
          totalAmountCents: number;
          totalInstallments: number;
        };
        transactions: Array<{
          id: string;
          amountCents: number;
          installmentNumber: number;
          totalInstallments: number;
          occurredOn: string;
          settlementOn: string;
          statementId: string;
        }>;
      };
    }>().data;

    expect(payload.installmentGroup.totalAmountCents).toBe(10000);
    expect(payload.installmentGroup.totalInstallments).toBe(3);
    expect(payload.transactions).toHaveLength(3);
    expect(payload.transactions.map((t) => t.amountCents)).toEqual([
      3334, 3333, 3333,
    ]);
    expect(
      payload.transactions.reduce((acc, t) => acc + t.amountCents, 0),
    ).toBe(10000);
    expect(payload.transactions.map((t) => t.settlementOn)).toEqual([
      '2026-05-17',
      '2026-06-17',
      '2026-07-17',
    ]);
    expect(payload.transactions.every((t) => t.occurredOn === '2026-05-05')).toBe(
      true,
    );

    // Conferir faturas geradas
    const statementsRes = await app.inject({
      method: 'GET',
      url: `/api/v1/credit-cards/${cardId}/statements?year=2026`,
      headers,
    });
    expect(statementsRes.statusCode).toBe(200);
    const statements = statementsRes.json<{
      data: Array<{
        id: string;
        referenceMonth: number;
        totalAmountCents: number;
        itemsCount: number;
        status: string;
      }>;
    }>().data;
    expect(statements).toHaveLength(3);

    const mayStatement = statements.find((s) => s.referenceMonth === 5)!;
    expect(mayStatement.totalAmountCents).toBe(3334);
    expect(mayStatement.itemsCount).toBe(1);

    // Detalhes da fatura
    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/statements/${mayStatement.id}`,
      headers,
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json<{ data: { transactions: unknown[] } }>().data.transactions).toHaveLength(1);

    // Pagar fatura de maio -> status PAID e confirma parcela PENDING
    const payRes = await app.inject({
      method: 'POST',
      url: `/api/v1/statements/${mayStatement.id}/pay`,
      headers,
    });
    expect(payRes.statusCode).toBe(200);
    expect(payRes.json<{ data: { status: string; paidAt: string } }>().data.status).toBe('PAID');

    const firstTxAfterPay = await prisma.transaction.findUnique({
      where: { id: payload.transactions[0]!.id },
    });
    expect(firstTxAfterPay?.status).toBe('CONFIRMED');

    // Excluir grupo de parcelamento (soft delete de todas as parcelas)
    const delGroupRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/installment-groups/${payload.installmentGroup.id}`,
      headers,
    });
    expect(delGroupRes.statusCode).toBe(204);

    const activeLeft = await prisma.transaction.count({
      where: {
        installmentGroupId: payload.installmentGroup.id,
        deletedAt: null,
      },
    });
    expect(activeLeft).toBe(0);
  });

  it('cria compra parcelada em 12x (R$ 450,00 em 2026-08-22) em lote gerando 12 faturas e 12 parcelas ordenadas 1..12 de 3750 centavos', async () => {
    const user = await registerTestUser(app, createdUserIds, 'inst12x');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const categoryId = await getSystemCategoryId('Compras');

    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: {
        name: 'Cartão 12x Produção',
        lastFourDigits: '4500',
        creditLimitCents: 500000,
        closingDay: 10,
        dueDay: 17,
      },
    });
    expect(cardRes.statusCode).toBe(201);
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    const instRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions/installments',
      headers,
      payload: {
        description: 'Compra 12x Real',
        totalAmountCents: 45000,
        totalInstallments: 12,
        purchaseOn: '2026-08-22',
        categoryId,
        creditCardId: cardId,
        status: 'CONFIRMED',
      },
    });
    expect(instRes.statusCode).toBe(201);

    const payload = instRes.json<{
      data: {
        installmentGroup: {
          id: string;
          totalAmountCents: number;
          totalInstallments: number;
        };
        transactions: Array<{
          id: string;
          status: string;
          amountCents: number;
          installmentNumber: number;
          totalInstallments: number;
          occurredOn: string;
          settlementOn: string;
          statementId: string;
        }>;
      };
    }>().data;

    expect(payload.installmentGroup.totalAmountCents).toBe(45000);
    expect(payload.installmentGroup.totalInstallments).toBe(12);
    expect(payload.transactions).toHaveLength(12);
    expect(payload.transactions.map((t) => t.installmentNumber)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(payload.transactions.every((t) => t.amountCents === 3750)).toBe(true);
    expect(payload.transactions.every((t) => t.status === 'CONFIRMED')).toBe(
      true,
    );
    expect(
      payload.transactions.every((t) => t.occurredOn === '2026-08-22'),
    ).toBe(true);
    expect(
      payload.transactions.reduce((acc, t) => acc + t.amountCents, 0),
    ).toBe(45000);

    const uniqueStatementIds = new Set(
      payload.transactions.map((t) => t.statementId),
    );
    expect(uniqueStatementIds.size).toBe(12);

    const dbStatementsCount = await prisma.creditCardStatement.count({
      where: { userId: user.userId, creditCardId: cardId },
    });
    expect(dbStatementsCount).toBe(12);
  });

  it('garante idempotência via Idempotency-Key (replay exato e 409 em payload divergente)', async () => {
    const user = await registerTestUser(app, createdUserIds, 'idemp');
    const categoryId = await getSystemCategoryId('Alimentação');
    const idemKey = `tx-${randomUUID()}`;

    const requestBody = {
      type: 'EXPENSE',
      status: 'CONFIRMED',
      amountCents: 5500,
      description: 'Supermercado',
      occurredOn: '2026-05-12',
      paymentMethod: 'DEBIT',
      categoryId,
    };

    const firstRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: {
        authorization: `Bearer ${user.accessToken}`,
        'idempotency-key': idemKey,
      },
      payload: requestBody,
    });
    expect(firstRes.statusCode).toBe(201);
    const firstBody = firstRes.json<{ data: { id: string } }>();

    // Repetição com mesmo payload -> mesma resposta e mesmo ID
    const replayRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: {
        authorization: `Bearer ${user.accessToken}`,
        'idempotency-key': idemKey,
      },
      payload: requestBody,
    });
    expect(replayRes.statusCode).toBe(201);
    expect(replayRes.json()).toEqual(firstBody);

    // Mesmo key com payload diferente -> 409 CONFLICT
    const conflictRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: {
        authorization: `Bearer ${user.accessToken}`,
        'idempotency-key': idemKey,
      },
      payload: {
        ...requestBody,
        amountCents: 9999,
      },
    });
    expect(conflictRes.statusCode).toBe(409);
    expect(conflictRes.json()).toMatchObject({
      error: { code: 'CONFLICT' },
    });

    // Garantir que apenas 1 transação foi persistida
    const count = await prisma.transaction.count({
      where: { userId: user.userId, deletedAt: null },
    });
    expect(count).toBe(1);
  });
});
