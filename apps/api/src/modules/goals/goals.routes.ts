import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { parseWithZod } from '../../lib/zod.js';
import {
  contributeGoalBodySchema,
  createGoalBodySchema,
  goalIdParamsSchema,
  goalsOverviewQuerySchema,
  listGoalsQuerySchema,
  updateGoalBodySchema,
} from './goals.schemas.js';
import {
  contributeToGoal,
  createGoal,
  deleteGoal,
  getGoalsOverview,
  listGoals,
  updateGoal,
} from './goals.service.js';

export async function goalsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '',
    {
      schema: {
        tags: ['Goals'],
        summary: 'Listar metas financeiras do usuário',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(listGoalsQuerySchema, request.query);
      const data = await listGoals(request.user.sub, query);
      return reply.status(200).send({ data });
    },
  );

  app.get(
    '/overview',
    {
      schema: {
        tags: ['Goals'],
        summary: 'Obter panorama consolidado de metas mensais e longo prazo',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(goalsOverviewQuerySchema, request.query);
      const overview = await getGoalsOverview(request.user.sub, query.month);
      return reply.status(200).send(overview);
    },
  );

  app.post(
    '',
    {
      schema: {
        tags: ['Goals'],
        summary: 'Criar meta financeira (mensal ou de longo prazo)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(createGoalBodySchema, request.body);
      const data = await createGoal(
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
        tags: ['Goals'],
        summary: 'Atualizar meta financeira',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(goalIdParamsSchema, request.params);
      const body = parseWithZod(updateGoalBodySchema, request.body);
      const data = await updateGoal(
        request.user.sub,
        params.id,
        body,
        extractAuditContext(request),
      );
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '/:id/contribute',
    {
      schema: {
        tags: ['Goals'],
        summary: 'Registrar aporte ou retirada em meta de longo prazo',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(goalIdParamsSchema, request.params);
      const body = parseWithZod(contributeGoalBodySchema, request.body);
      const data = await contributeToGoal(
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
        tags: ['Goals'],
        summary: 'Remover meta financeira (soft delete)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(goalIdParamsSchema, request.params);
      await deleteGoal(
        request.user.sub,
        params.id,
        extractAuditContext(request),
      );
      return reply.status(204).send();
    },
  );
}
