import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { parseWithZod } from '../../lib/zod.js';
import {
  createRecurrenceBodySchema,
  deleteRecurrenceQuerySchema,
  listRecurrencesQuerySchema,
  materializeRecurrencesBodySchema,
  recurrenceIdParamsSchema,
  updateRecurrenceBodySchema,
} from './recurrences.schemas.js';
import {
  createRecurrence,
  deleteRecurrence,
  listRecurrences,
  materializeUserRecurrences,
  updateRecurrence,
} from './recurrences.service.js';

export async function recurrencesRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '',
    {
      schema: {
        tags: ['Recurrences'],
        summary: 'Listar regras de recorrência do usuário',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(listRecurrencesQuerySchema, request.query);
      const data = await listRecurrences(
        request.user.sub,
        query.includeInactive,
      );
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '',
    {
      schema: {
        tags: ['Recurrences'],
        summary: 'Criar regra de recorrência',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(createRecurrenceBodySchema, request.body);
      const data = await createRecurrence(
        request.user.sub,
        body,
        extractAuditContext(request),
      );
      return reply.status(201).send({ data });
    },
  );

  app.post(
    '/materialize',
    {
      schema: {
        tags: ['Recurrences'],
        summary: 'Materializar ocorrências pendentes das regras de recorrência',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(
        materializeRecurrencesBodySchema,
        request.body ?? {},
      );
      const data = await materializeUserRecurrences(
        request.user.sub,
        body.until,
        { enforceMaxLimit: true, force: true },
      );
      return reply.status(200).send({ data });
    },
  );

  app.patch(
    '/:id',
    {
      schema: {
        tags: ['Recurrences'],
        summary:
          'Atualizar regra de recorrência e sincronizar movimentações pendentes',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(recurrenceIdParamsSchema, request.params);
      const body = parseWithZod(updateRecurrenceBodySchema, request.body);
      const result = await updateRecurrence(
        request.user.sub,
        params.id,
        body,
        extractAuditContext(request),
      );
      return reply.status(200).send(result);
    },
  );

  app.delete(
    '/:id',
    {
      schema: {
        tags: ['Recurrences'],
        summary:
          'Remover regra de recorrência (soft delete) sincronizando movimentações conforme parâmetro deleteTransactions',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(recurrenceIdParamsSchema, request.params);
      const query = parseWithZod(deleteRecurrenceQuerySchema, request.query);
      const data = await deleteRecurrence(
        request.user.sub,
        params.id,
        query.deleteTransactions,
        extractAuditContext(request),
      );
      return reply.status(200).send({ data });
    },
  );
}
