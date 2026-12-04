import type { FastifyInstance } from 'fastify';
import { parseWithZod } from '../../lib/zod.js';
import {
  dashboardCashflowQuerySchema,
  dashboardSummaryQuerySchema,
} from './dashboard.schemas.js';
import {
  getDashboardCashflow,
  getDashboardSummary,
} from './dashboard.service.js';

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '/summary',
    {
      schema: {
        tags: ['Dashboard'],
        summary: 'Obter resumo mensal (Regime de Caixa ou Competência)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(dashboardSummaryQuerySchema, request.query);
      const result = await getDashboardSummary(request.user.sub, query);
      return reply.status(200).send(result);
    },
  );

  app.get(
    '/cashflow',
    {
      schema: {
        tags: ['Dashboard'],
        summary: 'Obter série histórica mensal de fluxo de caixa',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(dashboardCashflowQuerySchema, request.query);
      const result = await getDashboardCashflow(request.user.sub, query);
      return reply.status(200).send(result);
    },
  );
}
