import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { parseWithZod } from '../../lib/zod.js';
import { authRateLimitConfig } from '../../plugins/rate-limit.js';
import { loginBodySchema, registerBodySchema } from './auth.schemas.js';
import {
  getAuthenticatedUser,
  getRefreshCookieOptions,
  loginUser,
  logoutSession,
  REFRESH_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_PATH,
  refreshSession,
  registerUser,
} from './auth.service.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/register',
    {
      config: { rateLimit: authRateLimitConfig },
      schema: {
        tags: ['Auth'],
        summary: 'Cadastrar novo usuário',
      },
    },
    async (request, reply) => {
      const body = parseWithZod(registerBodySchema, request.body);
      const context = extractAuditContext(request);
      const result = await registerUser(body, context);

      const accessToken = app.jwt.sign({
        sub: result.user.id,
        role: result.user.role,
      });

      reply.setCookie(
        REFRESH_TOKEN_COOKIE_NAME,
        result.rawRefreshToken,
        getRefreshCookieOptions(),
      );

      return reply.status(201).send({
        user: result.user,
        accessToken,
      });
    },
  );

  app.post(
    '/login',
    {
      config: { rateLimit: authRateLimitConfig },
      schema: {
        tags: ['Auth'],
        summary: 'Autenticar usuário com e-mail e senha',
      },
    },
    async (request, reply) => {
      const body = parseWithZod(loginBodySchema, request.body);
      const context = extractAuditContext(request);
      const result = await loginUser(body, context);

      const accessToken = app.jwt.sign({
        sub: result.user.id,
        role: result.user.role,
      });

      reply.setCookie(
        REFRESH_TOKEN_COOKIE_NAME,
        result.rawRefreshToken,
        getRefreshCookieOptions(),
      );

      return reply.status(200).send({
        user: result.user,
        accessToken,
      });
    },
  );

  app.post(
    '/refresh',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Rotacionar refresh token e emitir novo access token',
      },
    },
    async (request, reply) => {
      const rawCookie = request.cookies[REFRESH_TOKEN_COOKIE_NAME];
      const context = extractAuditContext(request);

      try {
        const result = await refreshSession(rawCookie, context);

        const accessToken = app.jwt.sign({
          sub: result.user.id,
          role: result.user.role,
        });

        reply.setCookie(
          REFRESH_TOKEN_COOKIE_NAME,
          result.rawRefreshToken,
          getRefreshCookieOptions(),
        );

        return reply.status(200).send({
          user: result.user,
          accessToken,
        });
      } catch (error) {
        reply.clearCookie(REFRESH_TOKEN_COOKIE_NAME, {
          path: REFRESH_TOKEN_COOKIE_PATH,
        });
        throw error;
      }
    },
  );

  app.post(
    '/logout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Encerrar sessão e revogar refresh token',
      },
    },
    async (request, reply) => {
      const rawCookie = request.cookies[REFRESH_TOKEN_COOKIE_NAME];
      const context = extractAuditContext(request);

      await logoutSession(rawCookie, context);

      reply.clearCookie(REFRESH_TOKEN_COOKIE_NAME, {
        path: REFRESH_TOKEN_COOKIE_PATH,
      });

      return reply.status(204).send();
    },
  );

  app.get(
    '/me',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Auth'],
        summary: 'Obter dados do usuário autenticado',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const user = await getAuthenticatedUser(request.user.sub);
      return reply.status(200).send({ user });
    },
  );
}
