import type {
  AccountType,
  CategoryType,
  PaymentMethod,
  Prisma,
  TransactionStatus,
  TransactionType,
} from '@prisma/client';
import { formatUtcDateToIso } from './date.js';
import { toNullableSafeNumberCents } from './money.js';

export const transactionSummaryInclude = {
  category: {
    select: {
      id: true,
      name: true,
      type: true,
      icon: true,
      color: true,
      isSystem: true,
    },
  },
  account: {
    select: {
      id: true,
      name: true,
      type: true,
      color: true,
    },
  },
  creditCard: {
    select: {
      id: true,
      name: true,
      lastFourDigits: true,
    },
  },
} satisfies Prisma.TransactionInclude;

export type TransactionWithSummaryRelations = Prisma.TransactionGetPayload<{
  include: typeof transactionSummaryInclude;
}>;

export interface CategorySummaryDto {
  id: string;
  name: string;
  type: CategoryType;
  icon: string | null;
  color: string | null;
  isSystem: boolean;
}

export interface AccountSummaryDto {
  id: string;
  name: string;
  type: AccountType;
  color: string | null;
}

export interface CreditCardSummaryDto {
  id: string;
  name: string;
  lastFourDigits: string | null;
}

export interface TransactionDto {
  id: string;
  type: TransactionType;
  status: TransactionStatus;
  amountCents: number | null;
  currency: string;
  description: string;
  notes: string | null;
  occurredOn: string;
  settlementOn: string;
  paymentMethod: PaymentMethod;
  categoryId: string;
  accountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  installmentGroupId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  recurrenceRuleId: string | null;
  recurrenceOccurrenceOn: string | null;
  category: CategorySummaryDto;
  account: AccountSummaryDto | null;
  creditCard: CreditCardSummaryDto | null;
  createdAt: string;
  updatedAt: string;
}

export function toTransactionDto(
  tx: TransactionWithSummaryRelations,
): TransactionDto {
  return {
    id: tx.id,
    type: tx.type,
    status: tx.status,
    amountCents: toNullableSafeNumberCents(tx.amountCents),
    currency: tx.currency,
    description: tx.description,
    notes: tx.notes,
    occurredOn: formatUtcDateToIso(tx.occurredOn),
    settlementOn: formatUtcDateToIso(tx.settlementOn),
    paymentMethod: tx.paymentMethod,
    categoryId: tx.categoryId,
    accountId: tx.accountId,
    creditCardId: tx.creditCardId,
    statementId: tx.statementId,
    installmentGroupId: tx.installmentGroupId,
    installmentNumber: tx.installmentNumber,
    totalInstallments: tx.totalInstallments,
    recurrenceRuleId: tx.recurrenceRuleId,
    recurrenceOccurrenceOn: tx.recurrenceOccurrenceOn
      ? formatUtcDateToIso(tx.recurrenceOccurrenceOn)
      : null,
    category: {
      id: tx.category.id,
      name: tx.category.name,
      type: tx.category.type,
      icon: tx.category.icon,
      color: tx.category.color,
      isSystem: tx.category.isSystem,
    },
    account: tx.account
      ? {
          id: tx.account.id,
          name: tx.account.name,
          type: tx.account.type,
          color: tx.account.color,
        }
      : null,
    creditCard: tx.creditCard
      ? {
          id: tx.creditCard.id,
          name: tx.creditCard.name,
          lastFourDigits: tx.creditCard.lastFourDigits,
        }
      : null,
    createdAt: tx.createdAt.toISOString(),
    updatedAt: tx.updatedAt.toISOString(),
  };
}
