import type { FastifyRequest } from 'fastify';
import { Prisma, type PrismaClient } from '@prisma/client';
import { toSafeNumberCents } from './money.js';

export type PrismaClientOrTx = PrismaClient | Prisma.TransactionClient;

export interface AuditContext {
  ipAddress: string | null;
  userAgent: string | null;
}

export function extractAuditContext(request: FastifyRequest): AuditContext {
  const rawIp = request.ip ?? null;
  const rawUa = request.headers['user-agent'];

  return {
    ipAddress: rawIp ? rawIp.slice(0, 45) : null,
    userAgent: typeof rawUa === 'string' ? rawUa : null,
  };
}

function sanitizeJsonValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === 'bigint') {
    return toSafeNumberCents(value);
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map(sanitizeJsonValue);
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = sanitizeJsonValue(v);
      }
    }
    return out;
  }

  return value;
}

export interface CreateAuditLogParams {
  userId?: string | null;
  entityType: string;
  entityId?: string | null;
  action: string;
  oldValues?: unknown;
  newValues?: unknown;
  context?: AuditContext;
}

export async function createAuditLog(
  db: PrismaClientOrTx,
  params: CreateAuditLogParams,
): Promise<void> {
  await db.auditLog.create({
    data: {
      userId: params.userId ?? null,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      action: params.action,
      oldValues:
        params.oldValues !== undefined
          ? (sanitizeJsonValue(params.oldValues) as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      newValues:
        params.newValues !== undefined
          ? (sanitizeJsonValue(params.newValues) as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      ipAddress: params.context?.ipAddress ?? null,
      userAgent: params.context?.userAgent ?? null,
    },
  });
}
