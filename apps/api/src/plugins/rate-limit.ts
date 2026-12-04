import type { FastifyInstance } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { env } from '../config/env.js';
import { buildErrorEnvelope } from '../lib/errors.js';

export const authRateLimitConfig = {
  max: env.NODE_ENV === 'test' ? 1000 : 10,
  timeWindow: '1 minute',
};

export async function registerRateLimitPlugin(
  app: FastifyInstance,
): Promise<void> {
  await app.register(rateLimit, {
    global: true,
    max: env.NODE_ENV === 'test' ? 10000 : 120,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      statusCode: 429,
      ...buildErrorEnvelope(
        'RATE_LIMITED',
        'Limite de requisições excedido. Tente novamente em instantes.',
        [],
      ),
    }),
  });
}
