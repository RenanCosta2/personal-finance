import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { parseWithZod } from '../../lib/zod.js';
import {
  accountIdParamsSchema,
  createAccountBodySchema,
  listAccountsQuerySchema,
  updateAccountBodySchema,
} from './accounts.schemas.js';
import {
  createAccount,
  deleteAccount,
  listAccounts,
  updateAccount,
} from './accounts.service.js';

export async function accountsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '',
    {
      schema: {
        tags: ['Accounts'],
        summary: 'Listar contas bancárias do usuário',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(listAccountsQuerySchema, request.query);
      const data = await listAccounts(request.user.sub, query.includeArchived);
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '',
    {
      schema: {
        tags: ['Accounts'],
        summary: 'Criar nova conta bancária',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(createAccountBodySchema, request.body);
      const data = await createAccount(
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
        tags: ['Accounts'],
        summary: 'Atualizar conta bancária',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(accountIdParamsSchema, request.params);
      const body = parseWithZod(updateAccountBodySchema, request.body);
      const data = await updateAccount(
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
        tags: ['Accounts'],
        summary: 'Remover conta bancária (soft delete)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(accountIdParamsSchema, request.params);
      await deleteAccount(
        request.user.sub,
        params.id,
        extractAuditContext(request),
      );
      return reply.status(204).send();
    },
  );
}
