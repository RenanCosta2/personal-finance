import { createHash, randomBytes, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import type { User, UserRole } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import {
  AppError,
  conflict,
  unauthorized,
  validationError,
} from '../../lib/errors.js';
import { createAuditLog, type AuditContext } from '../../lib/audit.js';
import { formatUtcDateToIso, parseIsoDateToUtc } from '../../lib/date.js';
import { sendPasswordResetEmail } from '../../lib/email.js';
import {
  toNullableSignedBigIntCents,
  toNullableSignedSafeNumberCents,
} from '../../lib/money.js';
import type {
  ChangePasswordBody,
  ForgotPasswordBody,
  LoginBody,
  RegisterBody,
  ResetPasswordBody,
  UpdateInitialBalanceBody,
  UpdateMeBody,
} from './auth.schemas.js';

export const REFRESH_TOKEN_COOKIE_NAME = 'refresh_token';
export const REFRESH_TOKEN_COOKIE_PATH = '/api/v1/auth';

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  initialBalanceCents: number | null;
  initialBalanceOn: string | null;
  createdAt: string;
}

export interface AuthSessionResult {
  user: UserDto;
  rawRefreshToken: string;
}

function toUserDto(
  user: Pick<
    User,
    | 'id'
    | 'name'
    | 'email'
    | 'role'
    | 'initialBalanceCents'
    | 'initialBalanceOn'
    | 'createdAt'
  >,
): UserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    initialBalanceCents: toNullableSignedSafeNumberCents(
      user.initialBalanceCents,
    ),
    initialBalanceOn: user.initialBalanceOn
      ? formatUtcDateToIso(user.initialBalanceOn)
      : null,
    createdAt: user.createdAt.toISOString(),
  };
}

function generateOpaqueToken(): string {
  return randomBytes(48).toString('hex');
}

function hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

function getRefreshTokenExpiresAt(): Date {
  return new Date(
    Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  );
}

export function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    sameSite: env.COOKIE_SAME_SITE,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
    path: REFRESH_TOKEN_COOKIE_PATH,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60,
  };
}

export function getRefreshClearCookieOptions() {
  return {
    path: REFRESH_TOKEN_COOKIE_PATH,
    sameSite: env.COOKIE_SAME_SITE,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
  };
}

export async function registerUser(
  input: RegisterBody,
  context: AuditContext,
): Promise<AuthSessionResult> {
  if (!env.ALLOW_PUBLIC_REGISTRATION) {
    throw new AppError(
      403,
      'REGISTRATION_DISABLED',
      'O cadastro público de novos usuários está desabilitado.',
    );
  }

  const normalizedEmail = input.email.trim().toLowerCase();

  const existing = await prisma.user.findFirst({
    where: {
      email: normalizedEmail,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (existing) {
    throw conflict('Já existe uma conta cadastrada com este e-mail.');
  }

  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
  });

  const rawRefreshToken = generateOpaqueToken();
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const familyId = randomUUID();
  const expiresAt = getRefreshTokenExpiresAt();

  const user = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        name: input.name,
        email: normalizedEmail,
        passwordHash,
      },
    });

    await tx.refreshToken.create({
      data: {
        userId: createdUser.id,
        tokenHash,
        familyId,
        expiresAt,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

    await createAuditLog(tx, {
      userId: createdUser.id,
      entityType: 'USER',
      entityId: createdUser.id,
      action: 'REGISTER',
      newValues: {
        email: createdUser.email,
        role: createdUser.role,
      },
      context,
    });

    return createdUser;
  });

  return {
    user: toUserDto(user),
    rawRefreshToken,
  };
}

export async function loginUser(
  input: LoginBody,
  context: AuditContext,
): Promise<AuthSessionResult> {
  const normalizedEmail = input.email.trim().toLowerCase();

  const user = await prisma.user.findFirst({
    where: {
      email: normalizedEmail,
      deletedAt: null,
    },
  });

  const passwordValid =
    user !== null &&
    user.isActive &&
    (await argon2.verify(user.passwordHash, input.password));

  if (!user || !passwordValid) {
    await createAuditLog(prisma, {
      userId: user?.id ?? null,
      entityType: 'USER',
      entityId: user?.id ?? null,
      action: 'LOGIN_FAILED',
      newValues: { email: normalizedEmail },
      context,
    });

    throw unauthorized('Credenciais inválidas.');
  }

  const rawRefreshToken = generateOpaqueToken();
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const familyId = randomUUID();
  const expiresAt = getRefreshTokenExpiresAt();

  await prisma.$transaction(async (tx) => {
    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        familyId,
        expiresAt,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

    await createAuditLog(tx, {
      userId: user.id,
      entityType: 'USER',
      entityId: user.id,
      action: 'LOGIN',
      newValues: { familyId },
      context,
    });
  });

  return {
    user: toUserDto(user),
    rawRefreshToken,
  };
}

export async function refreshSession(
  rawRefreshToken: string | undefined,
  context: AuditContext,
): Promise<AuthSessionResult> {
  if (!rawRefreshToken) {
    throw unauthorized('Refresh token ausente.');
  }

  const tokenHash = hashRefreshToken(rawRefreshToken);
  const now = new Date();

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!stored) {
    throw unauthorized('Refresh token inválido.');
  }

  if (stored.revokedAt !== null) {
    await prisma.$transaction(async (tx) => {
      await tx.refreshToken.updateMany({
        where: {
          familyId: stored.familyId,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      await createAuditLog(tx, {
        userId: stored.userId,
        entityType: 'REFRESH_TOKEN',
        entityId: stored.id,
        action: 'TOKEN_REUSE_DETECTED',
        newValues: { familyId: stored.familyId },
        context,
      });
    });

    throw unauthorized(
      'Reuso de refresh token detectado. Todas as sessões desta família foram revogadas.',
    );
  }

  if (
    stored.expiresAt <= now ||
    stored.user.deletedAt !== null ||
    !stored.user.isActive
  ) {
    throw unauthorized('Sessão expirada ou usuário inativo.');
  }

  const nextRawRefreshToken = generateOpaqueToken();
  const nextTokenHash = hashRefreshToken(nextRawRefreshToken);
  const nextExpiresAt = getRefreshTokenExpiresAt();

  await prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshToken.updateMany({
      where: {
        id: stored.id,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });

    if (revoked.count === 0) {
      await tx.refreshToken.updateMany({
        where: {
          familyId: stored.familyId,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      await createAuditLog(tx, {
        userId: stored.userId,
        entityType: 'REFRESH_TOKEN',
        entityId: stored.id,
        action: 'TOKEN_REUSE_DETECTED',
        newValues: { familyId: stored.familyId },
        context,
      });

      throw unauthorized(
        'Reuso concorrente de refresh token detectado. Sessão revogada.',
      );
    }

    await tx.refreshToken.create({
      data: {
        userId: stored.userId,
        tokenHash: nextTokenHash,
        familyId: stored.familyId,
        expiresAt: nextExpiresAt,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });
  });

  return {
    user: toUserDto(stored.user),
    rawRefreshToken: nextRawRefreshToken,
  };
}

export async function logoutSession(
  rawRefreshToken: string | undefined,
  context: AuditContext,
): Promise<void> {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = hashRefreshToken(rawRefreshToken);
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
  });

  if (!stored) {
    return;
  }

  await prisma.$transaction(async (tx) => {
    if (stored.revokedAt === null) {
      await tx.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      });
    }

    await createAuditLog(tx, {
      userId: stored.userId,
      entityType: 'REFRESH_TOKEN',
      entityId: stored.id,
      action: 'LOGOUT',
      newValues: { familyId: stored.familyId },
      context,
    });
  });
}

export async function getAuthenticatedUser(userId: string): Promise<UserDto> {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      deletedAt: null,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      initialBalanceCents: true,
      initialBalanceOn: true,
      createdAt: true,
    },
  });

  if (!user) {
    throw unauthorized('Usuário não encontrado ou inativo.');
  }

  return toUserDto(user);
}

export async function updateAuthenticatedUser(
  userId: string,
  input: UpdateMeBody,
  context: AuditContext,
): Promise<UserDto> {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      deletedAt: null,
      isActive: true,
    },
  });

  if (!user) {
    throw unauthorized('Usuário não encontrado ou inativo.');
  }

  const nextName = input.name ?? user.name;
  const normalizedEmail =
    input.email !== undefined ? input.email.trim().toLowerCase() : user.email;
  const emailChanged = normalizedEmail !== user.email;

  if (emailChanged) {
    if (!input.currentPassword) {
      throw validationError(
        'Informe currentPassword para confirmar a alteração de e-mail.',
      );
    }

    const passwordValid = await argon2.verify(
      user.passwordHash,
      input.currentPassword,
    );
    if (!passwordValid) {
      throw unauthorized('Senha atual incorreta.');
    }

    const existingEmail = await prisma.user.findFirst({
      where: {
        email: normalizedEmail,
        deletedAt: null,
        id: { not: user.id },
      },
      select: { id: true },
    });

    if (existingEmail) {
      throw conflict('Já existe uma conta cadastrada com este e-mail.');
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.user.update({
      where: { id: user.id },
      data: {
        name: nextName,
        email: normalizedEmail,
      },
    });

    await createAuditLog(tx, {
      userId: user.id,
      entityType: 'USER',
      entityId: user.id,
      action: 'UPDATE_PROFILE',
      oldValues: {
        name: user.name,
        email: user.email,
      },
      newValues: {
        name: record.name,
        email: record.email,
      },
      context,
    });

    return record;
  });

  return toUserDto(updated);
}

export async function changeUserPassword(
  userId: string,
  input: ChangePasswordBody,
  context: AuditContext,
): Promise<AuthSessionResult> {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      deletedAt: null,
      isActive: true,
    },
  });

  if (!user) {
    throw unauthorized('Usuário não encontrado ou inativo.');
  }

  const passwordValid = await argon2.verify(
    user.passwordHash,
    input.currentPassword,
  );
  if (!passwordValid) {
    await createAuditLog(prisma, {
      userId: user.id,
      entityType: 'USER',
      entityId: user.id,
      action: 'CHANGE_PASSWORD_FAILED',
      context,
    });

    throw unauthorized('Senha atual incorreta.');
  }

  if (input.newPassword === input.currentPassword) {
    throw validationError('A nova senha deve ser diferente da senha atual.');
  }

  const newPasswordHash = await argon2.hash(input.newPassword, {
    type: argon2.argon2id,
  });

  const rawRefreshToken = generateOpaqueToken();
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const familyId = randomUUID();
  const expiresAt = getRefreshTokenExpiresAt();
  const now = new Date();

  const updatedUser = await prisma.$transaction(async (tx) => {
    const record = await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newPasswordHash,
      },
    });

    await tx.refreshToken.updateMany({
      where: {
        userId: user.id,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        familyId,
        expiresAt,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

    await createAuditLog(tx, {
      userId: user.id,
      entityType: 'USER',
      entityId: user.id,
      action: 'CHANGE_PASSWORD',
      newValues: { familyId },
      context,
    });

    return record;
  });

  return {
    user: toUserDto(updatedUser),
    rawRefreshToken,
  };
}

export async function updateInitialBalance(
  userId: string,
  input: UpdateInitialBalanceBody,
  context: AuditContext,
): Promise<UserDto> {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      deletedAt: null,
      isActive: true,
    },
  });

  if (!user) {
    throw unauthorized('Usuário não encontrado ou inativo.');
  }

  const nextBalanceCents = toNullableSignedBigIntCents(
    input.initialBalanceCents,
  );
  const nextBalanceOn = input.initialBalanceOn
    ? parseIsoDateToUtc(input.initialBalanceOn)
    : null;

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.user.update({
      where: { id: user.id },
      data: {
        initialBalanceCents: nextBalanceCents,
        initialBalanceOn: nextBalanceOn,
      },
    });

    await createAuditLog(tx, {
      userId: user.id,
      entityType: 'USER',
      entityId: user.id,
      action: 'UPDATE_INITIAL_BALANCE',
      oldValues: {
        initialBalanceCents: toNullableSignedSafeNumberCents(
          user.initialBalanceCents,
        ),
        initialBalanceOn: user.initialBalanceOn
          ? formatUtcDateToIso(user.initialBalanceOn)
          : null,
      },
      newValues: {
        initialBalanceCents: toNullableSignedSafeNumberCents(
          record.initialBalanceCents,
        ),
        initialBalanceOn: record.initialBalanceOn
          ? formatUtcDateToIso(record.initialBalanceOn)
          : null,
      },
      context,
    });

    return record;
  });

  return toUserDto(updated);
}

const INVALID_RESET_TOKEN_MESSAGE =
  'Link de recuperação inválido ou expirado. Solicite um novo link.';

export async function requestPasswordReset(
  input: ForgotPasswordBody,
  context: AuditContext,
  logError?: (err: unknown, message: string) => void,
): Promise<void> {
  const normalizedEmail = input.email.trim().toLowerCase();

  const user = await prisma.user.findFirst({
    where: {
      email: normalizedEmail,
      deletedAt: null,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
    },
  });

  if (!user) {
    return;
  }

  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashRefreshToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000,
  );

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      },
    });

    await createAuditLog(tx, {
      userId: user.id,
      entityType: 'USER',
      entityId: user.id,
      action: 'PASSWORD_RESET_REQUESTED',
      newValues: {
        expiresAt: expiresAt.toISOString(),
      },
      context,
    });
  });

  const baseWebUrl = env.APP_WEB_URL.replace(/\/+$/, '');
  const resetUrl = `${baseWebUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  try {
    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
      ttlMinutes: env.PASSWORD_RESET_TTL_MINUTES,
    });
  } catch (error) {
    if (logError) {
      logError(error, 'Falha ao enviar e-mail de redefinição de senha');
    }
  }
}

export async function resetUserPassword(
  input: ResetPasswordBody,
  context: AuditContext,
): Promise<void> {
  const tokenHash = hashRefreshToken(input.token);
  const now = new Date();

  const stored = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (
    !stored ||
    stored.usedAt !== null ||
    stored.expiresAt <= now ||
    stored.user.deletedAt !== null ||
    !stored.user.isActive
  ) {
    throw validationError(INVALID_RESET_TOKEN_MESSAGE);
  }

  const newPasswordHash = await argon2.hash(input.newPassword, {
    type: argon2.argon2id,
  });

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: stored.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        usedAt: now,
      },
    });

    if (consumed.count !== 1) {
      throw validationError(INVALID_RESET_TOKEN_MESSAGE);
    }

    await tx.user.update({
      where: { id: stored.userId },
      data: {
        passwordHash: newPasswordHash,
      },
    });

    await tx.refreshToken.updateMany({
      where: {
        userId: stored.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    await createAuditLog(tx, {
      userId: stored.userId,
      entityType: 'USER',
      entityId: stored.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      newValues: {
        tokenId: stored.id,
      },
      context,
    });
  });
}
