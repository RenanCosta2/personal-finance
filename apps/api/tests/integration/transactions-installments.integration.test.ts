import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/server.js';
import { prisma } from '../../src/lib/prisma.js';
import {
  addUtcMonths,
  formatYearMonth,
  getCurrentUtcMonth,
  parseYearMonth,
} from '../../src/lib/date.js';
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

  it('herda accountId padrão do cartão no crédito e valida GET /installment-groups/:id (incluindo anti-IDOR)', async () => {
    const userA = await registerTestUser(app, createdUserIds, 'ig-get-a');
    const userB = await registerTestUser(app, createdUserIds, 'ig-get-b');
    const headersA = { authorization: `Bearer ${userA.accessToken}` };
    const headersB = { authorization: `Bearer ${userB.accessToken}` };
    const categoryId = await getSystemCategoryId('Compras');

    // Criar conta padrão vinculada ao cartão
    const accountRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: headersA,
      payload: {
        name: 'Conta Padrão Cartão',
        type: 'CHECKING',
      },
    });
    expect(accountRes.statusCode).toBe(201);
    const accountId = accountRes.json<{ data: { id: string } }>().data.id;

    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers: headersA,
      payload: {
        name: 'Cartão com Conta',
        accountId,
        closingDay: 10,
        dueDay: 17,
      },
    });
    expect(cardRes.statusCode).toBe(201);
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    // 1. Transação simples no crédito sem informar accountId -> herda accountId do cartão
    const simpleCreditRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: headersA,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 2500,
        description: 'Café no Crédito',
        occurredOn: '2026-05-04',
        paymentMethod: 'CREDIT',
        categoryId,
        creditCardId: cardId,
      },
    });
    expect(simpleCreditRes.statusCode).toBe(201);
    expect(
      simpleCreditRes.json<{ data: { accountId: string | null } }>().data
        .accountId,
    ).toBe(accountId);

    // 2. Parcelamento 3x -> herda accountId do cartão em todas as parcelas
    const instRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions/installments',
      headers: headersA,
      payload: {
        description: 'Teclado Sem Fio',
        totalAmountCents: 30000,
        totalInstallments: 3,
        purchaseOn: '2026-05-05',
        categoryId,
        creditCardId: cardId,
      },
    });
    expect(instRes.statusCode).toBe(201);
    const groupId = instRes.json<{
      data: { installmentGroup: { id: string } };
    }>().data.installmentGroup.id;

    // 3. GET /installment-groups/:id retorna grupo, parcelas ordenadas com accountId e hasPaidStatement: false
    const getRes = await app.inject({
      method: 'GET',
      url: `/api/v1/installment-groups/${groupId}`,
      headers: headersA,
    });
    expect(getRes.statusCode).toBe(200);
    const detail = getRes.json<{
      data: {
        installmentGroup: { id: string; description: string };
        transactions: Array<{
          installmentNumber: number;
          accountId: string | null;
        }>;
        hasPaidStatement: boolean;
      };
    }>().data;
    expect(detail.installmentGroup.id).toBe(groupId);
    expect(detail.hasPaidStatement).toBe(false);
    expect(detail.transactions.map((t) => t.installmentNumber)).toEqual([
      1, 2, 3,
    ]);
    expect(detail.transactions.every((t) => t.accountId === accountId)).toBe(
      true,
    );

    // 4. Anti-IDOR: User B não consegue consultar ou editar o grupo de User A
    const crossGet = await app.inject({
      method: 'GET',
      url: `/api/v1/installment-groups/${groupId}`,
      headers: headersB,
    });
    expect(crossGet.statusCode).toBe(404);

    const crossPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/installment-groups/${groupId}`,
      headers: headersB,
      payload: { description: 'Hackeado' },
    });
    expect(crossPatch.statusCode).toBe(404);
  });

  it('recalcula faturas, settlementOn e divisão em centavos ao editar purchaseOn e totalAmountCents em PATCH /installment-groups/:id', async () => {
    const user = await registerTestUser(app, createdUserIds, 'ig-patch');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const categoryId = await getSystemCategoryId('Compras');

    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: {
        name: 'Cartão Recálculo',
        closingDay: 10,
        dueDay: 17,
      },
    });
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    // Compra original em 2026-05-05 (ANTES do fechamento dia 10) -> vence 05/17, 06/17, 07/17
    const instRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions/installments',
      headers,
      payload: {
        description: 'Cadeira Gamer',
        totalAmountCents: 30000,
        totalInstallments: 3,
        purchaseOn: '2026-05-05',
        categoryId,
        creditCardId: cardId,
      },
    });
    expect(instRes.statusCode).toBe(201);
    const created = instRes.json<{
      data: {
        installmentGroup: { id: string };
        transactions: Array<{ settlementOn: string; statementId: string }>;
      };
    }>().data;
    expect(created.transactions.map((t) => t.settlementOn)).toEqual([
      '2026-05-17',
      '2026-06-17',
      '2026-07-17',
    ]);
    const oldStatementIds = created.transactions.map((t) => t.statementId);

    // Corrigir purchaseOn para 2026-05-15 (DEPOIS do fechamento dia 10) + novo valor 10000 centavos
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/installment-groups/${created.installmentGroup.id}`,
      headers,
      payload: {
        purchaseOn: '2026-05-15',
        totalAmountCents: 10000,
        description: 'Cadeira Gamer Corrigida',
      },
    });
    expect(patchRes.statusCode).toBe(200);
    const updated = patchRes.json<{
      data: {
        installmentGroup: {
          purchaseOn: string;
          totalAmountCents: number;
          description: string;
        };
        transactions: Array<{
          occurredOn: string;
          settlementOn: string;
          amountCents: number;
          statementId: string;
          description: string;
        }>;
        hasPaidStatement: boolean;
      };
    }>().data;

    expect(updated.hasPaidStatement).toBe(false);
    expect(updated.installmentGroup).toMatchObject({
      purchaseOn: '2026-05-15',
      totalAmountCents: 10000,
      description: 'Cadeira Gamer Corrigida',
    });
    expect(updated.transactions.map((t) => t.settlementOn)).toEqual([
      '2026-06-17',
      '2026-07-17',
      '2026-08-17',
    ]);
    expect(updated.transactions.map((t) => t.amountCents)).toEqual([
      3334, 3333, 3333,
    ]);
    expect(
      updated.transactions.every((t) => t.occurredOn === '2026-05-15'),
    ).toBe(true);
    expect(
      updated.transactions.every(
        (t) => t.description === 'Cadeira Gamer Corrigida',
      ),
    ).toBe(true);
    // 1ª parcela não está mais na fatura de Maio
    expect(updated.transactions[0]!.statementId).not.toBe(oldStatementIds[0]);
  });

  it('aplica trava contábil 409 em alterações estruturais quando há fatura paga, permitindo edição de descrição e categoria', async () => {
    const user = await registerTestUser(app, createdUserIds, 'ig-lock');
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const shoppingCatId = await getSystemCategoryId('Compras');
    const leisureCatId = await getSystemCategoryId('Lazer');

    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: {
        name: 'Cartão Trava',
        closingDay: 10,
        dueDay: 17,
      },
    });
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    const instRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions/installments',
      headers,
      payload: {
        description: 'Console',
        totalAmountCents: 60000,
        totalInstallments: 3,
        purchaseOn: '2026-05-05',
        categoryId: shoppingCatId,
        creditCardId: cardId,
      },
    });
    expect(instRes.statusCode).toBe(201);
    const created = instRes.json<{
      data: {
        installmentGroup: { id: string };
        transactions: Array<{ statementId: string }>;
      };
    }>().data;

    // Pagar a 1ª fatura
    const firstStatementId = created.transactions[0]!.statementId;
    const payRes = await app.inject({
      method: 'POST',
      url: `/api/v1/statements/${firstStatementId}/pay`,
      headers,
    });
    expect(payRes.statusCode).toBe(200);

    // GET /installment-groups/:id agora informa hasPaidStatement: true
    const getRes = await app.inject({
      method: 'GET',
      url: `/api/v1/installment-groups/${created.installmentGroup.id}`,
      headers,
    });
    expect(getRes.statusCode).toBe(200);
    expect(
      getRes.json<{ data: { hasPaidStatement: boolean } }>().data
        .hasPaidStatement,
    ).toBe(true);

    // Tentar alterar purchaseOn ou totalAmountCents -> 409 CONFLICT
    const lockDateRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/installment-groups/${created.installmentGroup.id}`,
      headers,
      payload: { purchaseOn: '2026-05-15' },
    });
    expect(lockDateRes.statusCode).toBe(409);
    expect(lockDateRes.json()).toMatchObject({
      error: {
        code: 'CONFLICT',
        message:
          'Não é possível alterar data, cartão ou valor de um parcelamento que já possui fatura paga. Você ainda pode editar descrição, categoria ou observações.',
      },
    });

    const lockAmountRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/installment-groups/${created.installmentGroup.id}`,
      headers,
      payload: { totalAmountCents: 90000 },
    });
    expect(lockAmountRes.statusCode).toBe(409);

    // Alterar description e categoryId continua permitido -> 200 OK em todas as parcelas!
    const safePatchRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/installment-groups/${created.installmentGroup.id}`,
      headers,
      payload: {
        description: 'Console Edição Especial',
        categoryId: leisureCatId,
        notes: 'Garantia estendida',
      },
    });
    expect(safePatchRes.statusCode).toBe(200);
    const safeUpdated = safePatchRes.json<{
      data: {
        installmentGroup: { description: string };
        transactions: Array<{
          description: string;
          categoryId: string;
          notes: string | null;
        }>;
        hasPaidStatement: boolean;
      };
    }>().data;

    expect(safeUpdated.hasPaidStatement).toBe(true);
    expect(safeUpdated.installmentGroup.description).toBe(
      'Console Edição Especial',
    );
    expect(
      safeUpdated.transactions.every(
        (t) =>
          t.description === 'Console Edição Especial' &&
          t.categoryId === leisureCatId &&
          t.notes === 'Garantia estendida',
      ),
    ).toBe(true);
  });

  it('gerencia ciclo de vida OPEN -> CLOSED -> PAID (fechamento manual /close idempotente, 409 em PAID e CLOSED automático por closingOn)', async () => {
    const user = await registerTestUser(app, createdUserIds, 'stmt-close');
    const otherUser = await registerTestUser(
      app,
      createdUserIds,
      'stmt-close-other',
    );
    const headers = { authorization: `Bearer ${user.accessToken}` };
    const otherHeaders = { authorization: `Bearer ${otherUser.accessToken}` };
    const categoryId = await getSystemCategoryId('Compras');

    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/credit-cards',
      headers,
      payload: {
        name: 'Cartão Ciclo Fatura',
        closingDay: 10,
        dueDay: 17,
      },
    });
    expect(cardRes.statusCode).toBe(201);
    const cardId = cardRes.json<{ data: { id: string } }>().data.id;

    const current = parseYearMonth(getCurrentUtcMonth());
    const futureRef = addUtcMonths(current.year, current.month, 3);
    const futureMonthStr = formatYearMonth(futureRef.year, futureRef.month);
    const pastRef = addUtcMonths(current.year, current.month, -2);
    const pastMonthStr = formatYearMonth(pastRef.year, pastRef.month);

    // 1. Compra futura (antes do dia 10) -> fatura futura inicia OPEN
    const futureTxRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 12000,
        description: 'Compra Fatura Futura',
        occurredOn: `${futureMonthStr}-05`,
        paymentMethod: 'CREDIT',
        categoryId,
        creditCardId: cardId,
      },
    });
    expect(futureTxRes.statusCode).toBe(201);
    const futureStatementId = futureTxRes.json<{
      data: { statementId: string };
    }>().data.statementId;

    const futureListRes = await app.inject({
      method: 'GET',
      url: `/api/v1/credit-cards/${cardId}/statements?year=${futureRef.year}`,
      headers,
    });
    expect(futureListRes.statusCode).toBe(200);
    const futureStmt = futureListRes
      .json<{ data: Array<{ id: string; status: string }> }>()
      .data.find((s) => s.id === futureStatementId);
    expect(futureStmt?.status).toBe('OPEN');

    // Anti-IDOR em POST /statements/:id/close
    const idorCloseRes = await app.inject({
      method: 'POST',
      url: `/api/v1/statements/${futureStatementId}/close`,
      headers: otherHeaders,
    });
    expect(idorCloseRes.statusCode).toBe(404);

    // 2. Fechamento manual -> CLOSED (1ª chamada + 2ª chamada idempotente)
    const closeRes1 = await app.inject({
      method: 'POST',
      url: `/api/v1/statements/${futureStatementId}/close`,
      headers,
    });
    expect(closeRes1.statusCode).toBe(200);
    expect(closeRes1.json<{ data: Record<string, unknown> }>().data).toMatchObject({
      id: futureStatementId,
      status: 'CLOSED',
      totalAmountCents: 12000,
      itemsCount: 1,
    });

    const closeRes2 = await app.inject({
      method: 'POST',
      url: `/api/v1/statements/${futureStatementId}/close`,
      headers,
    });
    expect(closeRes2.statusCode).toBe(200);
    expect(closeRes2.json<{ data: { status: string } }>().data.status).toBe(
      'CLOSED',
    );

    // 3. Pagamento a partir de CLOSED -> PAID
    const payRes = await app.inject({
      method: 'POST',
      url: `/api/v1/statements/${futureStatementId}/pay`,
      headers,
    });
    expect(payRes.statusCode).toBe(200);
    expect(payRes.json<{ data: { status: string; paidAt: string | null } }>().data).toMatchObject({
      status: 'PAID',
    });
    expect(payRes.json<{ data: { paidAt: string | null } }>().data.paidAt).toBeTruthy();

    // 4. Fechar fatura já PAID -> 409 CONFLICT
    const closePaidRes = await app.inject({
      method: 'POST',
      url: `/api/v1/statements/${futureStatementId}/close`,
      headers,
    });
    expect(closePaidRes.statusCode).toBe(409);
    expect(closePaidRes.json()).toMatchObject({
      error: {
        code: 'CONFLICT',
        message: 'Não é possível fechar uma fatura que já está paga.',
      },
    });

    // 5. Fatura passada (closingOn <= hoje): criada já CLOSED e, mesmo se persistida OPEN, resolve automaticamente para CLOSED em statements, dashboard e calendar
    const pastTxRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers,
      payload: {
        type: 'EXPENSE',
        status: 'CONFIRMED',
        amountCents: 8500,
        description: 'Compra Retroativa',
        occurredOn: `${pastMonthStr}-05`,
        paymentMethod: 'CREDIT',
        categoryId,
        creditCardId: cardId,
      },
    });
    expect(pastTxRes.statusCode).toBe(201);
    const pastStatementId = pastTxRes.json<{
      data: { statementId: string };
    }>().data.statementId;

    const createdPastDb = await prisma.creditCardStatement.findUnique({
      where: { id: pastStatementId },
      select: { status: true },
    });
    expect(createdPastDb?.status).toBe('CLOSED');

    // Simula fatura legada ainda persistida como OPEN no banco com closingOn <= hoje
    await prisma.creditCardStatement.update({
      where: { id: pastStatementId },
      data: { status: 'OPEN' },
    });

    const [pastStatementsRes, pastDashboardRes, pastCalendarRes] =
      await Promise.all([
        app.inject({
          method: 'GET',
          url: `/api/v1/credit-cards/${cardId}/statements?year=${pastRef.year}`,
          headers,
        }),
        app.inject({
          method: 'GET',
          url: `/api/v1/dashboard/summary?month=${pastMonthStr}`,
          headers,
        }),
        app.inject({
          method: 'GET',
          url: `/api/v1/calendar?month=${pastMonthStr}`,
          headers,
        }),
      ]);

    expect(pastStatementsRes.statusCode).toBe(200);
    const pastStmtItem = pastStatementsRes
      .json<{ data: Array<{ id: string; status: string }> }>()
      .data.find((s) => s.id === pastStatementId);
    expect(pastStmtItem?.status).toBe('CLOSED');

    expect(pastDashboardRes.statusCode).toBe(200);
    const dashStmt = pastDashboardRes
      .json<{
        statements: Array<{ statementId: string; status: string }>;
      }>()
      .statements.find((s) => s.statementId === pastStatementId);
    expect(dashStmt?.status).toBe('CLOSED');

    expect(pastCalendarRes.statusCode).toBe(200);
    const calEvents = pastCalendarRes
      .json<{
        days: Array<{
          events: Array<{
            kind: string;
            statementId?: string;
            status?: string;
          }>;
        }>;
      }>()
      .days.flatMap((d) => d.events)
      .filter((e) => e.statementId === pastStatementId);

    const dueEvent = calEvents.find((e) => e.kind === 'STATEMENT_DUE');
    const closingEvent = calEvents.find((e) => e.kind === 'STATEMENT_CLOSING');
    expect(dueEvent?.status).toBe('CLOSED');
    expect(closingEvent?.status).toBe('CLOSED');
  });
});
