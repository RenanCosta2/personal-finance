import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import compress from '@fastify/compress';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { registerAuthPlugin } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { registerRateLimitPlugin } from './plugins/rate-limit.js';
import { registerSwaggerPlugin } from './plugins/swagger.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { accountsRoutes } from './modules/accounts/accounts.routes.js';
import { creditCardsRoutes } from './modules/credit-cards/credit-cards.routes.js';
import { statementsRoutes } from './modules/statements/statements.routes.js';
import { categoriesRoutes } from './modules/categories/categories.routes.js';
import {
  installmentGroupsRoutes,
  transactionsRoutes,
} from './modules/transactions/transactions.routes.js';
import { recurrencesRoutes } from './modules/recurrences/recurrences.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { goalsRoutes } from './modules/goals/goals.routes.js';
import { wishlistRoutes } from './modules/wishlist/wishlist.routes.js';
import { calendarRoutes } from './modules/calendar/calendar.routes.js';

function parseCorsOrigins(rawOrigin: string): string | string[] {
  const origins = rawOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.length === 1 && origins[0]) {
    return origins[0];
  }

  return origins;
}

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({
    trustProxy: env.TRUST_PROXY,
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                '*.password',
                '*.passwordHash',
                '*.newPassword',
                '*.currentPassword',
                '*.token',
                '*.accessToken',
                '*.refreshToken',
              ],
              censor: '[REDACTED]',
            },
          },
  });

  await app.register(helmet, {
    contentSecurityPolicy: env.NODE_ENV === 'production',
  });

  await app.register(cors, {
    origin: parseCorsOrigins(env.CORS_ORIGIN),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  });

  await app.register(compress, {
    threshold: 1024,
    encodings: ['br', 'gzip'],
  });

  await registerRateLimitPlugin(app);
  await registerAuthPlugin(app);
  await registerSwaggerPlugin(app);
  registerErrorHandler(app);

  app.get(
    '/health',
    {
      schema: {
        tags: ['Health'],
        summary: 'Verificar saúde da API e conectividade com PostgreSQL',
      },
    },
    async (_request, reply) => {
      try {
        await prisma.$queryRaw`SELECT 1`;

        return reply.status(200).send({
          status: 'ok',
          database: 'up',
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        app.log.error(
          { err: error },
          'Healthcheck falhou ao consultar PostgreSQL',
        );

        return reply.status(503).send({
          status: 'error',
          database: 'down',
          timestamp: new Date().toISOString(),
        });
      }
    },
  );

  await app.register(
    async (api) => {
      await api.register(authRoutes, { prefix: '/auth' });
      await api.register(accountsRoutes, { prefix: '/accounts' });
      await api.register(creditCardsRoutes, { prefix: '/credit-cards' });
      await api.register(statementsRoutes, { prefix: '/statements' });
      await api.register(categoriesRoutes, { prefix: '/categories' });
      await api.register(transactionsRoutes, { prefix: '/transactions' });
      await api.register(installmentGroupsRoutes, {
        prefix: '/installment-groups',
      });
      await api.register(recurrencesRoutes, { prefix: '/recurrences' });
      await api.register(dashboardRoutes, { prefix: '/dashboard' });
      await api.register(goalsRoutes, { prefix: '/goals' });
      await api.register(wishlistRoutes, { prefix: '/wishlist' });
      await api.register(calendarRoutes, { prefix: '/calendar' });
    },
    { prefix: '/api/v1' },
  );

  app.addHook('onClose', async () => {
    await prisma.$disconnect();
  });

  return app;
}

async function start(): Promise<void> {
  const app = await buildServer();

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    app.log.info({ signal }, 'Encerrando servidor Fastify');
    try {
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'Erro durante encerramento do servidor');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  try {
    await app.listen({
      host: env.HOST,
      port: env.PORT,
    });
  } catch (error) {
    app.log.error({ err: error }, 'Erro ao iniciar servidor Fastify');
    process.exit(1);
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  void start();
}
