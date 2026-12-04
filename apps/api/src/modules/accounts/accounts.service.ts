import type { Account, AccountType } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { createAuditLog, type AuditContext } from '../../lib/audit.js';
import { assertAccountOwnership } from '../../lib/ownership.js';
import type {
  CreateAccountBody,
  UpdateAccountBody,
} from './accounts.schemas.js';

export interface AccountDto {
  id: string;
  name: string;
  institution: string | null;
  type: AccountType;
  color: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toAccountDto(account: Account): AccountDto {
  return {
    id: account.id,
    name: account.name,
    institution: account.institution,
    type: account.type,
    color: account.color,
    isArchived: account.isArchived,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export async function listAccounts(
  userId: string,
  includeArchived: boolean,
): Promise<AccountDto[]> {
  const accounts = await prisma.account.findMany({
    where: {
      userId,
      deletedAt: null,
      ...(includeArchived ? {} : { isArchived: false }),
    },
    orderBy: [{ isArchived: 'asc' }, { name: 'asc' }],
  });

  return accounts.map(toAccountDto);
}

export async function createAccount(
  userId: string,
  input: CreateAccountBody,
  context: AuditContext,
): Promise<AccountDto> {
  const account = await prisma.$transaction(async (tx) => {
    const created = await tx.account.create({
      data: {
        userId,
        name: input.name,
        institution: input.institution ?? null,
        type: input.type,
        color: input.color ?? null,
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'ACCOUNT',
      entityId: created.id,
      action: 'CREATE',
      newValues: toAccountDto(created),
      context,
    });

    return created;
  });

  return toAccountDto(account);
}

export async function updateAccount(
  userId: string,
  accountId: string,
  input: UpdateAccountBody,
  context: AuditContext,
): Promise<AccountDto> {
  const existing = await assertAccountOwnership(prisma, userId, accountId);

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.account.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.institution !== undefined
          ? { institution: input.institution }
          : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.isArchived !== undefined
          ? { isArchived: input.isArchived }
          : {}),
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'ACCOUNT',
      entityId: record.id,
      action: 'UPDATE',
      oldValues: toAccountDto(existing),
      newValues: toAccountDto(record),
      context,
    });

    return record;
  });

  return toAccountDto(updated);
}

export async function deleteAccount(
  userId: string,
  accountId: string,
  context: AuditContext,
): Promise<void> {
  const existing = await assertAccountOwnership(prisma, userId, accountId);

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.account.update({
      where: { id: existing.id },
      data: { deletedAt: now },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'ACCOUNT',
      entityId: existing.id,
      action: 'DELETE',
      oldValues: toAccountDto(existing),
      newValues: { deletedAt: now.toISOString() },
      context,
    });
  });
}
