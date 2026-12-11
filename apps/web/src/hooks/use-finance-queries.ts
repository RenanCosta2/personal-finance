import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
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
// Cache Policies por Tipo de Dado
// ============================================================================

export const CATALOG_STALE_TIME = 10 * 60_000;
export const RECURRENCES_STALE_TIME = 2 * 60_000;

type QuerySnapshot<T> = Array<[QueryKey, T | undefined]>;

function restoreSnapshots<T>(
  queryClient: ReturnType<typeof useQueryClient>,
  snapshots?: QuerySnapshot<T>,
) {
  if (!snapshots) return;
  for (const [key, data] of snapshots) {
    queryClient.setQueryData(key, data);
  }
}

// ============================================================================
// Query Options Reutilizáveis (useQuery + prefetchQuery)
// ============================================================================

export function dashboardSummaryQueryOptions(
  month: string,
  dateMode: DateMode,
  filters?: DashboardFilters,
) {
  return queryOptions({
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

export function dashboardCashflowQueryOptions(
  months: number,
  endMonth: string,
  dateMode: DateMode,
  filters?: DashboardFilters,
) {
  return queryOptions({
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

export function transactionsListQueryOptions(params: ListTransactionsParams) {
  return queryOptions({
    queryKey: queryKeys.transactions.list(params),
    queryFn: () =>
      apiRequest<TransactionsListResponse>('/transactions', {
        query: serializeTransactionsParams(params),
      }),
    placeholderData: keepPreviousData,
  });
}

export function accountsQueryOptions(includeArchived = false) {
  return queryOptions({
    queryKey: queryKeys.accounts.list(includeArchived),
    staleTime: CATALOG_STALE_TIME,
    queryFn: async () => {
      const res = await apiRequest<DataResponse<AccountDto[]>>('/accounts', {
        query: { includeArchived },
      });
      return res.data;
    },
  });
}

export function creditCardsQueryOptions(includeArchived = false) {
  return queryOptions({
    queryKey: queryKeys.creditCards.list(includeArchived),
    staleTime: CATALOG_STALE_TIME,
    queryFn: async () => {
      const res = await apiRequest<DataResponse<CreditCardDto[]>>('/credit-cards', {
        query: { includeArchived },
      });
      return res.data;
    },
  });
}

export function categoriesQueryOptions(type?: Exclude<CategoryType, 'BOTH'>) {
  return queryOptions({
    queryKey: queryKeys.categories.list(type),
    staleTime: CATALOG_STALE_TIME,
    queryFn: async () => {
      const res = await apiRequest<DataResponse<CategoryDto[]>>('/categories', {
        query: { type },
      });
      return res.data;
    },
  });
}

export function recurrencesQueryOptions(includeInactive = true) {
  return queryOptions({
    queryKey: queryKeys.recurrences.list(includeInactive),
    staleTime: RECURRENCES_STALE_TIME,
    queryFn: async () => {
      const res = await apiRequest<DataResponse<RecurrenceRuleDto[]>>('/recurrences', {
        query: { includeInactive },
      });
      return res.data;
    },
  });
}

export function goalsOverviewQueryOptions(month: string) {
  return queryOptions({
    queryKey: queryKeys.goals.overview(month),
    queryFn: () =>
      apiRequest<GoalsOverviewResponse>('/goals/overview', {
        query: { month },
      }),
    placeholderData: keepPreviousData,
  });
}

export function wishlistQueryOptions(month: string, filters?: ListWishlistParams) {
  return queryOptions({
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

export function calendarQueryOptions(month: string) {
  return queryOptions({
    queryKey: queryKeys.calendar.month(month),
    queryFn: () =>
      apiRequest<CalendarResponse>('/calendar', {
        query: { month },
      }),
    placeholderData: keepPreviousData,
  });
}

// ============================================================================
// Queries
// ============================================================================

export function useDashboardSummary(
  month: string,
  dateMode: DateMode,
  filters?: DashboardFilters,
) {
  return useQuery(dashboardSummaryQueryOptions(month, dateMode, filters));
}

export function useDashboardCashflow(
  months: number,
  endMonth: string,
  dateMode: DateMode,
  filters?: DashboardFilters,
) {
  return useQuery(dashboardCashflowQueryOptions(months, endMonth, dateMode, filters));
}

export function useTransactions(
  params: ListTransactionsParams,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...transactionsListQueryOptions(params),
    enabled: options?.enabled ?? true,
  });
}

export function useAccounts(includeArchived = false) {
  return useQuery(accountsQueryOptions(includeArchived));
}

export function useCreditCards(includeArchived = false) {
  return useQuery(creditCardsQueryOptions(includeArchived));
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
  return useQuery(categoriesQueryOptions(type));
}

export function useRecurrences(includeInactive = true) {
  return useQuery(recurrencesQueryOptions(includeInactive));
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
  return useQuery(goalsOverviewQueryOptions(month));
}

export function useWishlist(month: string, filters?: ListWishlistParams) {
  return useQuery(wishlistQueryOptions(month, filters));
}

export function useCalendar(month: string) {
  return useQuery(calendarQueryOptions(month));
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
    onSuccess: () => {
      void invalidateFinancialQueries(queryClient);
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
    onSuccess: () => {
      void invalidateFinancialQueries(queryClient);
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
    onSuccess: () => {
      void invalidateFinancialQueries(queryClient);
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
    onMutate: async ({ id, payload }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.transactions.all });
      const previousTransactions = queryClient.getQueriesData<TransactionsListResponse>({
        queryKey: queryKeys.transactions.all,
      });

      queryClient.setQueriesData<TransactionsListResponse>(
        { queryKey: queryKeys.transactions.all },
        (old) => {
          if (!old || !Array.isArray(old.data)) return old;
          let changed = false;
          const nextData = old.data.map((tx) => {
            if (tx.id !== id) return tx;
            changed = true;
            return {
              ...tx,
              status: 'CONFIRMED' as const,
              amountCents:
                payload.amountCents !== undefined ? payload.amountCents : tx.amountCents,
              settlementOn:
                payload.settlementOn !== undefined
                  ? payload.settlementOn
                  : tx.settlementOn,
            };
          });
          return changed ? { ...old, data: nextData } : old;
        },
      );

      return { previousTransactions };
    },
    onError: (_err, _vars, context) => {
      restoreSnapshots(queryClient, context?.previousTransactions);
    },
    onSettled: () => {
      void invalidateFinancialQueries(queryClient);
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
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.transactions.all });
      const previousTransactions = queryClient.getQueriesData<TransactionsListResponse>({
        queryKey: queryKeys.transactions.all,
      });

      queryClient.setQueriesData<TransactionsListResponse>(
        { queryKey: queryKeys.transactions.all },
        (old) => {
          if (!old || !Array.isArray(old.data)) return old;
          let changed = false;
          const nextData = old.data.map((tx) => {
            if (tx.id !== id) return tx;
            changed = true;
            return {
              ...tx,
              status: 'CANCELLED' as const,
            };
          });
          return changed ? { ...old, data: nextData } : old;
        },
      );

      return { previousTransactions };
    },
    onError: (_err, _vars, context) => {
      restoreSnapshots(queryClient, context?.previousTransactions);
    },
    onSettled: () => {
      void invalidateFinancialQueries(queryClient);
    },
  });
}

export function useDeleteTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/transactions/${id}`, { method: 'DELETE' });
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.transactions.all });
      const previousTransactions = queryClient.getQueriesData<TransactionsListResponse>({
        queryKey: queryKeys.transactions.all,
      });

      queryClient.setQueriesData<TransactionsListResponse>(
        { queryKey: queryKeys.transactions.all },
        (old) => {
          if (!old || !Array.isArray(old.data)) return old;
          const nextData = old.data.filter((tx) => tx.id !== id);
          if (nextData.length === old.data.length) return old;
          return {
            ...old,
            data: nextData,
            meta: {
              ...old.meta,
              total: Math.max(0, old.meta.total - 1),
            },
            summary: {
              ...old.summary,
              totalCount: Math.max(0, old.summary.totalCount - 1),
            },
          };
        },
      );

      return { previousTransactions };
    },
    onError: (_err, _vars, context) => {
      restoreSnapshots(queryClient, context?.previousTransactions);
    },
    onSettled: () => {
      void invalidateFinancialQueries(queryClient);
    },
  });
}

export function useDeleteInstallmentGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (groupId: string) => {
      await apiRequest<void>(`/installment-groups/${groupId}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      void invalidateFinancialQueries(queryClient);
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
    onSuccess: (updatedDetail) => {
      queryClient.setQueryData(
        queryKeys.installmentGroups.detail(updatedDetail.installmentGroup.id),
        updatedDetail,
      );
      void invalidateFinancialQueries(queryClient);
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
    onSuccess: () => {
      void invalidateAccountQueries(queryClient);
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
    onSuccess: () => {
      void invalidateAccountQueries(queryClient);
    },
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/accounts/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      void invalidateAccountQueries(queryClient);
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
    onSuccess: () => {
      void invalidateCreditCardQueries(queryClient);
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
    onSuccess: () => {
      void invalidateCreditCardQueries(queryClient);
    },
  });
}

export function useDeleteCreditCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/credit-cards/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      void invalidateCreditCardQueries(queryClient);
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
    onSuccess: () => {
      void invalidateFinancialQueries(queryClient);
    },
  });
}

export function useCloseStatement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (statementId: string) => {
      const res = await apiRequest<DataResponse<StatementDto>>(
        `/statements/${statementId}/close`,
        { method: 'POST' },
      );
      return res.data;
    },
    onSuccess: (updatedStatement) => {
      queryClient.setQueryData<StatementDetailDto>(
        queryKeys.statements.detail(updatedStatement.id),
        (old) =>
          old
            ? {
                ...old,
                status: updatedStatement.status,
                updatedAt: updatedStatement.updatedAt,
              }
            : old,
      );
      void invalidateFinancialQueries(queryClient);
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
    onSuccess: () => {
      void invalidateCategoryQueries(queryClient);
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
    onSuccess: () => {
      void invalidateCategoryQueries(queryClient);
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/categories/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      void invalidateCategoryQueries(queryClient);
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
    onSuccess: (createdRule) => {
      queryClient.setQueriesData<RecurrenceRuleDto[]>(
        { queryKey: queryKeys.recurrences.all },
        (old) => {
          if (!old || !Array.isArray(old)) return old;
          if (old.some((rule) => rule.id === createdRule.id)) return old;
          return [createdRule, ...old];
        },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.recurrences.all });

      if (createdRule.isActive) {
        const until = getEndOfYearMonth(getCurrentYearMonth());
        void apiRequest<DataResponse<MaterializeRecurrencesResponse>>(
          '/recurrences/materialize',
          {
            method: 'POST',
            body: { until },
          },
        )
          .catch(() => {
            // Materialização automática em segundo plano não bloqueia o fechamento do modal
          })
          .finally(() => {
            void invalidateRecurrenceQueries(queryClient);
          });
      } else {
        void invalidateRecurrenceQueries(queryClient);
      }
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
    onMutate: async ({ id, payload }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.recurrences.all });
      const previousRecurrences = queryClient.getQueriesData<RecurrenceRuleDto[]>({
        queryKey: queryKeys.recurrences.all,
      });

      queryClient.setQueriesData<RecurrenceRuleDto[]>(
        { queryKey: queryKeys.recurrences.all },
        (old) => {
          if (!old || !Array.isArray(old)) return old;
          let changed = false;
          const next = old.map((rule) => {
            if (rule.id !== id) return rule;
            changed = true;
            return {
              ...rule,
              ...(payload.type !== undefined ? { type: payload.type } : {}),
              ...(payload.description !== undefined
                ? { description: payload.description }
                : {}),
              ...(payload.defaultAmountCents !== undefined
                ? { defaultAmountCents: payload.defaultAmountCents }
                : {}),
              ...(payload.isAmountUndefined !== undefined
                ? { isAmountUndefined: payload.isAmountUndefined }
                : {}),
              ...(payload.categoryId !== undefined
                ? { categoryId: payload.categoryId }
                : {}),
              ...(payload.accountId !== undefined
                ? { accountId: payload.accountId }
                : {}),
              ...(payload.creditCardId !== undefined
                ? { creditCardId: payload.creditCardId }
                : {}),
              ...(payload.paymentMethod !== undefined
                ? { paymentMethod: payload.paymentMethod }
                : {}),
              ...(payload.frequency !== undefined
                ? { frequency: payload.frequency }
                : {}),
              ...(payload.intervalValue !== undefined
                ? { intervalValue: payload.intervalValue }
                : {}),
              ...(payload.intervalUnit !== undefined
                ? { intervalUnit: payload.intervalUnit }
                : {}),
              ...(payload.startOn !== undefined ? { startOn: payload.startOn } : {}),
              ...(payload.endOn !== undefined ? { endOn: payload.endOn } : {}),
              ...(payload.dayOfMonth !== undefined
                ? { dayOfMonth: payload.dayOfMonth }
                : {}),
              ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
            };
          });
          return changed ? next : old;
        },
      );

      return { previousRecurrences };
    },
    onError: (_err, _vars, context) => {
      restoreSnapshots(queryClient, context?.previousRecurrences);
    },
    onSettled: () => {
      void invalidateRecurrenceQueries(queryClient);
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
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.recurrences.all });
      const previousRecurrences = queryClient.getQueriesData<RecurrenceRuleDto[]>({
        queryKey: queryKeys.recurrences.all,
      });

      queryClient.setQueriesData<RecurrenceRuleDto[]>(
        { queryKey: queryKeys.recurrences.all },
        (old) => {
          if (!old || !Array.isArray(old)) return old;
          const next = old.filter((rule) => rule.id !== id);
          return next.length === old.length ? old : next;
        },
      );

      return { previousRecurrences };
    },
    onError: (_err, _vars, context) => {
      restoreSnapshots(queryClient, context?.previousRecurrences);
    },
    onSettled: () => {
      void invalidateRecurrenceQueries(queryClient);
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
    onSuccess: () => {
      void invalidateRecurrenceQueries(queryClient);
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
    onSuccess: () => {
      void invalidateGoalQueries(queryClient);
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
    onSuccess: () => {
      void invalidateGoalQueries(queryClient);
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
    onSuccess: () => {
      void invalidateGoalQueries(queryClient);
    },
  });
}

export function useDeleteGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/goals/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      void invalidateGoalQueries(queryClient);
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
    onSuccess: () => {
      void invalidateWishlistQueries(queryClient);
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
    onSuccess: () => {
      void invalidateWishlistQueries(queryClient);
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
    onSuccess: () => {
      void invalidateWishlistQueries(queryClient);
    },
  });
}

export function useDeleteWishlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest<void>(`/wishlist/${id}`, { method: 'DELETE' });
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.wishlist.all });
      const previousWishlists = queryClient.getQueriesData<WishlistListResponse>({
        queryKey: queryKeys.wishlist.all,
      });

      queryClient.setQueriesData<WishlistListResponse>(
        { queryKey: queryKeys.wishlist.all },
        (old) => {
          if (!old || !Array.isArray(old.data)) return old;
          const nextData = old.data.filter((item) => item.id !== id);
          if (nextData.length === old.data.length) return old;
          return {
            ...old,
            data: nextData,
          };
        },
      );

      return { previousWishlists };
    },
    onError: (_err, _vars, context) => {
      restoreSnapshots(queryClient, context?.previousWishlists);
    },
    onSettled: () => {
      void invalidateWishlistQueries(queryClient);
    },
  });
}
