import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Landmark,
  Loader2,
  PieChart as PieChartIcon,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DateModeToggle } from '@/components/shared/date-mode-toggle';
import { MonthSelector } from '@/components/shared/month-selector';
import {
  ConfirmTransactionModal,
  type ConfirmableTransaction,
} from '@/components/transactions/confirm-transaction-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import {
  MultiSelect,
  type MultiSelectOption,
} from '@/components/ui/multi-select';
import { Skeleton } from '@/components/ui/skeleton';
import { useTheme } from '@/contexts/theme-context';
import {
  useAccounts,
  useCategories,
  useCreditCards,
  useDashboardCashflow,
  useDashboardSummary,
} from '@/hooks/use-finance-queries';
import {
  formatCurrency,
  formatCurrencyCompact,
  formatIsoDate,
  formatYearMonthShort,
  getCurrentYearMonth,
  PAYMENT_METHOD_LABELS,
  shiftYearMonth,
  STATEMENT_STATUS_LABELS,
  TRANSACTION_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
} from '@/lib/format';
import { DynamicCategoryIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type {
  DashboardFilters,
  DashboardTransactionStatus,
  DateMode,
  PaymentMethod,
  StatementStatus,
  TransactionType,
} from '@/types/api';

const DASHBOARD_TYPE_OPTIONS: readonly MultiSelectOption[] = [
  { value: 'EXPENSE', label: 'Despesa', color: '#e11d48' },
  { value: 'INCOME', label: 'Receita', color: '#059669' },
];

const DASHBOARD_STATUS_OPTIONS: readonly MultiSelectOption[] = [
  { value: 'CONFIRMED', label: 'Confirmada', color: '#10b981' },
  { value: 'PENDING', label: 'Pendente', color: '#f59e0b' },
];

const DASHBOARD_PAYMENT_OPTIONS: readonly MultiSelectOption[] = (
  ['PIX', 'DEBIT', 'CREDIT', 'CASH', 'BOLETO', 'BANK_TRANSFER', 'OTHER'] as PaymentMethod[]
).map((pm) => ({
  value: pm,
  label: PAYMENT_METHOD_LABELS[pm],
}));

function getStatementBadgeVariant(status: StatementStatus) {
  if (status === 'PAID') return 'income';
  if (status === 'CLOSED') return 'pending';
  return 'info';
}

function formatChartDataLabel(value: unknown): string {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num === 0) return '';
  return formatCurrencyCompact(num);
}

interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export function DashboardPage() {
  const { theme } = useTheme();
  const [month, setMonth] = useState<string>(getCurrentYearMonth);
  const [dateMode, setDateMode] = useState<DateMode>('settlement');
  const [confirmTarget, setConfirmTarget] = useState<ConfirmableTransaction | null>(null);

  // Filtros opcionais do Dashboard (recolhidos por padrão — visão geral completa)
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [creditCardIds, setCreditCardIds] = useState<string[]>([]);
  const [types, setTypes] = useState<TransactionType[]>([]);
  const [statuses, setStatuses] = useState<DashboardTransactionStatus[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);

  const categoriesQuery = useCategories();
  const accountsQuery = useAccounts(true);
  const cardsQuery = useCreditCards(true);

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);
  const cards = useMemo(() => cardsQuery.data ?? [], [cardsQuery.data]);

  const categoryOptions = useMemo<MultiSelectOption[]>(
    () =>
      categories.map((c) => ({
        value: c.id,
        label: c.name,
        color: c.color,
        icon: c.icon,
      })),
    [categories],
  );

  const accountOptions = useMemo<MultiSelectOption[]>(
    () =>
      accounts.map((a) => ({
        value: a.id,
        label: a.isArchived ? `${a.name} (arquivada)` : a.name,
        color: a.color ?? '#6366F1',
      })),
    [accounts],
  );

  const cardOptions = useMemo<MultiSelectOption[]>(
    () =>
      cards.map((c) => ({
        value: c.id,
        label: c.lastFourDigits ? `${c.name} ••${c.lastFourDigits}` : c.name,
      })),
    [cards],
  );

  const dashboardFilters = useMemo<DashboardFilters>(
    () => ({
      categoryIds,
      accountIds,
      creditCardIds,
      types,
      statuses,
      paymentMethods,
    }),
    [categoryIds, accountIds, creditCardIds, types, statuses, paymentMethods],
  );

  const activeChips = useMemo<FilterChip[]>(() => {
    const chips: FilterChip[] = [];

    for (const id of categoryIds) {
      const cat = categories.find((c) => c.id === id);
      chips.push({
        key: `cat-${id}`,
        label: `Categoria: ${cat?.name ?? 'Selecionada'}`,
        onRemove: () => setCategoryIds((prev) => prev.filter((item) => item !== id)),
      });
    }
    for (const id of accountIds) {
      const acc = accounts.find((a) => a.id === id);
      chips.push({
        key: `acc-${id}`,
        label: `Conta: ${acc?.name ?? 'Selecionada'}`,
        onRemove: () => setAccountIds((prev) => prev.filter((item) => item !== id)),
      });
    }
    for (const id of creditCardIds) {
      const card = cards.find((c) => c.id === id);
      chips.push({
        key: `card-${id}`,
        label: `Cartão: ${card?.name ?? 'Selecionado'}`,
        onRemove: () => setCreditCardIds((prev) => prev.filter((item) => item !== id)),
      });
    }
    for (const t of types) {
      chips.push({
        key: `type-${t}`,
        label: `Tipo: ${TRANSACTION_TYPE_LABELS[t]}`,
        onRemove: () => setTypes((prev) => prev.filter((item) => item !== t)),
      });
    }
    for (const s of statuses) {
      chips.push({
        key: `status-${s}`,
        label: `Status: ${TRANSACTION_STATUS_LABELS[s]}`,
        onRemove: () => setStatuses((prev) => prev.filter((item) => item !== s)),
      });
    }
    for (const pm of paymentMethods) {
      chips.push({
        key: `pm-${pm}`,
        label: `Pagamento: ${PAYMENT_METHOD_LABELS[pm]}`,
        onRemove: () => setPaymentMethods((prev) => prev.filter((item) => item !== pm)),
      });
    }

    return chips;
  }, [
    categoryIds,
    accountIds,
    creditCardIds,
    types,
    statuses,
    paymentMethods,
    categories,
    accounts,
    cards,
  ]);

  const activeFilterCount = activeChips.length;

  const clearAllFilters = () => {
    setCategoryIds([]);
    setAccountIds([]);
    setCreditCardIds([]);
    setTypes([]);
    setStatuses([]);
    setPaymentMethods([]);
  };

  const cashflowEndMonth = useMemo(() => shiftYearMonth(month, 3), [month]);
  const selectedMonthLabel = useMemo(() => formatYearMonthShort(month), [month]);

  const summaryQuery = useDashboardSummary(month, dateMode, dashboardFilters);
  const cashflowQuery = useDashboardCashflow(7, cashflowEndMonth, dateMode, dashboardFilters);

  const summary = summaryQuery.data;
  const isInitialSummaryLoading = summaryQuery.isPending && !summary;
  const isSummaryUpdating =
    Boolean(summary) && (summaryQuery.isPlaceholderData || summaryQuery.isFetching);

  const isInitialCashflowLoading = cashflowQuery.isPending && !cashflowQuery.data;
  const isCashflowUpdating =
    Boolean(cashflowQuery.data) &&
    (cashflowQuery.isPlaceholderData || cashflowQuery.isFetching);

  const isAnyUpdating = isSummaryUpdating || isCashflowUpdating;

  const cashflowSeries = useMemo(() => {
    const series = cashflowQuery.data?.series ?? [];
    return series.map((point) => ({
      month: point.month,
      monthLabel: formatYearMonthShort(point.month),
      receitasCents: point.incomeConfirmedCents + point.incomePendingCents,
      despesasCents: point.expenseConfirmedCents + point.expensePendingCents,
      saldoCents: point.balanceProjectedCents,
    }));
  }, [cashflowQuery.data]);

  // Cores de gráfico sincronizadas com o tema atual para contraste impecável
  const chartColors = useMemo(
    () => ({
      grid: theme === 'dark' ? '#27272a' : '#e2e8f0',
      axis: theme === 'dark' ? '#a1a1aa' : '#64748b',
      income: theme === 'dark' ? '#34d399' : '#059669',
      expense: theme === 'dark' ? '#fb7185' : '#e11d48',
      balance: theme === 'dark' ? '#818cf8' : '#4f46e5',
    }),
    [theme],
  );

  const firstUndefinedPending = useMemo(() => {
    return summary?.upcomingPending.find((item) => item.amountCents === null) ?? null;
  }, [summary]);

  const closeConfirmModal = useCallback(() => setConfirmTarget(null), []);

  return (
    <div className="space-y-6">
      {/* Indicador discreto de atualização sem saltos de layout */}
      <div className="relative h-0.5 w-full overflow-hidden rounded-full bg-transparent -mb-4">
        {isAnyUpdating && (
          <div className="progress-indeterminate h-full w-1/3 rounded-full bg-[var(--primary)]" />
        )}
      </div>

      {/* Header & Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
              Dashboard Mensal
            </h1>
            {isAnyUpdating && (
              <Loader2
                className="h-4 w-4 animate-spin text-[var(--primary)]"
                aria-label="Atualizando dados"
              />
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {dateMode === 'settlement'
              ? 'Visão por data de liquidação / vencimento da fatura (Regime de Caixa).'
              : 'Visão por data de ocorrência da compra ou receita (Regime de Competência).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <MonthSelector month={month} onChange={setMonth} />
          <DateModeToggle value={dateMode} onChange={setDateMode} />
          <Button
            variant={filtersOpen || activeFilterCount > 0 ? 'secondary' : 'outline'}
            onClick={() => setFiltersOpen((prev) => !prev)}
            aria-expanded={filtersOpen}
            className={cn(
              activeFilterCount > 0 &&
                'border-[var(--primary)]/50 bg-[var(--primary-soft)]/50 text-[var(--text)]',
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filtros</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex h-4 min-w-[18px] items-center justify-center rounded-full bg-[var(--primary)] px-1.5 text-[10px] font-semibold text-[var(--primary-foreground)] tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </Button>
        </div>
      </div>

      {/* Painel Recolhível de Filtros Opcionais */}
      {filtersOpen && (
        <Card className="page-enter">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Filtrar indicadores, gráficos, faturas e pendências do Dashboard
              </p>
              {activeFilterCount > 0 && (
                <Button size="sm" variant="ghost" onClick={clearAllFilters}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Limpar
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <MultiSelect
                label="Categorias"
                options={categoryOptions}
                selected={categoryIds}
                onChange={setCategoryIds}
                searchable
                searchPlaceholder="Buscar categoria..."
              />
              <MultiSelect
                label="Contas"
                options={accountOptions}
                selected={accountIds}
                onChange={setAccountIds}
                searchable
                searchPlaceholder="Buscar conta..."
              />
              <MultiSelect
                label="Cartões"
                options={cardOptions}
                selected={creditCardIds}
                onChange={setCreditCardIds}
              />
              <MultiSelect
                label="Tipos"
                options={DASHBOARD_TYPE_OPTIONS}
                selected={types}
                onChange={(next) => setTypes(next as TransactionType[])}
              />
              <MultiSelect
                label="Status"
                options={DASHBOARD_STATUS_OPTIONS}
                selected={statuses}
                onChange={(next) => setStatuses(next as DashboardTransactionStatus[])}
              />
              <MultiSelect
                label="Pagamento"
                options={DASHBOARD_PAYMENT_OPTIONS}
                selected={paymentMethods}
                onChange={(next) => setPaymentMethods(next as PaymentMethod[])}
                align="right"
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Barra Discreta de Chips de Filtros Ativos */}
      {activeFilterCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--primary)]/25 bg-[var(--primary-soft)]/40 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold text-[var(--primary)]">
              Visão filtrada:
            </span>
            {activeChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
              >
                <span>{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Remover filtro ${chip.label}`}
                  className="rounded-full p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
          </div>

          <Button size="sm" variant="ghost" onClick={clearAllFilters}>
            <RotateCcw className="h-3.5 w-3.5" />
            Limpar filtros (voltar à visão geral)
          </Button>
        </div>
      )}

      {/* Amber Alert Banner for Undefined Pending Transactions */}
      {summary && summary.totals.undefinedPendingCount > 0 && (
        <div
          role="status"
          className={cn(
            'flex flex-col gap-3 rounded-xl border border-[var(--pending)]/35 bg-[var(--pending-soft)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between transition-opacity duration-200',
            isSummaryUpdating ? 'opacity-75' : 'opacity-100',
          )}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--pending)]" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold text-[var(--text)]">
                {summary.totals.undefinedPendingCount === 1
                  ? '1 lançamento previsto neste mês está com valor a definir.'
                  : `${summary.totals.undefinedPendingCount} lançamentos previstos neste mês estão com valor a definir.`}
              </p>
              <p className="text-[var(--text-secondary)]">
                Lançamentos sem valor não entram nos totais projetados até serem confirmados.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {firstUndefinedPending ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setConfirmTarget(firstUndefinedPending)}
              >
                Confirmar agora
              </Button>
            ) : (
              <Link to={`/transactions?month=${month}&status=PENDING`}>
                <Button size="sm" variant="secondary">
                  Ver pendentes
                </Button>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Patrimônio Acumulado (Net Worth — separado do resultado mensal) */}
      {summary && summary.netWorth !== null ? (
        <Card
          className={cn(
            'border-[var(--primary)]/25 bg-gradient-to-r from-[var(--surface)] via-[var(--surface)] to-[var(--primary-soft)]/30 transition-opacity duration-200',
            isSummaryUpdating ? 'opacity-75' : 'opacity-100',
          )}
        >
          <CardContent className="p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                <Landmark className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Patrimônio Acumulado (Hoje)
                  </span>
                  <Link
                    to="/settings"
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--primary-soft)] transition-colors"
                  >
                    <Settings2 className="h-3 w-3" />
                    Ajustar
                  </Link>
                </div>
                <p
                  className={cn(
                    'text-2xl sm:text-3xl font-bold tracking-tight tabular-nums',
                    summary.netWorth.currentBalanceCents >= 0
                      ? 'text-[var(--text)]'
                      : 'text-[var(--expense)]',
                  )}
                >
                  {formatCurrency(summary.netWorth.currentBalanceCents)}
                </p>
                <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  Base: {formatCurrency(summary.netWorth.initialBalanceCents)} em{' '}
                  {formatIsoDate(summary.netWorth.initialBalanceOn)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-5 border-t border-[var(--border)] pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Confirmado no fim do mês
                </p>
                <p
                  className={cn(
                    'mt-1 text-base font-semibold tabular-nums',
                    summary.netWorth.periodEndConfirmedBalanceCents >= 0
                      ? 'text-[var(--text)]'
                      : 'text-[var(--expense)]',
                  )}
                >
                  {formatCurrency(summary.netWorth.periodEndConfirmedBalanceCents)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Projetado no fim do mês
                </p>
                <p
                  className={cn(
                    'mt-1 text-base font-semibold tabular-nums',
                    summary.netWorth.periodEndProjectedBalanceCents >= 0
                      ? 'text-[var(--primary)]'
                      : 'text-[var(--expense)]',
                  )}
                >
                  {formatCurrency(summary.netWorth.periodEndProjectedBalanceCents)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : summary && summary.netWorth === null ? (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)]">
            <Landmark className="h-4 w-4 shrink-0 text-[var(--primary)]" />
            <span>
              Acompanhe seu patrimônio total acumulado configurando seu saldo inicial.
            </span>
          </div>
          <Link to="/settings" className="shrink-0">
            <Button size="sm" variant="outline">
              Configurar saldo inicial
            </Button>
          </Link>
        </div>
      ) : null}

      {/* KPI Cards */}
      <div
        className={cn(
          'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 transition-opacity duration-200',
          isSummaryUpdating ? 'opacity-75' : 'opacity-100',
        )}
      >
        {isInitialSummaryLoading ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <Card key={idx} className="p-5 space-y-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-7 w-36" />
              <Skeleton className="h-3 w-44" />
            </Card>
          ))
        ) : summary ? (
          <>
            {/* Receitas */}
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Receitas do Mês
                  </span>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--income-soft)] text-[var(--income)]">
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-3 text-2xl font-semibold tracking-tight text-[var(--income)] tabular-nums">
                  {formatCurrency(summary.totals.incomeTotalCents)}
                </p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                  <span>Confirmado: {formatCurrency(summary.totals.incomeConfirmedCents)}</span>
                  <span>Previsto: {formatCurrency(summary.totals.incomePendingCents)}</span>
                </div>
              </CardContent>
            </Card>

            {/* Despesas */}
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Despesas do Mês
                  </span>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--expense-soft)] text-[var(--expense)]">
                    <ArrowDownRight className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-3 text-2xl font-semibold tracking-tight text-[var(--expense)] tabular-nums">
                  {formatCurrency(summary.totals.expenseTotalCents)}
                </p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                  <span>Confirmado: {formatCurrency(summary.totals.expenseConfirmedCents)}</span>
                  <span>Previsto: {formatCurrency(summary.totals.expensePendingCents)}</span>
                </div>
              </CardContent>
            </Card>

            {/* Saldo Confirmado */}
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Saldo Confirmado
                  </span>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-elevated)] text-[var(--text-secondary)]">
                    <Wallet className="h-4 w-4" />
                  </div>
                </div>
                <p
                  className={cn(
                    'mt-3 text-2xl font-semibold tracking-tight tabular-nums',
                    summary.totals.balanceConfirmedCents >= 0
                      ? 'text-[var(--text)]'
                      : 'text-[var(--expense)]',
                  )}
                >
                  {formatCurrency(summary.totals.balanceConfirmedCents)}
                </p>
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Receitas efetivadas menos despesas efetivadas
                </p>
              </CardContent>
            </Card>

            {/* Saldo Projetado */}
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Saldo Projetado
                  </span>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
                    <TrendingUp className="h-4 w-4" />
                  </div>
                </div>
                <p
                  className={cn(
                    'mt-3 text-2xl font-semibold tracking-tight tabular-nums',
                    summary.totals.balanceProjectedCents >= 0
                      ? 'text-[var(--primary)]'
                      : 'text-[var(--expense)]',
                  )}
                >
                  {formatCurrency(summary.totals.balanceProjectedCents)}
                </p>
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Inclui lançamentos previstos com valor definido
                </p>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Fluxo de Caixa (M-3 até M+3) */}
        <Card
          className={cn(
            'xl:col-span-7 transition-opacity duration-200',
            isCashflowUpdating ? 'opacity-75' : 'opacity-100',
          )}
        >
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Fluxo de Caixa</CardTitle>
              <CardDescription>
                3 meses anteriores, mês selecionado e 3 meses futuros
              </CardDescription>
            </div>
            <div className="hidden sm:flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-xs"
                  style={{ backgroundColor: chartColors.income }}
                />
                Receitas
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-xs"
                  style={{ backgroundColor: chartColors.expense }}
                />
                Despesas
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: chartColors.balance }}
                />
                Saldo
              </span>
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            {isInitialCashflowLoading ? (
              <Skeleton className="h-72 w-full" />
            ) : cashflowSeries.length === 0 ? (
              <EmptyState
                title="Sem dados de fluxo de caixa"
                description="Registre receitas, despesas ou recorrências para visualizar o fluxo passado e futuro."
                className="h-72"
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={cashflowSeries}
                    margin={{ top: 28, right: 12, left: 4, bottom: 0 }}
                    barGap={4}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={chartColors.grid}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="monthLabel"
                      axisLine={false}
                      tickLine={false}
                      tick={(props: { x?: number | string; y?: number | string; payload?: { value?: string } }) => {
                        const label = props.payload?.value ?? '';
                        const isSelected = label === selectedMonthLabel;
                        return (
                          <text
                            x={Number(props.x ?? 0)}
                            y={Number(props.y ?? 0) + 12}
                            textAnchor="middle"
                            fontSize={11}
                            fontWeight={isSelected ? 600 : 400}
                            fill={isSelected ? chartColors.balance : chartColors.axis}
                          >
                            {label}
                          </text>
                        );
                      }}
                    />
                    <YAxis
                      tick={{ fill: chartColors.axis, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={68}
                      tickFormatter={(val: number) => formatCurrencyCompact(val)}
                    />
                    <ReferenceLine
                      x={selectedMonthLabel}
                      stroke={chartColors.balance}
                      strokeDasharray="4 4"
                      strokeWidth={1.5}
                      strokeOpacity={0.65}
                    />
                    <Tooltip
                      cursor={{
                        fill:
                          theme === 'dark'
                            ? 'rgba(255,255,255,0.04)'
                            : 'rgba(15,23,42,0.04)',
                      }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const isSelected = label === selectedMonthLabel;
                        return (
                          <div className="rounded-xl border border-[var(--chart-tooltip-border)] bg-[var(--chart-tooltip-bg)] px-3.5 py-2.5 text-xs shadow-[var(--shadow-md)]">
                            <p className="mb-1.5 font-semibold text-[var(--text)]">
                              {label}
                              {isSelected && (
                                <span className="ml-1.5 text-[10px] font-medium text-[var(--primary)]">
                                  (Selecionado)
                                </span>
                              )}
                            </p>
                            <div className="space-y-1 tabular-nums">
                              {payload.map((entry) => (
                                <div
                                  key={String(entry.dataKey)}
                                  className="flex items-center justify-between gap-4"
                                >
                                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                                    <span
                                      className="h-2 w-2 rounded-full"
                                      style={{ backgroundColor: entry.color }}
                                    />
                                    {entry.name}
                                  </span>
                                  <span className="font-medium text-[var(--text)]">
                                    {formatCurrency(Number(entry.value ?? 0))}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="receitasCents"
                      name="Receitas"
                      fill={chartColors.income}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                      animationDuration={280}
                    >
                      <LabelList
                        dataKey="receitasCents"
                        position="top"
                        offset={6}
                        formatter={formatChartDataLabel}
                        style={{
                          fill: chartColors.income,
                          fontSize: 11,
                          fontWeight: 500,
                        }}
                      />
                    </Bar>
                    <Bar
                      dataKey="despesasCents"
                      name="Despesas"
                      fill={chartColors.expense}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                      animationDuration={280}
                    >
                      <LabelList
                        dataKey="despesasCents"
                        position="top"
                        offset={6}
                        formatter={formatChartDataLabel}
                        style={{
                          fill: chartColors.expense,
                          fontSize: 11,
                          fontWeight: 500,
                        }}
                      />
                    </Bar>
                    <Line
                      type="monotone"
                      dataKey="saldoCents"
                      name="Saldo Projetado"
                      stroke={chartColors.balance}
                      strokeWidth={2.25}
                      dot={{ r: 3.5, fill: chartColors.balance, strokeWidth: 0 }}
                      activeDot={{ r: 5 }}
                      animationDuration={280}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Despesas por Categoria */}
        <Card
          className={cn(
            'xl:col-span-5 transition-opacity duration-200',
            isSummaryUpdating ? 'opacity-75' : 'opacity-100',
          )}
        >
          <CardHeader>
            <CardTitle>Despesas por Categoria</CardTitle>
            <CardDescription>
              Distribuição das despesas confirmadas e previstas no mês
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-1">
            {isInitialSummaryLoading ? (
              <Skeleton className="h-72 w-full" />
            ) : !summary || summary.expensesByCategory.length === 0 ? (
              <EmptyState
                icon={<PieChartIcon className="h-5 w-5" />}
                title="Sem despesas categorizadas"
                description={
                  activeFilterCount > 0
                    ? 'Nenhuma despesa corresponde aos filtros aplicados neste período.'
                    : 'Nenhuma despesa com valor definido foi registrada neste período.'
                }
                className="h-72"
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-center">
                <div className="h-52 sm:col-span-5">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={summary.expensesByCategory}
                        dataKey="totalCents"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={76}
                        paddingAngle={2}
                        stroke="none"
                        animationDuration={280}
                      >
                        {summary.expensesByCategory.map((item) => (
                          <Cell
                            key={item.categoryId}
                            fill={item.color || '#6366F1'}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || payload.length === 0) return null;
                          const item = payload[0]?.payload as
                            | { name: string; totalCents: number; percentage: number }
                            | undefined;
                          if (!item) return null;
                          return (
                            <div className="rounded-lg border border-[var(--chart-tooltip-border)] bg-[var(--chart-tooltip-bg)] px-3 py-2 text-xs shadow-[var(--shadow-md)] tabular-nums">
                              <p className="font-semibold text-[var(--text)]">{item.name}</p>
                              <p className="text-[var(--text-secondary)]">
                                {formatCurrency(item.totalCents)} ({item.percentage.toFixed(1)}%)
                              </p>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="sm:col-span-7 space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {summary.expensesByCategory.map((cat) => (
                    <div
                      key={cat.categoryId}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white"
                          style={{ backgroundColor: cat.color || '#6366F1' }}
                        >
                          <DynamicCategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[var(--text)]">
                            {cat.name}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {cat.percentage.toFixed(1)}% · {cat.count}{' '}
                            {cat.count === 1 ? 'item' : 'itens'}
                          </p>
                        </div>
                      </div>
                      <span className="font-semibold text-[var(--text)] tabular-nums shrink-0">
                        {formatCurrency(cat.totalCents)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Widgets: Statements + Upcoming Pending */}
      <div
        className={cn(
          'grid grid-cols-1 gap-6 lg:grid-cols-12 transition-opacity duration-200',
          isSummaryUpdating ? 'opacity-75' : 'opacity-100',
        )}
      >
        {/* Faturas com Vencimento no Mês */}
        <Card className="lg:col-span-5">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Faturas com Vencimento no Mês</CardTitle>
              <CardDescription>Resumo dos cartões de crédito</CardDescription>
            </div>
            <Link
              to="/cards"
              className="text-xs font-medium text-[var(--primary)] hover:underline"
            >
              Ver cartões
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {isInitialSummaryLoading ? (
              Array.from({ length: 2 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))
            ) : !summary || summary.statements.length === 0 ? (
              <EmptyState
                icon={<CreditCard className="h-5 w-5" />}
                title="Nenhuma fatura neste mês"
                description="Compras no cartão com vencimento neste período aparecerão aqui."
              />
            ) : (
              summary.statements.map((st) => (
                <div
                  key={st.statementId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3.5 transition-all duration-150 hover:bg-[var(--surface-elevated)]/60"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-[var(--text)]">
                        {st.cardName}
                      </span>
                      <Badge variant={getStatementBadgeVariant(st.status)}>
                        {STATEMENT_STATUS_LABELS[st.status]}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] tabular-nums">
                      Vence em {formatIsoDate(st.dueOn)} · {st.itemsCount}{' '}
                      {st.itemsCount === 1 ? 'lançamento' : 'lançamentos'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-sm font-semibold text-[var(--text)] tabular-nums">
                      {formatCurrency(st.totalAmountCents)}
                    </span>
                    <Link
                      to={`/cards?cardId=${st.creditCardId}&statementId=${st.statementId}`}
                      aria-label={`Abrir fatura de ${st.cardName}`}
                    >
                      <Button size="icon" variant="outline" className="h-8 w-8">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Próximas Pendências */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Próximas Pendências</CardTitle>
              <CardDescription>
                Lançamentos previstos do mês aguardando confirmação
              </CardDescription>
            </div>
            <Link
              to={`/transactions?month=${month}&status=PENDING`}
              className="text-xs font-medium text-[var(--primary)] hover:underline"
            >
              Ver todas
            </Link>
          </CardHeader>
          <CardContent>
            {isInitialSummaryLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            ) : !summary || summary.upcomingPending.length === 0 ? (
              <EmptyState
                icon={<CalendarClock className="h-5 w-5" />}
                title="Tudo em dia!"
                description="Não há lançamentos pendentes neste período."
              />
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {summary.upcomingPending.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: item.category.color || '#6366F1' }}
                      >
                        <DynamicCategoryIcon
                          name={item.category.icon}
                          className="h-4 w-4"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--text)]">
                          {item.description}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] tabular-nums">
                          {formatIsoDate(item.settlementOn)} · {item.category.name} ·{' '}
                          {PAYMENT_METHOD_LABELS[item.paymentMethod]}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-12 sm:pl-0">
                      {item.amountCents === null ? (
                        <Badge variant="pending">A definir</Badge>
                      ) : (
                        <span
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            item.type === 'INCOME'
                              ? 'text-[var(--income)]'
                              : 'text-[var(--expense)]',
                          )}
                        >
                          {item.type === 'INCOME' ? '+' : '-'}{' '}
                          {formatCurrency(item.amountCents)}
                        </span>
                      )}

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmTarget(item)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--income)]" />
                        Confirmar
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Modal de Confirmação Rápida */}
      <ConfirmTransactionModal
        transaction={confirmTarget}
        onClose={closeConfirmModal}
      />
    </div>
  );
}
