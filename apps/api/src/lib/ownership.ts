import type { Account, Category, CreditCard } from '@prisma/client';
import type { PrismaClientOrTx } from './audit.js';
import { notFound } from './errors.js';

export async function assertAccountOwnership(
  db: PrismaClientOrTx,
  userId: string,
  accountId: string,
): Promise<Account> {
  const account = await db.account.findFirst({
    where: {
      id: accountId,
      userId,
      deletedAt: null,
    },
  });

  if (!account) {
    throw notFound('Conta bancária não encontrada.');
  }

  return account;
}

export async function assertCreditCardOwnership(
  db: PrismaClientOrTx,
  userId: string,
  creditCardId: string,
): Promise<CreditCard> {
  const card = await db.creditCard.findFirst({
    where: {
      id: creditCardId,
      userId,
      deletedAt: null,
    },
  });

  if (!card) {
    throw notFound('Cartão de crédito não encontrado.');
  }

  return card;
}

export async function assertCategoryAccess(
  db: PrismaClientOrTx,
  userId: string,
  categoryId: string,
): Promise<Category> {
  const category = await db.category.findFirst({
    where: {
      id: categoryId,
      deletedAt: null,
      OR: [
        { isSystem: true, userId: null },
        { isSystem: false, userId },
      ],
    },
  });

  if (!category) {
    throw notFound('Categoria não encontrada.');
  }

  return category;
}
