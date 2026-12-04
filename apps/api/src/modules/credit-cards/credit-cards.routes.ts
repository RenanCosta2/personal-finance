import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { parseWithZod } from '../../lib/zod.js';
import { listStatementsByCard } from '../statements/statements.service.js';
import {
  createCreditCardBodySchema,
  creditCardIdParamsSchema,
  listCardStatementsQuerySchema,
  listCreditCardsQuerySchema,
  updateCreditCardBodySchema,
} from './credit-cards.schemas.js';
import {
  createCreditCard,
  deleteCreditCard,
  listCreditCards,
  updateCreditCard,
} from './credit-cards.service.js';

export async function creditCardsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '',
    {
      schema: {
        tags: ['Credit Cards'],
        summary: 'Listar cartões de crédito do usuário',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(listCreditCardsQuerySchema, request.query);
      const data = await listCreditCards(
        request.user.sub,
        query.includeArchived,
      );
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '',
    {
      schema: {
        tags: ['Credit Cards'],
        summary: 'Criar novo cartão de crédito',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(createCreditCardBodySchema, request.body);
      const data = await createCreditCard(
        request.user.sub,
        body,
        extractAuditContext(request),
      );
      return reply.status(201).send({ data });
    },
  );

  app.patch(
    '/:id',
    {
      schema: {
        tags: ['Credit Cards'],
        summary: 'Atualizar cartão de crédito',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(creditCardIdParamsSchema, request.params);
      const body = parseWithZod(updateCreditCardBodySchema, request.body);
      const data = await updateCreditCard(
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
        tags: ['Credit Cards'],
        summary: 'Remover cartão de crédito (soft delete)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(creditCardIdParamsSchema, request.params);
      await deleteCreditCard(
        request.user.sub,
        params.id,
        extractAuditContext(request),
      );
      return reply.status(204).send();
    },
  );

  app.get(
    '/:id/statements',
    {
      schema: {
        tags: ['Statements'],
        summary: 'Listar faturas de um cartão de crédito',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(creditCardIdParamsSchema, request.params);
      const query = parseWithZod(listCardStatementsQuerySchema, request.query);
      const data = await listStatementsByCard(
        request.user.sub,
        params.id,
        query.year,
      );
      return reply.status(200).send({ data });
    },
  );
}
