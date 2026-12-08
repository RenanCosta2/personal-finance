// ============================================================================
// Contrato Oficial da API REST — Tipos TypeScript (docs/contratos/03_backend_api.md)
// ============================================================================

export type UserRole = 'USER' | 'ADMIN';
export type AccountType =
  | 'CHECKING'
  | 'SAVINGS'
  | 'DIGITAL_WALLET'
  | 'CASH'
  | 'INVESTMENT'
  | 'OTHER';
export type CategoryType = 'INCOME' | 'EXPENSE' | 'BOTH';
export type TransactionType = 'INCOME' | 'EXPENSE';
export type TransactionStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED';
export type DashboardTransactionStatus = Exclude<TransactionStatus, 'CANCELLED'>;
export type PaymentMethod =
  | 'PIX'
  | 'DEBIT'
  | 'CREDIT'
  | 'CASH'
  | 'BOLETO'
  | 'BANK_TRANSFER'
  | 'OTHER';
export type StatementStatus = 'OPEN' | 'CLOSED' | 'PAID';
export type RecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';
export type RecurrenceIntervalUnit = 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';
export type DateMode = 'settlement' | 'occurred';
export type GoalType = 'MONTHLY_SAVINGS' | 'MONTHLY_SPENDING_CAP' | 'LONG_TERM_SAVINGS';
export type GoalStatus = 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
export type WishlistPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type WishlistStatus = 'WANTING' | 'PURCHASED' | 'DISCARDED';
export type WishlistTrafficLight = 'GREEN' | 'YELLOW' | 'RED';
export type CalendarEventKind = 'TRANSACTION' | 'STATEMENT_DUE' | 'STATEMENT_CLOSING';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'REGISTRATION_DISABLED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR'
  | string;

export interface ApiErrorDetail {
  path?: string;
  message: string;
  code?: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface DataResponse<T> {
  data: T;
}

// --- Auth ---
export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  initialBalanceCents: number | null;
  initialBalanceOn: string | null;
  createdAt: string;
}

export interface AuthResponse {
  user: UserDto;
  accessToken: string;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface UpdateProfileRequest {
  name?: string;
  email?: string;
  currentPassword?: string;
}

export interface UpdateProfileResponse {
  user: UserDto;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface UpdateInitialBalanceRequest {
  initialBalanceCents: number | null;
  initialBalanceOn: string | null;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface MessageResponse {
  message: string;
}

// --- Accounts ---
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

export interface AccountSummaryDto {
  id: string;
  name: string;
  type: AccountType;
  color: string | null;
}

export interface CreateAccountRequest {
  name: string;
  institution?: string | null;
  type: AccountType;
  color?: string | null;
}

export interface UpdateAccountRequest {
  name?: string;
  institution?: string | null;
  type?: AccountType;
  color?: string | null;
  isArchived?: boolean;
}

// --- Credit Cards & Statements ---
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

export interface CreditCardSummaryDto {
  id: string;
  name: string;
  lastFourDigits: string | null;
}

export interface CreateCreditCardRequest {
  name: string;
  accountId?: string | null;
  lastFourDigits?: string | null;
  creditLimitCents?: number | null;
  closingDay: number;
  dueDay: number;
}

export interface UpdateCreditCardRequest {
  name?: string;
  accountId?: string | null;
  lastFourDigits?: string | null;
  creditLimitCents?: number | null;
  closingDay?: number;
  dueDay?: number;
  isArchived?: boolean;
}

export interface StatementDto {
  id: string;
  creditCardId: string;
  referenceYear: number;
  referenceMonth: number;
  closingOn: string;
  dueOn: string;
  status: StatementStatus;
  paidAt: string | null;
  totalAmountCents: number;
  itemsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StatementDetailDto extends StatementDto {
  creditCard: CreditCardSummaryDto;
  transactions: TransactionDto[];
}

// --- Categories ---
export interface CategoryDto {
  id: string;
  name: string;
  type: CategoryType;
  icon: string | null;
  color: string | null;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategorySummaryDto {
  id: string;
  name: string;
  type?: CategoryType;
  icon: string | null;
  color: string | null;
  isSystem?: boolean;
}

export interface CreateCategoryRequest {
  name: string;
  type: CategoryType;
  icon?: string | null;
  color?: string | null;
}

export interface UpdateCategoryRequest {
  name?: string;
  type?: CategoryType;
  icon?: string | null;
  color?: string | null;
}

// --- Transactions & Installments ---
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

export interface TransactionsSummaryDto {
  totalCount: number;
  incomeConfirmedCents: number;
  incomePendingCents: number;
  incomeTotalCents: number;
  expenseConfirmedCents: number;
  expensePendingCents: number;
  expenseTotalCents: number;
  netTotalCents: number;
  undefinedAmountCount: number;
  cancelledCount: number;
}

export interface TransactionsListResponse extends PaginatedResponse<TransactionDto> {
  summary: TransactionsSummaryDto;
}

export interface ListTransactionsParams {
  month?: string;
  months?: string[];
  from?: string;
  to?: string;
  dateMode?: DateMode;
  type?: TransactionType;
  types?: TransactionType[];
  status?: TransactionStatus;
  statuses?: TransactionStatus[];
  categoryId?: string;
  categoryIds?: string[];
  accountId?: string;
  accountIds?: string[];
  creditCardId?: string;
  creditCardIds?: string[];
  statementId?: string;
  paymentMethod?: PaymentMethod;
  paymentMethods?: PaymentMethod[];
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateTransactionRequest {
  type: TransactionType;
  status: TransactionStatus;
  amountCents?: number | null;
  description: string;
  notes?: string | null;
  occurredOn: string;
  settlementOn?: string | null;
  paymentMethod: PaymentMethod;
  categoryId: string;
  accountId?: string | null;
  creditCardId?: string | null;
}

export interface UpdateTransactionRequest {
  type?: TransactionType;
  status?: TransactionStatus;
  amountCents?: number | null;
  description?: string;
  notes?: string | null;
  occurredOn?: string;
  settlementOn?: string;
  paymentMethod?: PaymentMethod;
  categoryId?: string;
  accountId?: string | null;
  creditCardId?: string | null;
}

export interface CreateInstallmentsRequest {
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  purchaseOn: string;
  categoryId: string;
  creditCardId: string;
  notes?: string | null;
  status?: 'CONFIRMED' | 'PENDING';
}

export interface InstallmentGroupDto {
  id: string;
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  currency: string;
  purchaseOn: string;
  creditCardId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateInstallmentsResponse {
  installmentGroup: InstallmentGroupDto;
  transactions: TransactionDto[];
}

export interface InstallmentGroupDetailDto {
  installmentGroup: InstallmentGroupDto;
  transactions: TransactionDto[];
  hasPaidStatement: boolean;
}

export interface UpdateInstallmentGroupRequest {
  description?: string;
  categoryId?: string;
  notes?: string | null;
  purchaseOn?: string;
  creditCardId?: string;
  totalAmountCents?: number;
  status?: 'CONFIRMED' | 'PENDING';
}

export interface ConfirmTransactionRequest {
  amountCents?: number;
  settlementOn?: string;
}

// --- Recurrences ---
export interface RecurrenceRuleDto {
  id: string;
  type: TransactionType;
  description: string;
  defaultAmountCents: number | null;
  isAmountUndefined: boolean;
  currency: string;
  categoryId: string;
  accountId: string | null;
  creditCardId: string | null;
  paymentMethod: PaymentMethod;
  frequency: RecurrenceFrequency;
  intervalValue: number;
  intervalUnit: RecurrenceIntervalUnit | null;
  startOn: string;
  endOn: string | null;
  dayOfMonth: number | null;
  isActive: boolean;
  category: CategorySummaryDto;
  account: AccountSummaryDto | null;
  creditCard: CreditCardSummaryDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRecurrenceRequest {
  type: TransactionType;
  description: string;
  defaultAmountCents?: number | null;
  isAmountUndefined: boolean;
  categoryId: string;
  accountId?: string | null;
  creditCardId?: string | null;
  paymentMethod: PaymentMethod;
  frequency: RecurrenceFrequency;
  intervalValue: number;
  intervalUnit?: RecurrenceIntervalUnit | null;
  startOn: string;
  endOn?: string | null;
  dayOfMonth?: number | null;
  isActive?: boolean;
}

export interface UpdateRecurrenceRequest {
  type?: TransactionType;
  description?: string;
  defaultAmountCents?: number | null;
  isAmountUndefined?: boolean;
  categoryId?: string;
  accountId?: string | null;
  creditCardId?: string | null;
  paymentMethod?: PaymentMethod;
  frequency?: RecurrenceFrequency;
  intervalValue?: number;
  intervalUnit?: RecurrenceIntervalUnit | null;
  startOn?: string;
  endOn?: string | null;
  dayOfMonth?: number | null;
  isActive?: boolean;
  syncPending?: boolean;
}

export type DeleteRecurrenceTransactionsMode = 'PENDING_ONLY' | 'ALL' | 'NONE';

export interface DeleteRecurrenceResultDto {
  deletedRecurrenceId: string;
  deleteTransactions: DeleteRecurrenceTransactionsMode;
  deletedTransactionsCount: number;
  preservedPaidTransactionsCount: number;
}

export interface UpdateRecurrenceSyncDto {
  updatedPendingCount: number;
  deletedPendingCount: number;
  recreatedPendingCount: number;
}

export interface UpdateRecurrenceResponse {
  data: RecurrenceRuleDto;
  sync: UpdateRecurrenceSyncDto;
}

export interface MaterializeRecurrencesResponse {
  until: string;
  createdCount: number;
  skippedCount: number;
}

// --- Dashboard ---
export interface DashboardFilters {
  types?: TransactionType[];
  statuses?: DashboardTransactionStatus[];
  categoryIds?: string[];
  accountIds?: string[];
  creditCardIds?: string[];
  paymentMethods?: PaymentMethod[];
}

export interface DashboardAppliedFilters {
  types: TransactionType[];
  statuses: DashboardTransactionStatus[];
  categoryIds: string[];
  accountIds: string[];
  creditCardIds: string[];
  paymentMethods: PaymentMethod[];
}

export interface DashboardCategoryItem {
  categoryId: string;
  name: string;
  color: string | null;
  icon: string | null;
  totalCents: number;
  percentage: number;
  count: number;
}

export interface DashboardStatementItem {
  statementId: string;
  creditCardId: string;
  cardName: string;
  status: StatementStatus;
  closingOn: string;
  dueOn: string;
  totalAmountCents: number;
  itemsCount: number;
}

export interface DashboardUpcomingPendingItem {
  id: string;
  description: string;
  type: TransactionType;
  amountCents: number | null;
  settlementOn: string;
  category: CategorySummaryDto;
  paymentMethod: PaymentMethod;
}

export interface DashboardNetWorthDto {
  initialBalanceCents: number;
  initialBalanceOn: string;
  currentBalanceCents: number;
  periodEndConfirmedBalanceCents: number;
  periodEndProjectedBalanceCents: number;
}

export interface DashboardSummaryResponse {
  period: {
    month: string;
    from: string;
    to: string;
    dateMode: DateMode;
  };
  totals: {
    incomeConfirmedCents: number;
    incomePendingCents: number;
    incomeTotalCents: number;
    expenseConfirmedCents: number;
    expensePendingCents: number;
    expenseTotalCents: number;
    balanceConfirmedCents: number;
    balanceProjectedCents: number;
    undefinedPendingCount: number;
  };
  netWorth: DashboardNetWorthDto | null;
  expensesByCategory: DashboardCategoryItem[];
  incomesByCategory: DashboardCategoryItem[];
  statements: DashboardStatementItem[];
  upcomingPending: DashboardUpcomingPendingItem[];
  appliedFilters: DashboardAppliedFilters;
}

export interface DashboardCashflowPoint {
  month: string;
  incomeConfirmedCents: number;
  incomePendingCents: number;
  expenseConfirmedCents: number;
  expensePendingCents: number;
  balanceProjectedCents: number;
}

export interface DashboardCashflowResponse {
  dateMode: DateMode;
  series: DashboardCashflowPoint[];
  appliedFilters: DashboardAppliedFilters;
}

// --- Financial Goals (Fase 2) ---
export interface FinancialGoalDto {
  id: string;
  type: GoalType;
  status: GoalStatus;
  name: string;
  targetAmountCents: number;
  currentAmountCents: number;
  currency: string;
  referenceYear: number | null;
  referenceMonth: number | null;
  targetOn: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LongTermGoalOverviewDto extends FinancialGoalDto {
  remainingAmountCents: number;
  progressPercentage: number;
  monthsRemaining: number;
  suggestedMonthlyContributionCents: number;
}

export interface MonthlySavingsOverviewDto {
  goal: FinancialGoalDto;
  isDefault: boolean;
  targetAmountCents: number;
  projectedSavingsCents: number;
  percentage: number;
  remainingToGoalCents: number;
  isOnTrack: boolean;
}

export interface MonthlySpendingCapOverviewDto {
  goal: FinancialGoalDto;
  isDefault: boolean;
  targetAmountCents: number;
  expenseTotalCents: number;
  percentage: number;
  remainingBudgetCents: number;
  isExceeded: boolean;
}

export interface GoalsOverviewResponse {
  month: string;
  monthlyFlow: {
    incomeConfirmedCents: number;
    incomePendingCents: number;
    incomeTotalCents: number;
    expenseConfirmedCents: number;
    expensePendingCents: number;
    expenseTotalCents: number;
    confirmedSavingsCents: number;
    projectedSavingsCents: number;
    undefinedPendingCount: number;
    availableForWishlistCents: number;
  };
  monthlySavings: MonthlySavingsOverviewDto | null;
  monthlySpendingCap: MonthlySpendingCapOverviewDto | null;
  longTermGoals: LongTermGoalOverviewDto[];
}

export interface ListGoalsParams {
  type?: GoalType;
  status?: GoalStatus;
  includeArchived?: boolean;
}

export interface CreateGoalRequest {
  type: GoalType;
  name: string;
  targetAmountCents: number;
  currentAmountCents?: number;
  referenceYear?: number | null;
  referenceMonth?: number | null;
  targetOn?: string | null;
  notes?: string | null;
  replaceExisting?: boolean;
}

export interface UpdateGoalRequest {
  name?: string;
  targetAmountCents?: number;
  currentAmountCents?: number;
  targetOn?: string | null;
  status?: GoalStatus;
  notes?: string | null;
}

export interface ContributeGoalRequest {
  deltaCents: number;
}

// --- Wishlist (Fase 2) ---
export interface WishlistViabilityDto {
  monthlyImpactCents: number;
  remainingAfterPurchaseCents: number;
  remainingMarginPercent: number;
  trafficLight: WishlistTrafficLight;
  reason: string;
  hasUndefinedPendingWarning: boolean;
}

export interface WishlistItemDto {
  id: string;
  name: string;
  priceCents: number;
  plannedInstallments: number;
  currency: string;
  priority: WishlistPriority;
  status: WishlistStatus;
  targetMonth: string | null;
  url: string | null;
  notes: string | null;
  purchasedAt: string | null;
  purchasedTransactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WishlistItemWithViabilityDto extends WishlistItemDto {
  viability: WishlistViabilityDto;
}

export interface WishlistContextDto {
  month: string;
  availableForWishlistCents: number;
  monthlySavingsTargetCents: number | null;
  monthlySpendingCapCents: number | null;
  undefinedPendingCount: number;
}

export interface WishlistListResponse {
  context: WishlistContextDto;
  data: WishlistItemWithViabilityDto[];
}

export interface ListWishlistParams {
  status?: WishlistStatus;
  priority?: WishlistPriority;
}

export interface CreateWishlistRequest {
  name: string;
  priceCents: number;
  plannedInstallments?: number;
  priority?: WishlistPriority;
  targetMonth?: string | null;
  url?: string | null;
  notes?: string | null;
}

export interface UpdateWishlistRequest {
  name?: string;
  priceCents?: number;
  plannedInstallments?: number;
  priority?: WishlistPriority;
  status?: WishlistStatus;
  targetMonth?: string | null;
  url?: string | null;
  notes?: string | null;
}

export interface PurchaseWishlistRequest {
  purchasedTransactionId?: string | null;
}

// --- Unified Calendar (Fase 2) ---
export interface CalendarTransactionEventDto {
  kind: 'TRANSACTION';
  id: string;
  date: string;
  type: TransactionType;
  status: TransactionStatus;
  description: string;
  amountCents: number | null;
  paymentMethod: PaymentMethod;
  category: CategorySummaryDto;
  account: AccountSummaryDto | null;
  creditCard: CreditCardSummaryDto | null;
  isRecurrent: boolean;
  installmentNumber: number | null;
  totalInstallments: number | null;
}

export interface CalendarStatementDueEventDto {
  kind: 'STATEMENT_DUE';
  id: string;
  statementId: string;
  creditCardId: string;
  cardName: string;
  date: string;
  closingOn: string;
  status: StatementStatus;
  totalAmountCents: number;
  itemsCount: number;
}

export interface CalendarStatementClosingEventDto {
  kind: 'STATEMENT_CLOSING';
  id: string;
  statementId: string;
  creditCardId: string;
  cardName: string;
  date: string;
  dueOn: string;
  status: StatementStatus;
  totalAmountCents: number;
  itemsCount: number;
}

export type CalendarEventDto =
  | CalendarTransactionEventDto
  | CalendarStatementDueEventDto
  | CalendarStatementClosingEventDto;

export interface CalendarDayDto {
  date: string;
  incomeTotalCents: number;
  expenseTotalCents: number;
  hasPending: boolean;
  hasUndefinedAmount: boolean;
  events: CalendarEventDto[];
}

export interface CalendarSummaryDto {
  month: string;
  from: string;
  to: string;
  totalEvents: number;
  pendingCount: number;
  undefinedAmountCount: number;
  statementsDueCount: number;
  incomeTotalCents: number;
  expenseTotalCents: number;
}

export interface CalendarResponse {
  summary: CalendarSummaryDto;
  days: CalendarDayDto[];
}
