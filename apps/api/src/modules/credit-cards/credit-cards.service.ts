import type { CreditCard } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { createAuditLog, type AuditContext } from '../../lib/audit.js';
import {
  toNullableBigIntCents,
  toNullableSafeNumberCents,
} from '../../lib/money.js';
import {
  assertAccountOwnership,
  assertCreditCardOwnership,
} from '../../lib/ownership.js';
import type {
  CreateCreditCardBody,
  UpdateCreditCardBody,
} from './credit-cards.schemas.js';

export interface CreditCardDto {
  id: string;
  accountId: string | null;
  name: string;
  lastFourDigits: string | null;
  creditLimitCents: number | null;
  closingDay: number;
  dueDay: number;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toCreditCardDto(card: CreditCard): CreditCardDto {
  return {
    id: card.id,
    accountId: card.accountId,
    name: card.name,
    lastFourDigits: card.lastFourDigits,
    creditLimitCents: toNullableSafeNumberCents(card.creditLimitCents),
    closingDay: card.closingDay,
    dueDay: card.dueDay,
    isArchived: card.isArchived,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
  };
}

export async function listCreditCards(
  userId: string,
  includeArchived: boolean,
): Promise<CreditCardDto[]> {
  const cards = await prisma.creditCard.findMany({
    where: {
      userId,
      deletedAt: null,
      ...(includeArchived ? {} : { isArchived: false }),
    },
    orderBy: [{ isArchived: 'asc' }, { name: 'asc' }],
  });

  return cards.map(toCreditCardDto);
}

export async function createCreditCard(
  userId: string,
  input: CreateCreditCardBody,
  context: AuditContext,
): Promise<CreditCardDto> {
  if (input.accountId) {
    await assertAccountOwnership(prisma, userId, input.accountId);
  }

  const card = await prisma.$transaction(async (tx) => {
    const created = await tx.creditCard.create({
      data: {
        userId,
        accountId: input.accountId ?? null,
        name: input.name,
        lastFourDigits: input.lastFourDigits ?? null,
        creditLimitCents: toNullableBigIntCents(input.creditLimitCents),
        closingDay: input.closingDay,
        dueDay: input.dueDay,
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'CREDIT_CARD',
      entityId: created.id,
      action: 'CREATE',
      newValues: toCreditCardDto(created),
      context,
    });

    return created;
  });

  return toCreditCardDto(card);
}

export async function updateCreditCard(
  userId: string,
  creditCardId: string,
  input: UpdateCreditCardBody,
  context: AuditContext,
): Promise<CreditCardDto> {
  const existing = await assertCreditCardOwnership(
    prisma,
    userId,
    creditCardId,
  );

  if (input.accountId) {
    await assertAccountOwnership(prisma, userId, input.accountId);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.creditCard.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.accountId !== undefined
          ? { accountId: input.accountId }
          : {}),
        ...(input.lastFourDigits !== undefined
          ? { lastFourDigits: input.lastFourDigits }
          : {}),
        ...(input.creditLimitCents !== undefined
          ? {
              creditLimitCents: toNullableBigIntCents(input.creditLimitCents),
            }
          : {}),
        ...(input.closingDay !== undefined
          ? { closingDay: input.closingDay }
          : {}),
        ...(input.dueDay !== undefined ? { dueDay: input.dueDay } : {}),
        ...(input.isArchived !== undefined
          ? { isArchived: input.isArchived }
          : {}),
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'CREDIT_CARD',
      entityId: record.id,
      action: 'UPDATE',
      oldValues: toCreditCardDto(existing),
      newValues: toCreditCardDto(record),
      context,
    });

    return record;
  });

  return toCreditCardDto(updated);
}

export async function deleteCreditCard(
  userId: string,
  creditCardId: string,
  context: AuditContext,
): Promise<void> {
  const existing = await assertCreditCardOwnership(
    prisma,
    userId,
    creditCardId,
  );

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.creditCard.update({
      where: { id: existing.id },
      data: { deletedAt: now },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'CREDIT_CARD',
      entityId: existing.id,
      action: 'DELETE',
      oldValues: toCreditCardDto(existing),
      newValues: { deletedAt: now.toISOString() },
      context,
    });
  });
}
