import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';
import { conflict, validationError } from './errors.js';

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export function canonicalizeJson(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }

  if (typeof value === 'bigint') {
    return JSON.stringify(value.toString());
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));

    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalizeJson(v)}`)
      .join(',')}}`;
  }

  return JSON.stringify(value);
}

export function computeRequestHash(
  method: string,
  path: string,
  body: unknown,
): string {
  const payload = `${method.toUpperCase()}:${path}:${canonicalizeJson(body)}`;
  return createHash('sha256').update(payload).digest('hex');
}

export interface IdempotentResult<T> {
  statusCode: number;
  body: T;
  replayed: boolean;
}

export async function withIdempotency<T>(params: {
  userId: string;
  key: string | undefined;
  method: string;
  path: string;
  body: unknown;
  handler: () => Promise<{ statusCode: number; body: T }>;
}): Promise<IdempotentResult<T>> {
  const rawKey = params.key?.trim();

  if (!rawKey) {
    const result = await params.handler();
    return { ...result, replayed: false };
  }

  if (rawKey.length > 128) {
    throw validationError(
      'Header Idempotency-Key deve possuir no máximo 128 caracteres.',
    );
  }

  const requestHash = computeRequestHash(
    params.method,
    params.path,
    params.body,
  );
  const now = new Date();
  const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);

  const tryCreateLock = () =>
    prisma.idempotencyKey.create({
      data: {
        userId: params.userId,
        key: rawKey,
        requestMethod: params.method.toUpperCase().slice(0, 10),
        requestPath: params.path.slice(0, 255),
        requestHash,
        expiresAt,
      },
      select: { id: true },
    });

  const handleExistingConflict = async (
    allowExpiredRetry: boolean,
  ): Promise<
    { kind: 'replay'; result: IdempotentResult<T> } | { kind: 'lock'; id: string }
  > => {
    const existing = await prisma.idempotencyKey.findUnique({
      where: {
        userId_key: {
          userId: params.userId,
          key: rawKey,
        },
      },
    });

    if (existing) {
      if (existing.expiresAt > now) {
        if (existing.requestHash !== requestHash) {
          throw conflict(
            'Idempotency-Key já utilizada anteriormente com outro payload.',
          );
        }

        if (existing.responseStatus !== null) {
          return {
            kind: 'replay',
            result: {
              statusCode: existing.responseStatus,
              body: existing.responseBody as T,
              replayed: true,
            },
          };
        }

        throw conflict(
          'Requisição com esta Idempotency-Key ainda está em processamento.',
        );
      }

      if (allowExpiredRetry) {
        await prisma.idempotencyKey.deleteMany({
          where: {
            userId: params.userId,
            key: rawKey,
            expiresAt: { lte: now },
          },
        });
      }
    }

    if (allowExpiredRetry) {
      try {
        const recreated = await tryCreateLock();
        return { kind: 'lock', id: recreated.id };
      } catch (retryError) {
        if (
          retryError instanceof Prisma.PrismaClientKnownRequestError &&
          retryError.code === 'P2002'
        ) {
          return handleExistingConflict(false);
        }
        throw retryError;
      }
    }

    throw conflict(
      'Requisição concorrente com a mesma Idempotency-Key em andamento.',
    );
  };

  let lockRecordId: string;
  try {
    const created = await tryCreateLock();
    lockRecordId = created.id;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const resolution = await handleExistingConflict(true);
      if (resolution.kind === 'replay') {
        return resolution.result;
      }
      lockRecordId = resolution.id;
    } else {
      throw error;
    }
  }

  try {
    const result = await params.handler();

    await prisma.idempotencyKey.update({
      where: { id: lockRecordId },
      data: {
        responseStatus: result.statusCode,
        responseBody: result.body as Prisma.InputJsonValue,
      },
    });

    return { ...result, replayed: false };
  } catch (error) {
    await prisma.idempotencyKey
      .delete({ where: { id: lockRecordId } })
      .catch(() => undefined);
    throw error;
  }
}
