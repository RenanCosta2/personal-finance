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
