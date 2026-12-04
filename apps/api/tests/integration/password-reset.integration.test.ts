import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/server.js';
import { prisma } from '../../src/lib/prisma.js';
import {
  clearCapturedTestEmails,
  getCapturedTestEmails,
} from '../../src/lib/email.js';
import { cleanupTestUsers, registerTestUser } from './helpers.js';

function extractTokenFromResetUrl(resetUrl: string): string {
  const url = new URL(resetUrl);
  const token = url.searchParams.get('token');
  if (!token) {
    throw new Error(`Token não encontrado na URL: ${resetUrl}`);
  }
  return token;
}

describe('Password Reset Integration (Wave 4)', () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    app = await buildServer();
  });

  beforeEach(() => {
    clearCapturedTestEmails();
  });

  afterAll(async () => {
    clearCapturedTestEmails();
    await cleanupTestUsers(createdUserIds);
    await app.close();
  });

  it('retorna 200 neutro e não envia e-mail para endereço não cadastrado (anti-enumeração)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: {
        email: `inexistente-${randomUUID()}@test.financas.local`,
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      message:
        'Se o e-mail estiver cadastrado, enviaremos um link para redefinição de senha.',
    });
    expect(getCapturedTestEmails()).toHaveLength(0);
  });

  it('executa fluxo completo: forgot-password -> invalidação de token anterior -> reset-password -> revogação de sessões -> login apenas com nova senha', async () => {
    const user = await registerTestUser(app, createdUserIds, 'pwd-reset');
    const activeRefreshCookie = user.refreshCookie;

    // 1. Primeira solicitação gera token 1 e envia e-mail capturado
    const req1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { email: user.email.toUpperCase() },
    });
    expect(req1.statusCode).toBe(200);
    expect(req1.json()).toEqual({
      message:
        'Se o e-mail estiver cadastrado, enviaremos um link para redefinição de senha.',
    });

    const emailsAfterFirst = getCapturedTestEmails();
    expect(emailsAfterFirst).toHaveLength(1);
    expect(emailsAfterFirst[0]!.to).toBe(user.email);
    expect(emailsAfterFirst[0]!.resetUrl).toContain('/reset-password?token=');
    const token1 = extractTokenFromResetUrl(emailsAfterFirst[0]!.resetUrl);

    // 2. Segunda solicitação invalida token 1 e gera token 2
    const req2 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { email: user.email },
    });
    expect(req2.statusCode).toBe(200);

    const emailsAfterSecond = getCapturedTestEmails();
    expect(emailsAfterSecond).toHaveLength(2);
    const token2 = extractTokenFromResetUrl(emailsAfterSecond[1]!.resetUrl);
    expect(token2).not.toBe(token1);

    // 3. Tentar resetar usando token 1 (invalidado) -> 400 VALIDATION_ERROR
    const invalidToken1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: {
        token: token1,
        newPassword: 'ResetedStrongPassword#2027',
      },
    });
    expect(invalidToken1Res.statusCode).toBe(400);
    expect(invalidToken1Res.json()).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        message:
          'Link de recuperação inválido ou expirado. Solicite um novo link.',
      },
    });

    // 4. Resetar usando token 2 válido -> 200 OK
    const newPassword = 'ResetedStrongPassword#2027';
    const resetOkRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: {
        token: token2,
        newPassword,
      },
    });
    expect(resetOkRes.statusCode).toBe(200);
    expect(resetOkRes.json()).toEqual({
      message: 'Senha redefinida com sucesso. Faça login com sua nova senha.',
    });

    // 5. Reutilizar token 2 (uso único) -> 400 VALIDATION_ERROR
    const replayToken2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: {
        token: token2,
        newPassword: 'AnotherPassword#2028',
      },
    });
    expect(replayToken2Res.statusCode).toBe(400);
    expect(replayToken2Res.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });

    // 6. Refresh token ativo antes do reset foi revogado -> 401 UNAUTHORIZED
    const oldRefreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: {
        cookie: activeRefreshCookie,
      },
    });
    expect(oldRefreshRes.statusCode).toBe(401);

    // 7. Login com senha antiga falha (401) e login com nova senha funciona (200)
    const oldLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: user.email, password: user.password },
    });
    expect(oldLoginRes.statusCode).toBe(401);

    const newLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: user.email, password: newPassword },
    });
    expect(newLoginRes.statusCode).toBe(200);

    // 8. Conferir logs de auditoria
    const requestedAudit = await prisma.auditLog.findFirst({
      where: { userId: user.userId, action: 'PASSWORD_RESET_REQUESTED' },
    });
    const completedAudit = await prisma.auditLog.findFirst({
      where: { userId: user.userId, action: 'PASSWORD_RESET_COMPLETED' },
    });
    expect(requestedAudit).not.toBeNull();
    expect(completedAudit).not.toBeNull();
  });
});
