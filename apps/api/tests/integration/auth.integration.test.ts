import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/server.js';
import { prisma } from '../../src/lib/prisma.js';
import {
  cleanupTestUsers,
  extractRefreshCookie,
  registerTestUser,
} from './helpers.js';

describe('Auth & Health Integration', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    app = await buildServer();
  });

  afterAll(async () => {
    await cleanupTestUsers(createdUserIds);
    await app.close();
  });

  it('expõe GET /health e GET /docs/json com OpenAPI 3.1', async () => {
    const healthRes = await app.inject({ method: 'GET', url: '/health' });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.json()).toMatchObject({ status: 'ok', database: 'up' });

    const docsRes = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(docsRes.statusCode).toBe(200);
    const spec = docsRes.json<{ openapi: string; paths: Record<string, unknown> }>();
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.paths['/api/v1/auth/login']).toBeDefined();
    expect(spec.paths['/api/v1/transactions']).toBeDefined();
    expect(spec.paths['/api/v1/dashboard/summary']).toBeDefined();
  });

  it('executa ciclo completo: register -> me -> refresh (rotação) -> detecção de reuso -> login -> logout', async () => {
    const user = await registerTestUser(app, createdUserIds, 'auth');

    // 1. GET /me retorna usuário sem passwordHash
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: {
        authorization: `Bearer ${user.accessToken}`,
      },
    });
    expect(meRes.statusCode).toBe(200);
    const meBody = meRes.json<{ user: Record<string, unknown> }>();
    expect(meBody.user.id).toBe(user.userId);
    expect(meBody.user.email).toBe(user.email);
    expect(meBody.user.passwordHash).toBeUndefined();

    // 2. Email duplicado retorna 409 CONFLICT
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Duplicado',
        email: user.email.toUpperCase(),
        password: 'AnotherStrongPassword#1',
      },
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json()).toMatchObject({
      error: { code: 'CONFLICT' },
    });

    // 3. Refresh rotaciona token e devolve novo cookie
    const oldRefreshCookie = user.refreshCookie;
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: {
        cookie: oldRefreshCookie,
      },
    });
    expect(refreshRes.statusCode).toBe(200);
    const newRefreshCookie = extractRefreshCookie(
      refreshRes.headers['set-cookie'],
    );
    expect(newRefreshCookie).not.toBe(oldRefreshCookie);

    // 4. Reuso do refresh token antigo revoga TODA a família e retorna 401
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: {
        cookie: oldRefreshCookie,
      },
    });
    expect(reuseRes.statusCode).toBe(401);
    expect(reuseRes.json()).toMatchObject({
      error: { code: 'UNAUTHORIZED' },
    });

    // O novo token da mesma família também foi revogado!
    const compromisedFamilyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: {
        cookie: newRefreshCookie,
      },
    });
    expect(compromisedFamilyRes.statusCode).toBe(401);

    const reuseAudit = await prisma.auditLog.findFirst({
      where: {
        userId: user.userId,
        action: 'TOKEN_REUSE_DETECTED',
      },
    });
    expect(reuseAudit).not.toBeNull();

    // 5. Login com senha errada retorna 401 genérico e grava LOGIN_FAILED
    const badLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        email: user.email,
        password: 'WrongPassword123',
      },
    });
    expect(badLoginRes.statusCode).toBe(401);
    expect(badLoginRes.json()).toMatchObject({
      error: { code: 'UNAUTHORIZED', message: 'Credenciais inválidas.' },
    });

    // 6. Login válido emite nova sessão
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        email: user.email,
        password: user.password,
      },
    });
    expect(loginRes.statusCode).toBe(200);
    const loginRefreshCookie = extractRefreshCookie(
      loginRes.headers['set-cookie'],
    );

    // 7. Logout revoga refresh token e retorna 204
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: {
        cookie: loginRefreshCookie,
      },
    });
    expect(logoutRes.statusCode).toBe(204);

    // Refresh após logout falha com 401
    const afterLogoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: {
        cookie: loginRefreshCookie,
      },
    });
    expect(afterLogoutRes.statusCode).toBe(401);
  });
});
