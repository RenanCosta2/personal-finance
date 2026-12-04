import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { parseWithZod } from '../../lib/zod.js';
import {
  createWishlistBodySchema,
  listWishlistQuerySchema,
  purchaseWishlistBodySchema,
  updateWishlistBodySchema,
  wishlistIdParamsSchema,
} from './wishlist.schemas.js';
import {
  createWishlistItem,
  deleteWishlistItem,
  listWishlistItems,
  purchaseWishlistItem,
  updateWishlistItem,
} from './wishlist.service.js';

export async function wishlistRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', app.authenticate);

  app.get(
    '',
    {
      schema: {
        tags: ['Wishlist'],
        summary: 'Listar desejos com cálculo de viabilidade e semáforo mensal',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const query = parseWithZod(listWishlistQuerySchema, request.query);
      const result = await listWishlistItems(request.user.sub, query);
      return reply.status(200).send(result);
    },
  );

  app.post(
    '',
    {
      schema: {
        tags: ['Wishlist'],
        summary: 'Adicionar item à lista de desejos',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(createWishlistBodySchema, request.body);
      const data = await createWishlistItem(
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
        tags: ['Wishlist'],
        summary: 'Atualizar item da lista de desejos',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(wishlistIdParamsSchema, request.params);
      const body = parseWithZod(updateWishlistBodySchema, request.body);
      const data = await updateWishlistItem(
        request.user.sub,
        params.id,
        body,
        extractAuditContext(request),
      );
      return reply.status(200).send({ data });
    },
  );

  app.post(
    '/:id/purchase',
    {
      schema: {
        tags: ['Wishlist'],
        summary: 'Marcar desejo como comprado (com vínculo opcional à transação)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(wishlistIdParamsSchema, request.params);
      const body = parseWithZod(
        purchaseWishlistBodySchema,
        request.body ?? {},
      );
      const data = await purchaseWishlistItem(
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
        tags: ['Wishlist'],
        summary: 'Remover item da lista de desejos (soft delete)',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = parseWithZod(wishlistIdParamsSchema, request.params);
      await deleteWishlistItem(
        request.user.sub,
        params.id,
        extractAuditContext(request),
      );
      return reply.status(204).send();
    },
  );
}
