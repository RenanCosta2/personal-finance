import type { FastifyError, FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError, buildErrorEnvelope } from '../lib/errors.js';

export function registerErrorHandler(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) => {
    return reply
      .status(404)
      .send(
        buildErrorEnvelope(
          'NOT_FOUND',
          `Rota ${request.method} ${request.url} não encontrada.`,
          [],
        ),
      );
  });

  app.setErrorHandler((error: FastifyError | Error, request, reply) => {
    if (error instanceof AppError) {
      return reply
        .status(error.statusCode)
        .send(buildErrorEnvelope(error.code, error.message, error.details));
    }

    if (error instanceof ZodError) {
      const details = error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
        code: issue.code,
      }));

      return reply
        .status(400)
        .send(
          buildErrorEnvelope(
            'VALIDATION_ERROR',
            'Erro de validação nos dados enviados.',
            details,
          ),
        );
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        return reply
          .status(409)
          .send(
            buildErrorEnvelope(
              'CONFLICT',
              'Conflito de unicidade: já existe um registro com os mesmos dados.',
              [],
            ),
          );
      }

      if (error.code === 'P2003') {
        return reply
          .status(400)
          .send(
            buildErrorEnvelope(
              'VALIDATION_ERROR',
              'Referência inválida para recurso relacionado.',
              [],
            ),
          );
      }

      if (error.code === 'P2025') {
        return reply
          .status(404)
          .send(
            buildErrorEnvelope('NOT_FOUND', 'Recurso não encontrado.', []),
          );
      }

      if (error.code === 'P2024' || error.code === 'P2028') {
        request.log.error(
          {
            err: error,
            prismaCode: error.code,
            prismaMeta: error.meta,
          },
          'Timeout de pool ou transação no banco de dados',
        );

        return reply
          .status(503)
          .send(
            buildErrorEnvelope(
              'SERVICE_UNAVAILABLE',
              'O servidor demorou para responder ao banco de dados. Tente novamente em instantes.',
              [],
            ),
          );
      }
    }

    const fastifyError = error as FastifyError;

    if (fastifyError.statusCode === 429) {
      return reply
        .status(429)
        .send(
          buildErrorEnvelope(
            'RATE_LIMITED',
            'Limite de requisições excedido. Tente novamente em instantes.',
            [],
          ),
        );
    }

    if (
      typeof fastifyError.code === 'string' &&
      fastifyError.code.startsWith('FST_JWT_')
    ) {
      return reply
        .status(401)
        .send(
          buildErrorEnvelope(
            'UNAUTHORIZED',
            'Token de acesso inválido ou expirado.',
            [],
          ),
        );
    }

    if (fastifyError.validation) {
      return reply
        .status(400)
        .send(
          buildErrorEnvelope(
            'VALIDATION_ERROR',
            'Erro de validação nos parâmetros da requisição.',
            fastifyError.validation,
          ),
        );
    }

    if (fastifyError.statusCode === 400) {
      return reply
        .status(400)
        .send(
          buildErrorEnvelope(
            'VALIDATION_ERROR',
            fastifyError.message || 'Requisição malformada.',
            [],
          ),
        );
    }

    const prismaCode =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : undefined;
    const prismaMeta =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.meta
        : undefined;

    request.log.error(
      {
        err: error,
        ...(prismaCode ? { prismaCode, prismaMeta } : {}),
      },
      'Erro interno não tratado',
    );

    return reply
      .status(500)
      .send(
        buildErrorEnvelope(
          'INTERNAL_ERROR',
          'Ocorreu um erro interno inesperado.',
          [],
        ),
      );
  });
}
