import type { QueryClient } from '@tanstack/react-query';
import type { CategoryType, DateMode, ListTransactionsParams } from '@/types/api';

export const queryKeys = {
  dashboard: {
    all: ['dashboard'] as const,
    summary: (month: string, dateMode: DateMode) =>
      ['dashboard', 'summary', month, dateMode] as const,
    cashflow: (months: number, endMonth: string, dateMode: DateMode) =>
      ['dashboard', 'cashflow', months, endMonth, dateMode] as const,
  },
  transactions: {
    all: ['transactions'] as const,
    list: (params: ListTransactionsParams) => ['transactions', 'list', params] as const,
    detail: (id: string) => ['transactions', 'detail', id] as const,
  },
  statements: {
    all: ['statements'] as const,
    byCard: (creditCardId: string, year?: number) =>
      ['statements', 'card', creditCardId, year ?? 'all'] as const,
    detail: (statementId: string) => ['statements', 'detail', statementId] as const,
  },
  accounts: {
    all: ['accounts'] as const,
    list: (includeArchived: boolean) => ['accounts', 'list', includeArchived] as const,
  },
  creditCards: {
    all: ['credit-cards'] as const,
    list: (includeArchived: boolean) => ['credit-cards', 'list', includeArchived] as const,
  },
  categories: {
    all: ['categories'] as const,
    list: (type?: Exclude<CategoryType, 'BOTH'>) =>
      ['categories', 'list', type ?? 'all'] as const,
  },
  recurrences: {
    all: ['recurrences'] as const,
    list: (includeInactive: boolean) => ['recurrences', 'list', includeInactive] as const,
  },
};

export async function invalidateFinancialQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.statements.all }),
  ]);
}

export async function invalidateAccountQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
  ]);
}

export async function invalidateCreditCardQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.creditCards.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.statements.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
  ]);
}

export async function invalidateCategoryQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
  ]);
}

export async function invalidateRecurrenceQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.recurrences.all }),
    invalidateFinancialQueries(queryClient),
  ]);
}
