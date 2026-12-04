import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../../src/lib/prisma.js';

export interface RegisteredTestUser {
  userId: string;
  email: string;
  password: string;
  accessToken: string;
  refreshCookie: string;
}

export function extractRefreshCookie(
  setCookieHeader: string | string[] | undefined,
): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];

  const found = cookies.find((c) => c.startsWith('refresh_token='));
  if (!found) {
    throw new Error('Cookie refresh_token não encontrado em Set-Cookie.');
  }

  return found.split(';')[0]!;
}

export async function registerTestUser(
  app: FastifyInstance,
  createdUserIds: string[],
  prefix = 'user',
): Promise<RegisteredTestUser> {
  const email = `${prefix}-${randomUUID()}@test.financas.local`;
  const password = 'StrongPassword#2026';

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      name: `Test ${prefix}`,
      email,
      password,
    },
  });

  if (res.statusCode !== 201) {
    throw new Error(
      `Falha ao registrar usuário de teste (${res.statusCode}): ${res.body}`,
    );
  }

  const body = res.json<{
    user: { id: string; email: string };
    accessToken: string;
  }>();

  createdUserIds.push(body.user.id);

  return {
    userId: body.user.id,
    email,
    password,
    accessToken: body.accessToken,
    refreshCookie: extractRefreshCookie(res.headers['set-cookie']),
  };
}

export async function getSystemCategoryId(name: string): Promise<string> {
  const category = await prisma.category.findFirst({
    where: {
      isSystem: true,
      userId: null,
      deletedAt: null,
      name: {
        equals: name,
        mode: 'insensitive',
      },
    },
    select: { id: true },
  });

  if (!category) {
    throw new Error(
      `Categoria de sistema "${name}" não encontrada. Execute npm run db:seed.`,
    );
  }

  return category.id;
}

export async function cleanupTestUsers(userIds: string[]): Promise<void> {
  if (userIds.length === 0) {
    return;
  }

  await prisma.wishlistItem.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.financialGoal.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.transaction.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.recurrenceRule.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.installmentGroup.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.creditCardStatement.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.creditCard.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.account.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.category.deleteMany({
    where: {
      userId: { in: userIds },
      isSystem: false,
    },
  });
  await prisma.auditLog.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.idempotencyKey.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.passwordResetToken.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.refreshToken.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.user.deleteMany({
    where: { id: { in: userIds } },
  });
}
