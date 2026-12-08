import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { withIdempotency } from '../../lib/idempotency.js';
import { parseWithZod } from '../../lib/zod.js';
import {
  confirmTransactionBodySchema,
  createInstallmentsBodySchema,
  createTransactionBodySchema,
  installmentGroupIdParamsSchema,
  listTransactionsQuerySchema,
  transactionIdParamsSchema,
  updateInstallmentGroupBodySchema,
  updateTransactionBodySchema,
} from './transactions.schemas.js';
import {
  cancelTransaction,
  confirmTransaction,
  createInstallmentPurchase,
  createTransaction,
  deleteInstallmentGroup,
  deleteTransaction,
  getInstallmentGroupById,
  getTransactionById,
  listTransactions,
  updateInstallmentGroup,
  updateTransaction,
} from './transactions.service.js';

function readIdempotencyHeader(header: string | string[] | undefined): string | undefined {
  if (Array.isArray(header)) {
    return header[0];
  }
  return header;
}

export async function transactionsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Listar transações paginadas com filtros e regime de caixa/competência',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(listTransactionsQuerySchema, request.query);
      const result = await listTransactions(request.user.sub, query);
      return reply.status(200).send(result);
    },
  );

  app.get(
    '/:id',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Obter detalhes de uma transação',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(transactionIdParamsSchema, request.params);
      const data = await getTransactionById(request.user.sub, params.id);
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Criar transação simples (suporta Idempotency-Key)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(createTransactionBodySchema, request.body);
      const idempotencyKey = readIdempotencyHeader(
        request.headers['idempotency-key'],
      );
      const context = extractAuditContext(request);

      const result = await withIdempotency({
        userId: request.user.sub,
        key: idempotencyKey,
        method: request.method,
        path: '/api/v1/transactions',
        body,
        handler: async () => {
          const data = await createTransaction(request.user.sub, body, context);
          return {
            statusCode: 201,
            body: { data },
          };
        },
      });

      return reply.status(result.statusCode).send(result.body);
    },
  );

  app.post(
    '/installments',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Criar compra parcelada no cartão de crédito (suporta Idempotency-Key)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(createInstallmentsBodySchema, request.body);
      const idempotencyKey = readIdempotencyHeader(
        request.headers['idempotency-key'],
      );
      const context = extractAuditContext(request);

      const result = await withIdempotency({
        userId: request.user.sub,
        key: idempotencyKey,
        method: request.method,
        path: '/api/v1/transactions/installments',
        body,
        handler: async () => {
          const data = await createInstallmentPurchase(
            request.user.sub,
            body,
            context,
          );
          return {
            statusCode: 201,
            body: { data },
          };
        },
      });

      return reply.status(result.statusCode).send(result.body);
    },
  );

  app.patch(
    '/:id',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Atualizar transação',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(transactionIdParamsSchema, request.params);
      const body = parseWithZod(updateTransactionBodySchema, request.body);
      const data = await updateTransaction(
        request.user.sub,
        params.id,
        body,
        extractAuditContext(request),
      );
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '/:id/confirm',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Confirmar transação pendente (exige valor final positivo)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(transactionIdParamsSchema, request.params);
      const body = parseWithZod(
        confirmTransactionBodySchema,
        request.body ?? {},
      );
      const data = await confirmTransaction(
        request.user.sub,
        params.id,
        body,
        extractAuditContext(request),
      );
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '/:id/cancel',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Cancelar transação',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(transactionIdParamsSchema, request.params);
      const data = await cancelTransaction(
        request.user.sub,
        params.id,
        extractAuditContext(request),
      );
      return reply.status(200).send({ data });
    },
  );

  app.delete(
    '/:id',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Remover transação (soft delete)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(transactionIdParamsSchema, request.params);
      await deleteTransaction(
        request.user.sub,
        params.id,
        extractAuditContext(request),
      );
      return reply.status(204).send();
    },
  );
}

export async function installmentGroupsRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '/:id',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Obter detalhes de um grupo de parcelamento e suas parcelas',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(installmentGroupIdParamsSchema, request.params);
      const data = await getInstallmentGroupById(request.user.sub, params.id);
      return reply.status(200).send({ data });
    },
  );

  app.patch(
    '/:id',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Atualizar grupo de parcelamento com recálculo atômico de faturas',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(installmentGroupIdParamsSchema, request.params);
      const body = parseWithZod(updateInstallmentGroupBodySchema, request.body);
      const data = await updateInstallmentGroup(
        request.user.sub,
        params.id,
        body,
        extractAuditContext(request),
      );
      return reply.status(200).send({ data });
    },
  );

  app.delete(
    '/:id',
    {
      schema: {
        tags: ['Transactions'],
        summary: 'Remover todas as parcelas de um grupo de parcelamento (soft delete)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(installmentGroupIdParamsSchema, request.params);
      await deleteInstallmentGroup(
        request.user.sub,
        params.id,
        extractAuditContext(request),
      );
      return reply.status(204).send();
    },
  );
}
