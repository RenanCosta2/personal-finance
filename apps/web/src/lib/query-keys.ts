import type { QueryClient } from '@tanstack/react-query';
import type {
  CategoryType,
  DashboardFilters,
  DateMode,
  ListGoalsParams,
  ListTransactionsParams,
  ListWishlistParams,
} from '@/types/api';

/**
 * Serializa arrays de filtros para CSV determinístico (sem duplicatas e ordenado).
 * Retorna `undefined` quando vazio para omitir o parâmetro da query string e da chave de cache.
 */
export function serializeCsvParam(values?: readonly string[]): string | undefined {
  if (!values || values.length === 0) return undefined;
  const normalized = Array.from(
    new Set(values.map((v) => v.trim()).filter(Boolean)),
  ).sort();
  return normalized.length > 0 ? normalized.join(',') : undefined;
}

export function serializeDashboardFilters(filters?: DashboardFilters) {
  return {
    types: serializeCsvParam(filters?.types),
    statuses: serializeCsvParam(filters?.statuses),
    categoryIds: serializeCsvParam(filters?.categoryIds),
    accountIds: serializeCsvParam(filters?.accountIds),
    creditCardIds: serializeCsvParam(filters?.creditCardIds),
    paymentMethods: serializeCsvParam(filters?.paymentMethods),
  };
}

export function serializeTransactionsParams(params: ListTransactionsParams) {
  return {
    month: params.month || undefined,
    months: serializeCsvParam(params.months),
    from: params.from || undefined,
    to: params.to || undefined,
    dateMode: params.dateMode,
    type: params.type || undefined,
    types: serializeCsvParam(params.types),
    status: params.status || undefined,
    statuses: serializeCsvParam(params.statuses),
    categoryId: params.categoryId || undefined,
    categoryIds: serializeCsvParam(params.categoryIds),
    accountId: params.accountId || undefined,
    accountIds: serializeCsvParam(params.accountIds),
    creditCardId: params.creditCardId || undefined,
    creditCardIds: serializeCsvParam(params.creditCardIds),
    statementId: params.statementId || undefined,
    paymentMethod: params.paymentMethod || undefined,
    paymentMethods: serializeCsvParam(params.paymentMethods),
    search: params.search || undefined,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export const queryKeys = {
  dashboard: {
    all: ['dashboard'] as const,
    summary: (month: string, dateMode: DateMode, filters?: DashboardFilters) =>
      ['dashboard', 'summary', month, dateMode, serializeDashboardFilters(filters)] as const,
    cashflow: (
      months: number,
      endMonth: string,
      dateMode: DateMode,
      filters?: DashboardFilters,
    ) =>
      [
        'dashboard',
        'cashflow',
        months,
        endMonth,
        dateMode,
        serializeDashboardFilters(filters),
      ] as const,
  },
  transactions: {
    all: ['transactions'] as const,
    list: (params: ListTransactionsParams) =>
      ['transactions', 'list', serializeTransactionsParams(params)] as const,
    detail: (id: string) => ['transactions', 'detail', id] as const,
  },
  installmentGroups: {
    all: ['installment-groups'] as const,
    detail: (id: string) => ['installment-groups', 'detail', id] as const,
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
  goals: {
    all: ['goals'] as const,
    list: (params?: ListGoalsParams) => ['goals', 'list', params ?? {}] as const,
    overview: (month: string) => ['goals', 'overview', month] as const,
  },
  wishlist: {
    all: ['wishlist'] as const,
    list: (month: string, filters?: ListWishlistParams) =>
      ['wishlist', 'list', month, filters?.status ?? 'all', filters?.priority ?? 'all'] as const,
  },
  calendar: {
    all: ['calendar'] as const,
    month: (month: string) => ['calendar', 'month', month] as const,
  },
};

export async function invalidateFinancialQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.installmentGroups.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.statements.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.goals.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.wishlist.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all }),
  ]);
}

export async function invalidateGoalQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.goals.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.wishlist.all }),
  ]);
}

export async function invalidateWishlistQueries(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: queryKeys.wishlist.all });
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
