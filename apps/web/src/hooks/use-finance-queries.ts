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
  invalidateGoalQueries,
  invalidateRecurrenceQueries,
  invalidateWishlistQueries,
  queryKeys,
  serializeDashboardFilters,
  serializeTransactionsParams,
} from '@/lib/query-keys';
import type {
  AccountDto,
  CalendarResponse,
  CategoryDto,
  CategoryType,
  ConfirmTransactionRequest,
  ContributeGoalRequest,
  CreateAccountRequest,
  CreateCategoryRequest,
  CreateCreditCardRequest,
  CreateGoalRequest,
  CreateInstallmentsRequest,
  CreateInstallmentsResponse,
  CreateRecurrenceRequest,
  CreateTransactionRequest,
  CreateWishlistRequest,
  CreditCardDto,
  DashboardCashflowResponse,
  DashboardFilters,
  DashboardSummaryResponse,
  DataResponse,
  DateMode,
  DeleteRecurrenceResultDto,
  DeleteRecurrenceTransactionsMode,
  FinancialGoalDto,
  GoalsOverviewResponse,
  InstallmentGroupDetailDto,
  ListGoalsParams,
  ListTransactionsParams,
  ListWishlistParams,
  MaterializeRecurrencesResponse,
  PurchaseWishlistRequest,
  RecurrenceRuleDto,
  StatementDetailDto,
  StatementDto,
  TransactionDto,
  TransactionsListResponse,
  UpdateAccountRequest,
  UpdateCategoryRequest,
  UpdateCreditCardRequest,
  UpdateGoalRequest,
  UpdateInstallmentGroupRequest,
  UpdateRecurrenceRequest,
  UpdateRecurrenceResponse,
  UpdateTransactionRequest,
  UpdateWishlistRequest,
  WishlistItemDto,
  WishlistListResponse,
} from '@/types/api';

// ============================================================================
// Queries
// ============================================================================

export function useDashboardSummary(
  month: string,
  dateMode: DateMode,
  filters?: DashboardFilters,
) {
  return useQuery({
    queryKey: queryKeys.dashboard.summary(month, dateMode, filters),
    queryFn: () =>
      apiRequest<DashboardSummaryResponse>('/dashboard/summary', {
        query: {
          month,
          dateMode,
          ...serializeDashboardFilters(filters),
        },
      }),
    placeholderData: keepPreviousData,
  });
}

export function useDashboardCashflow(
  months: number,
  endMonth: string,
  dateMode: DateMode,
  filters?: DashboardFilters,
) {
  return useQuery({
    queryKey: queryKeys.dashboard.cashflow(months, endMonth, dateMode, filters),
    queryFn: () =>
      apiRequest<DashboardCashflowResponse>('/dashboard/cashflow', {
        query: {
          months,
          endMonth,
          dateMode,
          ...serializeDashboardFilters(filters),
        },
      }),
    placeholderData: keepPreviousData,
  });
}

export function useTransactions(
  params: ListTransactionsParams,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.transactions.list(params),
    enabled: options?.enabled ?? true,
    queryFn: () =>
      apiRequest<TransactionsListResponse>('/transactions', {
        query: serializeTransactionsParams(params),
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

export function useInstallmentGroup(
  installmentGroupId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.installmentGroups.detail(installmentGroupId ?? 'none'),
    enabled: Boolean(installmentGroupId) && enabled,
    queryFn: async () => {
      const res = await apiRequest<DataResponse<InstallmentGroupDetailDto>>(
        `/installment-groups/${installmentGroupId}`,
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

export function useGoals(params?: ListGoalsParams) {
  return useQuery({
    queryKey: queryKeys.goals.list(params),
    queryFn: async () => {
      const res = await apiRequest<DataResponse<FinancialGoalDto[]>>('/goals', {
        query: {
          type: params?.type,
          status: params?.status,
          includeArchived: params?.includeArchived,
        },
      });
      return res.data;
    },
    placeholderData: keepPreviousData,
  });
}

export function useGoalsOverview(month: string) {
  return useQuery({
    queryKey: queryKeys.goals.overview(month),
    queryFn: () =>
      apiRequest<GoalsOverviewResponse>('/goals/overview', {
        query: { month },
      }),
    placeholderData: keepPreviousData,
  });
}

export function useWishlist(month: string, filters?: ListWishlistParams) {
  return useQuery({
    queryKey: queryKeys.wishlist.list(month, filters),
    queryFn: () =>
      apiRequest<WishlistListResponse>('/wishlist', {
        query: {
          month,
          status: filters?.status,
          priority: filters?.priority,
        },
      }),
    placeholderData: keepPreviousData,
  });
}

export function useCalendar(month: string) {
  return useQuery({
    queryKey: queryKeys.calendar.month(month),
    queryFn: () =>
      apiRequest<CalendarResponse>('/calendar', {
        query: { month },
      }),
    placeholderData: keepPreviousData,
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

export function useUpdateInstallmentGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateInstallmentGroupRequest;
    }) => {
      const res = await apiRequest<DataResponse<InstallmentGroupDetailDto>>(
        `/installment-groups/${id}`,
        {
          method: 'PATCH',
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
      return apiRequest<UpdateRecurrenceResponse>(`/recurrences/${id}`, {
        method: 'PATCH',
        body: payload,
      });
    },
    onSuccess: async () => {
      await invalidateRecurrenceQueries(queryClient);
    },
  });
}

export function useDeleteRecurrence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      deleteTransactions = 'PENDING_ONLY',
    }: {
      id: string;
      deleteTransactions?: DeleteRecurrenceTransactionsMode;
    }) => {
      const res = await apiRequest<DataResponse<DeleteRecurrenceResultDto>>(
        `/recurrences/${id}`,
        {
          method: 'DELETE',
          query: { deleteTransactions },
        },
      );
      return res.data;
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

// ============================================================================
// Mutations — Financial Goals (Fase 2)
// ============================================================================

export function useCreateGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateGoalRequest) => {
      const res = await apiRequest<DataResponse<FinancialGoalDto>>('/goals', {
        method: 'POST',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateGoalQueries(queryClient);
    },
  });
}

export function useUpdateGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateGoalRequest;
    }) => {
      const res = await apiRequest<DataResponse<FinancialGoalDto>>(`/goals/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateGoalQueries(queryClient);
    },
  });
}

export function useContributeGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: ContributeGoalRequest;
    }) => {
      const res = await apiRequest<DataResponse<FinancialGoalDto>>(
        `/goals/${id}/contribute`,
        {
          method: 'POST',
          body: payload,
        },
      );
      return res.data;
    },
    onSuccess: async () => {
      await invalidateGoalQueries(queryClient);
    },
  });
}

export function useDeleteGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/goals/${id}`, { method: 'DELETE' });
    },
    onSuccess: async () => {
      await invalidateGoalQueries(queryClient);
    },
  });
}

// ============================================================================
// Mutations — Wishlist (Fase 2)
// ============================================================================

export function useCreateWishlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateWishlistRequest) => {
      const res = await apiRequest<DataResponse<WishlistItemDto>>('/wishlist', {
        method: 'POST',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateWishlistQueries(queryClient);
    },
  });
}

export function useUpdateWishlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateWishlistRequest;
    }) => {
      const res = await apiRequest<DataResponse<WishlistItemDto>>(`/wishlist/${id}`, {
        method: 'PATCH',
        body: payload,
      });
      return res.data;
    },
    onSuccess: async () => {
      await invalidateWishlistQueries(queryClient);
    },
  });
}

export function usePurchaseWishlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload?: PurchaseWishlistRequest;
    }) => {
      const res = await apiRequest<DataResponse<WishlistItemDto>>(
        `/wishlist/${id}/purchase`,
        {
          method: 'POST',
          body: payload ?? {},
        },
      );
      return res.data;
    },
    onSuccess: async () => {
      await invalidateWishlistQueries(queryClient);
    },
  });
}

export function useDeleteWishlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/wishlist/${id}`, { method: 'DELETE' });
    },
    onSuccess: async () => {
      await invalidateWishlistQueries(queryClient);
    },
  });
}
