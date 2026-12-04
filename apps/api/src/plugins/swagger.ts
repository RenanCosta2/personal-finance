import type { FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { env } from '../config/env.js';

export async function registerSwaggerPlugin(
  app: FastifyInstance,
): Promise<void> {
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Finanças Pessoais API',
        description:
          'API REST financeira multi-usuário com isolamento estrito, centavos em BigInt e datas UTC-safe.',
        version: '1.0.0',
      },
      servers: [
        {
          url: `http://localhost:${env.PORT}`,
          description: 'Servidor Local',
        },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
      tags: [
        { name: 'Health', description: 'Saúde do serviço' },
        { name: 'Auth', description: 'Autenticação e sessões' },
        { name: 'Accounts', description: 'Contas bancárias e carteiras' },
        { name: 'Credit Cards', description: 'Cartões de crédito' },
        { name: 'Statements', description: 'Faturas de cartão de crédito' },
        { name: 'Categories', description: 'Categorias do sistema e customizadas' },
        {
          name: 'Transactions',
          description: 'Movimentações financeiras e parcelamentos',
        },
        { name: 'Recurrences', description: 'Regras de recorrência' },
        { name: 'Dashboard', description: 'Resumo mensal e fluxo de caixa' },
        {
          name: 'Goals',
          description: 'Metas financeiras mensais e de longo prazo',
        },
        {
          name: 'Wishlist',
          description: 'Lista de desejos com semáforo de viabilidade',
        },
        {
          name: 'Calendar',
          description: 'Calendário financeiro unificado',
        },
      ],
    },
  });

  if (env.NODE_ENV !== 'production') {
    await app.register(swaggerUi, {
      routePrefix: '/docs',
      uiConfig: {
        docExpansion: 'list',
        deepLinking: false,
      },
    });
  }
}
