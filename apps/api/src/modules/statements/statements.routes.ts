import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { parseWithZod } from '../../lib/zod.js';
import { statementIdParamsSchema } from './statements.schemas.js';
import {
  closeStatement,
  getStatementDetail,
  payStatement,
} from './statements.service.js';

export async function statementsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '/:statementId',
    {
      schema: {
        tags: ['Statements'],
        summary: 'Obter detalhes e lançamentos de uma fatura',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(statementIdParamsSchema, request.params);
      const data = await getStatementDetail(
        request.user.sub,
        params.statementId,
      );
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '/:statementId/close',
    {
      schema: {
        tags: ['Statements'],
        summary: 'Fechar fatura manualmente (transição OPEN -> CLOSED)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(statementIdParamsSchema, request.params);
      const data = await closeStatement(
        request.user.sub,
        params.statementId,
        extractAuditContext(request),
      );
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '/:statementId/pay',
    {
      schema: {
        tags: ['Statements'],
        summary: 'Marcar fatura como paga e confirmar lançamentos pendentes',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(statementIdParamsSchema, request.params);
      const data = await payStatement(
        request.user.sub,
        params.statementId,
        extractAuditContext(request),
      );
      return reply.status(200).send({ data });
    },
  );
}
