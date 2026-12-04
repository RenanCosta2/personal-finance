import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { parseWithZod } from '../../lib/zod.js';
import {
  categoryIdParamsSchema,
  createCategoryBodySchema,
  listCategoriesQuerySchema,
  updateCategoryBodySchema,
} from './categories.schemas.js';
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from './categories.service.js';

export async function categoriesRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '',
    {
      schema: {
        tags: ['Categories'],
        summary: 'Listar categorias do sistema e do usuário',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(listCategoriesQuerySchema, request.query);
      const data = await listCategories(request.user.sub, query.type);
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '',
    {
      schema: {
        tags: ['Categories'],
        summary: 'Criar categoria customizada',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(createCategoryBodySchema, request.body);
      const data = await createCategory(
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
        tags: ['Categories'],
        summary: 'Atualizar categoria customizada',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(categoryIdParamsSchema, request.params);
      const body = parseWithZod(updateCategoryBodySchema, request.body);
      const data = await updateCategory(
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
        tags: ['Categories'],
        summary: 'Remover categoria customizada (soft delete)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(categoryIdParamsSchema, request.params);
      await deleteCategory(
        request.user.sub,
        params.id,
        extractAuditContext(request),
      );
      return reply.status(204).send();
    },
  );
}
