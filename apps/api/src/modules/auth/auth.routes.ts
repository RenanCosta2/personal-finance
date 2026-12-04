import type { FastifyInstance } from 'fastify';
import { extractAuditContext } from '../../lib/audit.js';
import { parseWithZod } from '../../lib/zod.js';
import { authRateLimitConfig } from '../../plugins/rate-limit.js';
import {
  changePasswordBodySchema,
  forgotPasswordBodySchema,
  loginBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
  updateInitialBalanceBodySchema,
  updateMeBodySchema,
} from './auth.schemas.js';
import {
  changeUserPassword,
  getAuthenticatedUser,
  getRefreshClearCookieOptions,
  getRefreshCookieOptions,
  loginUser,
  logoutSession,
  REFRESH_TOKEN_COOKIE_NAME,
  refreshSession,
  registerUser,
  requestPasswordReset,
  resetUserPassword,
  updateAuthenticatedUser,
  updateInitialBalance,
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
        reply.clearCookie(
          REFRESH_TOKEN_COOKIE_NAME,
          getRefreshClearCookieOptions(),
        );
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

      reply.clearCookie(
        REFRESH_TOKEN_COOKIE_NAME,
        getRefreshClearCookieOptions(),
      );

      return reply.status(204).send();
    },
  );

  app.post(
    '/forgot-password',
    {
      config: { rateLimit: authRateLimitConfig },
      schema: {
        tags: ['Auth'],
        summary: 'Solicitar link de redefinição de senha por e-mail',
      },
    },
    async (request, reply) => {
      const body = parseWithZod(forgotPasswordBodySchema, request.body);
      const context = extractAuditContext(request);

      await requestPasswordReset(body, context, (err, msg) => {
        request.log.error({ err }, msg);
      });

      return reply.status(200).send({
        message:
          'Se o e-mail estiver cadastrado, enviaremos um link para redefinição de senha.',
      });
    },
  );

  app.post(
    '/reset-password',
    {
      config: { rateLimit: authRateLimitConfig },
      schema: {
        tags: ['Auth'],
        summary: 'Redefinir senha usando token único recebido por e-mail',
      },
    },
    async (request, reply) => {
      const body = parseWithZod(resetPasswordBodySchema, request.body);
      const context = extractAuditContext(request);

      await resetUserPassword(body, context);

      reply.clearCookie(
        REFRESH_TOKEN_COOKIE_NAME,
        getRefreshClearCookieOptions(),
      );

      return reply.status(200).send({
        message: 'Senha redefinida com sucesso. Faça login com sua nova senha.',
      });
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

  app.patch(
    '/me',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Auth'],
        summary: 'Atualizar nome e/ou e-mail do usuário autenticado',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(updateMeBodySchema, request.body);
      const user = await updateAuthenticatedUser(
        request.user.sub,
        body,
        extractAuditContext(request),
      );
      return reply.status(200).send({ user });
    },
  );

  app.put(
    '/me/initial-balance',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Auth'],
        summary: 'Definir ou remover saldo inicial de patrimônio do usuário',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(updateInitialBalanceBodySchema, request.body);
      const user = await updateInitialBalance(
        request.user.sub,
        body,
        extractAuditContext(request),
      );
      return reply.status(200).send({ user });
    },
  );

  app.post(
    '/change-password',
    {
      preHandler: [app.authenticate],
      config: { rateLimit: authRateLimitConfig },
      schema: {
        tags: ['Auth'],
        summary: 'Alterar senha do usuário autenticado e revogar sessões antigas',
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = parseWithZod(changePasswordBodySchema, request.body);
      const context = extractAuditContext(request);
      const result = await changeUserPassword(request.user.sub, body, context);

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
}
