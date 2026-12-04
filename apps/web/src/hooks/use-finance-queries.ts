import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';
import { getCurrentYearMonth, getEndOfYearMonth } from '@/lib/format';
import {
  invalidateAccountQueries,
  invalidateCategoryQueries,
  invalidateCreditCardQueries,
  invalidateFinancialQueries,
  invalidateRecurrenceQueries,
  queryKeys,
} from '@/lib/query-keys';
import type {
  AccountDto,
  CategoryDto,
  CategoryType,
  ConfirmTransactionRequest,
  CreateAccountRequest,
  CreateCategoryRequest,
  CreateCreditCardRequest,
  CreateInstallmentsRequest,
  CreateInstallmentsResponse,
  CreateRecurrenceRequest,
  CreateTransactionRequest,
  CreditCardDto,
  DashboardCashflowResponse,
  DashboardSummaryResponse,
  DataResponse,
  DateMode,
  ListTransactionsParams,
  MaterializeRecurrencesResponse,
  PaginatedResponse,
  RecurrenceRuleDto,
  StatementDetailDto,
  StatementDto,
  TransactionDto,
  UpdateAccountRequest,
  UpdateCategoryRequest,
  UpdateCreditCardRequest,
  UpdateRecurrenceRequest,
  UpdateTransactionRequest,
} from '@/types/api';

// ============================================================================
// Queries
// ============================================================================

export function useDashboardSummary(month: string, dateMode: DateMode) {
  return useQuery({
    queryKey: queryKeys.dashboard.summary(month, dateMode),
    queryFn: () =>
      apiRequest<DashboardSummaryResponse>('/dashboard/summary', {
        query: { month, dateMode },
      }),
    placeholderData: keepPreviousData,
  });
}

export function useDashboardCashflow(
  months: number,
  endMonth: string,
  dateMode: DateMode,
) {
  return useQuery({
    queryKey: queryKeys.dashboard.cashflow(months, endMonth, dateMode),
    queryFn: () =>
      apiRequest<DashboardCashflowResponse>('/dashboard/cashflow', {
        query: { months, endMonth, dateMode },
      }),
    placeholderData: keepPreviousData,
  });
}

export function useTransactions(params: ListTransactionsParams) {
  return useQuery({
    queryKey: queryKeys.transactions.list(params),
    queryFn: () =>
      apiRequest<PaginatedResponse<TransactionDto>>('/transactions', {
        query: {
          month: params.month,
          from: params.from,
          to: params.to,
          dateMode: params.dateMode,
          type: params.type,
          status: params.status,
          categoryId: params.categoryId,
          accountId: params.accountId,
          creditCardId: params.creditCardId,
          statementId: params.statementId,
          paymentMethod: params.paymentMethod,
          search: params.search,
          page: params.page,
          pageSize: params.pageSize,
        },
      }),
    placeholderData: keepPreviousData,
  });
}

export function useAccounts(includeArchived = false) {
  return useQuery({
    queryKey: queryKeys.accounts.list(includeArchived),
    queryFn: async () => {
      const res = await apiRequest<DataResponse<AccountDto[]>>('/accounts', {
        query: { includeArchived },
      });
      return res.data;
    },
  });
}

export function useCreditCards(includeArchived = false) {
  return useQuery({
    queryKey: queryKeys.creditCards.list(includeArchived),
    queryFn: async () => {
      const res = await apiRequest<DataResponse<CreditCardDto[]>>('/credit-cards', {
        query: { includeArchived },
      });
      return res.data;
    },
  });
}

export function useCardStatements(creditCardId: string | null, year?: number) {
  return useQuery({
    queryKey: queryKeys.statements.byCard(creditCardId ?? 'none', year),
    enabled: Boolean(creditCardId),
    queryFn: async () => {
      const res = await apiRequest<DataResponse<StatementDto[]>>(
        `/credit-cards/${creditCardId}/statements`,
        { query: { year } },
      );
      return res.data;
    },
    placeholderData: keepPreviousData,
  });
}

export function useStatementDetail(statementId: string | null) {
  return useQuery({
    queryKey: queryKeys.statements.detail(statementId ?? 'none'),
    enabled: Boolean(statementId),
    queryFn: async () => {
      const res = await apiRequest<DataResponse<StatementDetailDto>>(
        `/statements/${statementId}`,
      );
      return res.data;
    },
  });
}

export function useCategories(type?: Exclude<CategoryType, 'BOTH'>) {
  return useQuery({
    queryKey: queryKeys.categories.list(type),
    queryFn: async () => {
      const res = await apiRequest<DataResponse<CategoryDto[]>>('/categories', {
        query: { type },
      });
      return res.data;
    },
  });
}

export function useRecurrences(includeInactive = true) {
  return useQuery({
    queryKey: queryKeys.recurrences.list(includeInactive),
    queryFn: async () => {
      const res = await apiRequest<DataResponse<RecurrenceRuleDto[]>>('/recurrences', {
        query: { includeInactive },
      });
      return res.data;
    },
  });
}

// ============================================================================
// Mutations — Transactions & Installments
// ============================================================================

export function useCreateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      payload,
      idempotencyKey,
    }: {
      payload: CreateTransactionRequest;
      idempotencyKey: string;
    }) => {
      const res = await apiRequest<DataResponse<TransactionDto>>('/transactions', {
        method: 'POST',
        body: payload,
        idempotencyKey,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateFinancialQueries(queryClient);
    },
  });
}

export function useCreateInstallments() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      payload,
      idempotencyKey,
    }: {
      payload: CreateInstallmentsRequest;
      idempotencyKey: string;
    }) => {
      const res = await apiRequest<DataResponse<CreateInstallmentsResponse>>(
        '/transactions/installments',
        {
          method: 'POST',
          body: payload,
          idempotencyKey,
        },
      );
      return res.data;
    },
    onSuccess: async () => {
      await invalidateFinancialQueries(queryClient);
    },
  });
}

export function useUpdateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateTransactionRequest;
    }) => {
      const res = await apiRequest<DataResponse<TransactionDto>>(`/transactions/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateFinancialQueries(queryClient);
    },
  });
}

export function useConfirmTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: ConfirmTransactionRequest;
    }) => {
      const res = await apiRequest<DataResponse<TransactionDto>>(
        `/transactions/${id}/confirm`,
        {
          method: 'POST',
          body: payload,
        },
      );
      return res.data;
    },
    onSuccess: async () => {
      await invalidateFinancialQueries(queryClient);
    },
  });
}

export function useCancelTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest<DataResponse<TransactionDto>>(
        `/transactions/${id}/cancel`,
        { method: 'POST' },
      );
      return res.data;
    },
    onSuccess: async () => {
      await invalidateFinancialQueries(queryClient);
    },
  });
}

export function useDeleteTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/transactions/${id}`, { method: 'DELETE' });
    },
    onSuccess: async () => {
      await invalidateFinancialQueries(queryClient);
    },
  });
}

export function useDeleteInstallmentGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (groupId: string) => {
      await apiRequest<void>(`/installment-groups/${groupId}`, { method: 'DELETE' });
    },
    onSuccess: async () => {
      await invalidateFinancialQueries(queryClient);
    },
  });
}

// ============================================================================
// Mutations — Accounts
// ============================================================================

export function useCreateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateAccountRequest) => {
      const res = await apiRequest<DataResponse<AccountDto>>('/accounts', {
        method: 'POST',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateAccountQueries(queryClient);
    },
  });
}

export function useUpdateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateAccountRequest;
    }) => {
      const res = await apiRequest<DataResponse<AccountDto>>(`/accounts/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateAccountQueries(queryClient);
    },
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/accounts/${id}`, { method: 'DELETE' });
    },
    onSuccess: async () => {
      await invalidateAccountQueries(queryClient);
    },
  });
}

// ============================================================================
// Mutations — Credit Cards & Statements
// ============================================================================

export function useCreateCreditCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateCreditCardRequest) => {
      const res = await apiRequest<DataResponse<CreditCardDto>>('/credit-cards', {
        method: 'POST',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateCreditCardQueries(queryClient);
    },
  });
}

export function useUpdateCreditCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateCreditCardRequest;
    }) => {
      const res = await apiRequest<DataResponse<CreditCardDto>>(`/credit-cards/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateCreditCardQueries(queryClient);
    },
  });
}

export function useDeleteCreditCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/credit-cards/${id}`, { method: 'DELETE' });
    },
    onSuccess: async () => {
      await invalidateCreditCardQueries(queryClient);
    },
  });
}

export function usePayStatement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (statementId: string) => {
      const res = await apiRequest<DataResponse<StatementDto>>(
        `/statements/${statementId}/pay`,
        { method: 'POST' },
      );
      return res.data;
    },
    onSuccess: async () => {
      await invalidateFinancialQueries(queryClient);
    },
  });
}

// ============================================================================
// Mutations — Categories
// ============================================================================

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateCategoryRequest) => {
      const res = await apiRequest<DataResponse<CategoryDto>>('/categories', {
        method: 'POST',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateCategoryQueries(queryClient);
    },
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateCategoryRequest;
    }) => {
      const res = await apiRequest<DataResponse<CategoryDto>>(`/categories/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateCategoryQueries(queryClient);
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/categories/${id}`, { method: 'DELETE' });
    },
    onSuccess: async () => {
      await invalidateCategoryQueries(queryClient);
    },
  });
}

// ============================================================================
// Mutations — Recurrences
// ============================================================================

export function useCreateRecurrence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateRecurrenceRequest) => {
      const res = await apiRequest<DataResponse<RecurrenceRuleDto>>('/recurrences', {
        method: 'POST',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async (createdRule) => {
      if (createdRule.isActive) {
        try {
          const until = getEndOfYearMonth(getCurrentYearMonth());
          await apiRequest<DataResponse<MaterializeRecurrencesResponse>>(
            '/recurrences/materialize',
            {
              method: 'POST',
              body: { until },
            },
          );
        } catch {
          // Materialização automática em segundo plano não bloqueia a criação da regra
        }
      }
      await invalidateRecurrenceQueries(queryClient);
    },
  });
}

export function useUpdateRecurrence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateRecurrenceRequest;
    }) => {
      const res = await apiRequest<DataResponse<RecurrenceRuleDto>>(`/recurrences/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateRecurrenceQueries(queryClient);
    },
  });
}

export function useDeleteRecurrence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/recurrences/${id}`, { method: 'DELETE' });
    },
    onSuccess: async () => {
      await invalidateRecurrenceQueries(queryClient);
    },
  });
}

export function useMaterializeRecurrences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (until?: string) => {
      const res = await apiRequest<DataResponse<MaterializeRecurrencesResponse>>(
        '/recurrences/materialize',
        {
          method: 'POST',
          body: until ? { until } : {},
        },
      );
      return res.data;
    },
    onSuccess: async () => {
      await invalidateRecurrenceQueries(queryClient);
    },
  });
}
