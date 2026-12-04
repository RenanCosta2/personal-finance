import type { FastifyInstance } from 'fastify';
import { parseWithZod } from '../../lib/zod.js';
import { calendarQuerySchema } from './calendar.schemas.js';
import { getMonthlyCalendar } from './calendar.service.js';

export async function calendarRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '',
    {
      schema: {
        tags: ['Calendar'],
        summary: 'Obter calendário financeiro unificado do mês',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(calendarQuerySchema, request.query);
      const result = await getMonthlyCalendar(request.user.sub, query.month);
      return reply.status(200).send(result);
    },
  );
}
