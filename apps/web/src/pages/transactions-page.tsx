import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Ban,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Hash,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { DateModeToggle } from '@/components/shared/date-mode-toggle';
import { MonthSelector } from '@/components/shared/month-selector';
import {
  PeriodFilter,
  type PeriodFilterValue,
} from '@/components/shared/period-filter';
import {
  ConfirmTransactionModal,
  type ConfirmableTransaction,
} from '@/components/transactions/confirm-transaction-modal';
import {
  TransactionModal,
  type TransactionModalTab,
} from '@/components/transactions/transaction-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ConfirmDialog, EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  MultiSelect,
  type MultiSelectOption,
} from '@/components/ui/multi-select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  useAccounts,
  useCancelTransaction,
  useCategories,
  useCreditCards,
  useDeleteInstallmentGroup,
  useDeleteTransaction,
  useTransactions,
} from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import {
  formatCurrency,
  formatCurrencyCompact,
  formatIsoDate,
  formatIsoDateShort,
  formatYearMonthShort,
  getCurrentYearMonth,
  getEndOfYearMonth,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
} from '@/lib/format';
import { DynamicCategoryIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type {
  DateMode,
  ListTransactionsParams,
  PaymentMethod,
  TransactionDto,
  TransactionStatus,
  TransactionType,
} from '@/types/api';

const TYPE_OPTIONS: readonly MultiSelectOption[] = [
  { value: 'EXPENSE', label: 'Despesa', color: '#e11d48' },
  { value: 'INCOME', label: 'Receita', color: '#059669' },
];

const STATUS_OPTIONS: readonly MultiSelectOption[] = [
  { value: 'CONFIRMED', label: 'Confirmada', color: '#10b981' },
  { value: 'PENDING', label: 'Pendente', color: '#f59e0b' },
  { value: 'CANCELLED', label: 'Cancelada', color: '#71717a' },
];

const PAYMENT_METHOD_OPTIONS: readonly MultiSelectOption[] = (
  ['PIX', 'DEBIT', 'CREDIT', 'CASH', 'BOLETO', 'BANK_TRANSFER', 'OTHER'] as PaymentMethod[]
).map((pm) => ({
  value: pm,
  label: PAYMENT_METHOD_LABELS[pm],
}));

function getStatusBadgeVariant(status: TransactionStatus) {
  if (status === 'CONFIRMED') return 'income';
  if (status === 'PENDING') return 'pending';
  return 'muted';
}

interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export function TransactionsPage() {
  const [searchParams] = useSearchParams();

  const initialMonth = searchParams.get('month') || getCurrentYearMonth();
  const initialStatus = searchParams.get('status') as TransactionStatus | null;

  const [period, setPeriod] = useState<PeriodFilterValue>(() => ({
    mode: 'single',
    month: initialMonth,
    months: [initialMonth],
    from: `${initialMonth}-01`,
    to: getEndOfYearMonth(initialMonth),
  }));
  const [dateMode, setDateMode] = useState<DateMode>('settlement');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Multi-filtros Onda 2
  const [types, setTypes] = useState<TransactionType[]>([]);
  const [statuses, setStatuses] = useState<TransactionStatus[]>(() =>
    initialStatus && ['PENDING', 'CONFIRMED', 'CANCELLED'].includes(initialStatus)
      ? [initialStatus]
      : [],
  );
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [creditCardIds, setCreditCardIds] = useState<string[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [page, setPage] = useState(1);

  // Mobile Bottom Sheets
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [mobileDetailTx, setMobileDetailTx] = useState<TransactionDto | null>(null);

  // Modals state
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalTab, setTxModalTab] = useState<TransactionModalTab>('simple');
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmableTransaction | null>(null);
  const [cancelTarget, setCancelTarget] = useState<TransactionDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TransactionDto | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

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

  const rangeInvalid =
    period.mode === 'range' &&
    Boolean(period.from && period.to && period.from > period.to);

  const queryParams = useMemo<ListTransactionsParams>(() => {
    const base: ListTransactionsParams = {
      dateMode,
      search: debouncedSearch || undefined,
      types: types.length > 0 ? types : undefined,
      statuses: statuses.length > 0 ? statuses : undefined,
      categoryIds: categoryIds.length > 0 ? categoryIds : undefined,
      accountIds: accountIds.length > 0 ? accountIds : undefined,
      creditCardIds: creditCardIds.length > 0 ? creditCardIds : undefined,
      paymentMethods: paymentMethods.length > 0 ? paymentMethods : undefined,
      page,
      pageSize: 20,
    };

    if (period.mode === 'single') {
      base.month = period.month;
    } else if (period.mode === 'multiple') {
      if (period.months.length > 0) {
        base.months = period.months;
      }
    } else if (period.mode === 'range') {
      base.from = period.from || undefined;
      base.to = period.to || undefined;
    }

    return base;
  }, [
    period,
    dateMode,
    debouncedSearch,
    types,
    statuses,
    categoryIds,
    accountIds,
    creditCardIds,
    paymentMethods,
    page,
  ]);

  const transactionsQuery = useTransactions(queryParams, {
    enabled: !rangeInvalid,
  });
  const cancelMutation = useCancelTransaction();
  const deleteMutation = useDeleteTransaction();
  const deleteGroupMutation = useDeleteInstallmentGroup();

  const items = transactionsQuery.data?.data ?? [];
  const meta = transactionsQuery.data?.meta;
  const summary = transactionsQuery.data?.summary;

  const isInitialLoading = transactionsQuery.isPending && !transactionsQuery.data;
  const isUpdating =
    Boolean(transactionsQuery.data) &&
    (transactionsQuery.isPlaceholderData || transactionsQuery.isFetching);

  // Chips removíveis dos filtros ativos
  const activeChips = useMemo<FilterChip[]>(() => {
    const chips: FilterChip[] = [];

    if (debouncedSearch) {
      chips.push({
        key: 'search',
        label: `Busca: "${debouncedSearch}"`,
        onRemove: () => {
          setSearchInput('');
          setDebouncedSearch('');
          setPage(1);
        },
      });
    }

    for (const t of types) {
      chips.push({
        key: `type-${t}`,
        label: `Tipo: ${TRANSACTION_TYPE_LABELS[t]}`,
        onRemove: () => {
          setTypes((prev) => prev.filter((item) => item !== t));
          setPage(1);
        },
      });
    }

    for (const s of statuses) {
      chips.push({
        key: `status-${s}`,
        label: `Status: ${TRANSACTION_STATUS_LABELS[s]}`,
        onRemove: () => {
          setStatuses((prev) => prev.filter((item) => item !== s));
          setPage(1);
        },
      });
    }

    for (const id of categoryIds) {
      const cat = categories.find((c) => c.id === id);
      chips.push({
        key: `cat-${id}`,
        label: `Categoria: ${cat?.name ?? 'Selecionada'}`,
        onRemove: () => {
          setCategoryIds((prev) => prev.filter((item) => item !== id));
          setPage(1);
        },
      });
    }

    for (const id of accountIds) {
      const acc = accounts.find((a) => a.id === id);
      chips.push({
        key: `acc-${id}`,
        label: `Conta: ${acc?.name ?? 'Selecionada'}`,
        onRemove: () => {
          setAccountIds((prev) => prev.filter((item) => item !== id));
          setPage(1);
        },
      });
    }

    for (const id of creditCardIds) {
      const card = cards.find((c) => c.id === id);
      chips.push({
        key: `card-${id}`,
        label: `Cartão: ${card?.name ?? 'Selecionado'}`,
        onRemove: () => {
          setCreditCardIds((prev) => prev.filter((item) => item !== id));
          setPage(1);
        },
      });
    }

    for (const pm of paymentMethods) {
      chips.push({
        key: `pm-${pm}`,
        label: `Pagamento: ${PAYMENT_METHOD_LABELS[pm]}`,
        onRemove: () => {
          setPaymentMethods((prev) => prev.filter((item) => item !== pm));
          setPage(1);
        },
      });
    }

    return chips;
  }, [
    debouncedSearch,
    types,
    statuses,
    categoryIds,
    accountIds,
    creditCardIds,
    paymentMethods,
    categories,
    accounts,
    cards,
  ]);

  const hasNonDefaultPeriod = period.mode !== 'single';
  const hasActiveFilters = activeChips.length > 0 || hasNonDefaultPeriod;
  const mobileFilterBadgeCount =
    types.length +
    statuses.length +
    categoryIds.length +
    accountIds.length +
    creditCardIds.length +
    paymentMethods.length +
    (hasNonDefaultPeriod ? 1 : 0) +
    (dateMode === 'occurred' ? 1 : 0);

  const mobilePeriodSummary = useMemo(() => {
    if (period.mode === 'multiple') {
      if (period.months.length === 0) return 'Todos os meses';
      if (period.months.length === 1) return formatYearMonthShort(period.months[0] ?? '');
      return `${period.months.length} meses`;
    }
    if (period.mode === 'range') {
      return `${formatIsoDateShort(period.from)} – ${formatIsoDateShort(period.to)}`;
    }
    return '';
  }, [period]);

  const resetFilters = () => {
    const current = getCurrentYearMonth();
    setPeriod({
      mode: 'single',
      month: current,
      months: [current],
      from: `${current}-01`,
      to: getEndOfYearMonth(current),
    });
    setDateMode('settlement');
    setSearchInput('');
    setDebouncedSearch('');
    setTypes([]);
    setStatuses([]);
    setCategoryIds([]);
    setAccountIds([]);
    setCreditCardIds([]);
    setPaymentMethods([]);
    setPage(1);
  };

  const handleCancelTransaction = async () => {
    if (!cancelTarget) return;
    try {
      await cancelMutation.mutateAsync(cancelTarget.id);
      toast.success('Movimentação cancelada.');
      setCancelTarget(null);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDeleteSingle = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      toast.success('Movimentação excluída.');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDeleteGroup = async () => {
    if (!deleteTarget?.installmentGroupId) return;
    try {
      await deleteGroupMutation.mutateAsync(deleteTarget.installmentGroupId);
      toast.success('Todas as parcelas do parcelamento foram excluídas.');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Indicador discreto de atualização */}
      <div className="relative h-0.5 w-full overflow-hidden rounded-full bg-transparent -mb-3 md:-mb-4">
        {isUpdating && (
          <div className="progress-indeterminate h-full w-1/3 rounded-full bg-[var(--primary)]" />
        )}
      </div>

      {/* Desktop Header (100% preservado em md+) */}
      <div className="hidden md:flex flex-row items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
              Movimentações
            </h1>
            {isUpdating && (
              <Loader2
                className="h-4 w-4 animate-spin text-[var(--primary)]"
                aria-label="Atualizando movimentações"
              />
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Gerencie receitas, despesas, parcelas no cartão e lançamentos previstos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setEditingTx(null);
              setTxModalTab('installment');
              setTxModalOpen(true);
            }}
          >
            <Layers className="h-4 w-4" />
            Compra Parcelada
          </Button>
          <Button
            onClick={() => {
              setEditingTx(null);
              setTxModalTab('simple');
              setTxModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Nova Movimentação
          </Button>
        </div>
      </div>

      {/* Mobile Compact Filter Bar (md:hidden) */}
      <div className="space-y-2.5 md:hidden">
        <div className="flex items-center gap-2">
          {period.mode === 'single' ? (
            <MonthSelector
              month={period.month}
              onChange={(nextMonth) => {
                setPeriod((prev) => ({ ...prev, month: nextMonth }));
                setPage(1);
              }}
              className="flex-1 justify-between"
            />
          ) : (
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              className="flex h-9 flex-1 items-center justify-between gap-2 rounded-lg border border-[var(--primary)]/50 bg-[var(--primary-soft)]/40 px-3 text-xs font-medium text-[var(--text)] tabular-nums cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Calendar className="h-3.5 w-3.5 text-[var(--primary)]" />
                {mobilePeriodSummary}
              </span>
              <span className="text-[11px] text-[var(--primary)]">Alterar</span>
            </button>
          )}

          <Button
            variant={mobileFilterBadgeCount > 0 ? 'secondary' : 'outline'}
            onClick={() => setMobileFiltersOpen(true)}
            className={cn(
              'h-9 shrink-0',
              mobileFilterBadgeCount > 0 &&
                'border-[var(--primary)]/50 bg-[var(--primary-soft)]/50',
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filtros</span>
            {mobileFilterBadgeCount > 0 && (
              <span className="inline-flex h-4 min-w-[18px] items-center justify-center rounded-full bg-[var(--primary)] px-1.5 text-[10px] font-semibold text-[var(--primary-foreground)] tabular-nums">
                {mobileFilterBadgeCount}
              </span>
            )}
          </Button>
        </div>

        {/* Busca compacta */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <Input
            placeholder="Buscar no extrato..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="h-10 pl-8 pr-8"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Limpar busca"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Chips removíveis horizontais no mobile */}
        {activeChips.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {activeChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
              >
                <span>{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Remover filtro ${chip.label}`}
                  className="rounded-full p-0.5 text-[var(--text-muted)] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className="shrink-0 px-2 py-1 text-[11px] font-medium text-[var(--primary)] cursor-pointer"
            >
              Limpar tudo
            </button>
          </div>
        )}
      </div>

      {/* Desktop Period & Advanced Multi-Filters Card (hidden md:block) */}
      <Card className="hidden md:block">
        <CardContent className="p-4 space-y-3.5">
          {/* Top Row: PeriodFilter + DateModeToggle */}
          <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
            <PeriodFilter
              value={period}
              onChange={(next) => {
                setPeriod(next);
                setPage(1);
              }}
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <DateModeToggle
                value={dateMode}
                onChange={(mode) => {
                  setDateMode(mode);
                  setPage(1);
                }}
              />

              {hasActiveFilters && (
                <Button size="sm" variant="ghost" onClick={resetFilters}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Limpar filtros
                </Button>
              )}
            </div>
          </div>

          {/* Search + Multi-Selects Grid */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
            <div className="relative sm:col-span-2 lg:col-span-2 xl:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                placeholder="Buscar descrição ou notas..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-8"
              />
            </div>

            <MultiSelect
              label="Tipos"
              options={TYPE_OPTIONS}
              selected={types}
              onChange={(next) => {
                setTypes(next as TransactionType[]);
                setPage(1);
              }}
            />

            <MultiSelect
              label="Status"
              options={STATUS_OPTIONS}
              selected={statuses}
              onChange={(next) => {
                setStatuses(next as TransactionStatus[]);
                setPage(1);
              }}
            />

            <MultiSelect
              label="Categorias"
              options={categoryOptions}
              selected={categoryIds}
              onChange={(next) => {
                setCategoryIds(next);
                setPage(1);
              }}
              searchable
              searchPlaceholder="Buscar categoria..."
            />

            <MultiSelect
              label="Contas"
              options={accountOptions}
              selected={accountIds}
              onChange={(next) => {
                setAccountIds(next);
                setPage(1);
              }}
              searchable
              searchPlaceholder="Buscar conta..."
            />

            <MultiSelect
              label="Cartões"
              options={cardOptions}
              selected={creditCardIds}
              onChange={(next) => {
                setCreditCardIds(next);
                setPage(1);
              }}
            />

            <MultiSelect
              label="Pagamento"
              options={PAYMENT_METHOD_OPTIONS}
              selected={paymentMethods}
              onChange={(next) => {
                setPaymentMethods(next as PaymentMethod[]);
                setPage(1);
              }}
              align="right"
            />
          </div>

          {/* Active removable filter chips */}
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-3">
              <span className="mr-1 text-[11px] font-medium text-[var(--text-muted)]">
                Filtros ativos:
              </span>
              {activeChips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  <span>{chip.label}</span>
                  <button
                    type="button"
                    onClick={chip.onRemove}
                    aria-label={`Remover filtro ${chip.label}`}
                    className="rounded-full p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Totalizador Consolidado — Faixa 3 colunas compacta no mobile; 4 cards no desktop */}
      {isInitialLoading ? (
        <>
          <Skeleton className="h-20 w-full rounded-xl md:hidden" />
          <div className="hidden md:grid grid-cols-2 gap-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="p-4 space-y-2.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-6 w-32" />
                <Skeleton className="h-3 w-40" />
              </Card>
            ))}
          </div>
        </>
      ) : summary ? (
        <>
          {/* Mobile Compact 3-Column Strip (~74px) */}
          <Card
            className={cn(
              'md:hidden overflow-hidden transition-opacity duration-200',
              isUpdating ? 'opacity-75' : 'opacity-100',
            )}
          >
            <div className="grid grid-cols-3 divide-x divide-[var(--border)]">
              <div className="px-2.5 py-2.5 text-center">
                <p className="text-[10px] font-medium text-[var(--text-muted)]">Receitas</p>
                <p className="mt-0.5 text-xs font-semibold text-[var(--income)] tabular-nums truncate">
                  {formatCurrencyCompact(summary.incomeTotalCents)}
                </p>
              </div>
              <div className="px-2.5 py-2.5 text-center">
                <p className="text-[10px] font-medium text-[var(--text-muted)]">Despesas</p>
                <p className="mt-0.5 text-xs font-semibold text-[var(--expense)] tabular-nums truncate">
                  {formatCurrencyCompact(summary.expenseTotalCents)}
                </p>
              </div>
              <div className="px-2.5 py-2.5 text-center">
                <p className="text-[10px] font-medium text-[var(--text-muted)]">Saldo</p>
                <p
                  className={cn(
                    'mt-0.5 text-xs font-semibold tabular-nums truncate',
                    summary.netTotalCents >= 0
                      ? 'text-[var(--income)]'
                      : 'text-[var(--expense)]',
                  )}
                >
                  {summary.netTotalCents > 0 ? '+' : ''}
                  {formatCurrencyCompact(summary.netTotalCents)}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-elevated)]/40 px-3 py-1.5 text-[10px] text-[var(--text-muted)] tabular-nums">
              <span>
                {summary.totalCount}{' '}
                {summary.totalCount === 1 ? 'lançamento' : 'lançamentos'} ·{' '}
                {dateMode === 'settlement' ? 'Caixa' : 'Competência'}
              </span>
              <div className="flex items-center gap-1.5">
                {summary.undefinedAmountCount > 0 && (
                  <span className="font-medium text-[var(--pending)]">
                    {summary.undefinedAmountCount} a definir
                  </span>
                )}
                {summary.cancelledCount > 0 && (
                  <span>{summary.cancelledCount} canc.</span>
                )}
              </div>
            </div>
          </Card>

          {/* Desktop 4 Summary Cards (hidden md:grid) */}
          <div
            className={cn(
              'hidden md:grid grid-cols-2 gap-3 xl:grid-cols-4 transition-opacity duration-200',
              isUpdating ? 'opacity-75' : 'opacity-100',
            )}
          >
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Receitas
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--income-soft)] text-[var(--income)]">
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-2 text-lg font-semibold tracking-tight text-[var(--income)] tabular-nums">
                  {formatCurrency(summary.incomeTotalCents)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                  Conf.: {formatCurrency(summary.incomeConfirmedCents)} · Prev.:{' '}
                  {formatCurrency(summary.incomePendingCents)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Despesas
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--expense-soft)] text-[var(--expense)]">
                    <ArrowDownRight className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-2 text-lg font-semibold tracking-tight text-[var(--expense)] tabular-nums">
                  {formatCurrency(summary.expenseTotalCents)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                  Conf.: {formatCurrency(summary.expenseConfirmedCents)} · Prev.:{' '}
                  {formatCurrency(summary.expensePendingCents)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Saldo do Filtro
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
                    <Scale className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p
                  className={cn(
                    'mt-2 text-lg font-semibold tracking-tight tabular-nums',
                    summary.netTotalCents >= 0
                      ? 'text-[var(--income)]'
                      : 'text-[var(--expense)]',
                  )}
                >
                  {summary.netTotalCents > 0 ? '+' : ''}
                  {formatCurrency(summary.netTotalCents)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Receitas menos despesas do conjunto filtrado
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Lançamentos
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-elevated)] text-[var(--text-secondary)]">
                    <Hash className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-2 text-lg font-semibold tracking-tight text-[var(--text)] tabular-nums">
                  {summary.totalCount}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {summary.undefinedAmountCount > 0 && (
                    <Badge variant="pending" className="tabular-nums">
                      {summary.undefinedAmountCount} a definir
                    </Badge>
                  )}
                  {summary.cancelledCount > 0 && (
                    <Badge variant="muted" className="tabular-nums">
                      {summary.cancelledCount}{' '}
                      {summary.cancelledCount === 1 ? 'cancelado' : 'cancelados'}
                    </Badge>
                  )}
                  {summary.undefinedAmountCount === 0 && summary.cancelledCount === 0 && (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Total encontrado no filtro
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      {/* Listing */}
      {isInitialLoading ? (
        <Card className="p-4 space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRight className="h-5 w-5" />}
          title="Nenhuma movimentação encontrada"
          description={
            hasActiveFilters
              ? 'Tente ajustar ou limpar os filtros selecionados.'
              : 'Comece registrando sua primeira movimentação ou compra parcelada neste período.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Limpar filtros
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => {
                  setEditingTx(null);
                  setTxModalTab('simple');
                  setTxModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Nova Movimentação
              </Button>
            )
          }
        />
      ) : (
        <div
          className={cn(
            'space-y-4 transition-opacity duration-200',
            isUpdating ? 'opacity-75' : 'opacity-100',
          )}
        >
          {/* Desktop Table (100% preservada em md+) */}
          <Card className="hidden md:block overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>
                    {dateMode === 'settlement' ? 'Caixa / Competência' : 'Competência / Caixa'}
                  </TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Origem / Pagamento</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((tx) => {
                  const primaryDate =
                    dateMode === 'settlement' ? tx.settlementOn : tx.occurredOn;
                  const secondaryDate =
                    dateMode === 'settlement' ? tx.occurredOn : tx.settlementOn;
                  const datesDiffer = tx.settlementOn !== tx.occurredOn;

                  return (
                    <TableRow
                      key={tx.id}
                      className={cn(tx.status === 'CANCELLED' && 'opacity-60')}
                    >
                      <TableCell className="tabular-nums whitespace-nowrap">
                        <div className="text-xs font-medium text-[var(--text)]">
                          {formatIsoDate(primaryDate)}
                        </div>
                        {datesDiffer && (
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {dateMode === 'settlement' ? 'Comp.: ' : 'Caixa: '}
                            {formatIsoDate(secondaryDate)}
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="max-w-[260px]">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'truncate font-medium text-[var(--text)]',
                              tx.status === 'CANCELLED' && 'line-through',
                            )}
                          >
                            {tx.description}
                          </span>
                          {tx.installmentNumber && tx.totalInstallments && (
                            <Badge variant="default" className="tabular-nums">
                              {tx.installmentNumber}/{tx.totalInstallments}
                            </Badge>
                          )}
                        </div>
                        {tx.notes && (
                          <p className="truncate text-[11px] text-[var(--text-muted)] mt-0.5">
                            {tx.notes}
                          </p>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white"
                            style={{ backgroundColor: tx.category.color || '#6366F1' }}
                          >
                            <DynamicCategoryIcon
                              name={tx.category.icon}
                              className="h-3.5 w-3.5"
                            />
                          </span>
                          <span className="text-xs text-[var(--text-secondary)]">
                            {tx.category.name}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="text-xs text-[var(--text)]">
                          {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {tx.creditCard
                            ? `${tx.creditCard.name}${tx.creditCard.lastFourDigits ? ` ••${tx.creditCard.lastFourDigits}` : ''}`
                            : tx.account
                              ? tx.account.name
                              : 'Sem conta'}
                        </div>
                      </TableCell>

                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(tx.status)}>
                          {TRANSACTION_STATUS_LABELS[tx.status]}
                        </Badge>
                      </TableCell>

                      <TableCell className="text-right whitespace-nowrap">
                        {tx.amountCents === null ? (
                          <Badge variant="pending">A definir</Badge>
                        ) : (
                          <span
                            className={cn(
                              'text-sm font-semibold tabular-nums',
                              tx.status === 'CANCELLED'
                                ? 'text-[var(--text-muted)] line-through'
                                : tx.type === 'INCOME'
                                  ? 'text-[var(--income)]'
                                  : 'text-[var(--expense)]',
                            )}
                          >
                            {tx.type === 'INCOME' ? '+' : '-'}{' '}
                            {formatCurrency(tx.amountCents)}
                          </span>
                        )}
                      </TableCell>

                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {tx.status === 'PENDING' && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Confirmar lançamento"
                              aria-label="Confirmar lançamento"
                              className="h-8 w-8 text-[var(--income)] hover:bg-[var(--income-soft)] hover:text-[var(--income)]"
                              onClick={() => setConfirmTarget(tx)}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </Button>
                          )}

                          <Button
                            size="icon"
                            variant="ghost"
                            title="Editar"
                            aria-label="Editar movimentação"
                            className="h-8 w-8"
                            onClick={() => {
                              setEditingTx(tx);
                              setTxModalOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>

                          {tx.status !== 'CANCELLED' && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Cancelar movimentação"
                              aria-label="Cancelar movimentação"
                              className="h-8 w-8 text-[var(--pending)] hover:bg-[var(--pending-soft)] hover:text-[var(--pending)]"
                              onClick={() => setCancelTarget(tx)}
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </Button>
                          )}

                          <Button
                            size="icon"
                            variant="ghost"
                            title="Excluir"
                            aria-label="Excluir movimentação"
                            className="h-8 w-8 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                            onClick={() => setDeleteTarget(tx)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>

              {/* Rodapé Consolidado da Tabela */}
              {summary && (
                <tfoot className="border-t border-[var(--border)] bg-[var(--surface-elevated)]/50">
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-3 text-xs text-[var(--text-muted)] tabular-nums"
                    >
                      Total consolidado ({summary.totalCount}{' '}
                      {summary.totalCount === 1 ? 'lançamento' : 'lançamentos'} no filtro) ·{' '}
                      <span className="text-[var(--income)] font-medium">
                        +{formatCurrency(summary.incomeTotalCents)}
                      </span>{' '}
                      /{' '}
                      <span className="text-[var(--expense)] font-medium">
                        -{formatCurrency(summary.expenseTotalCents)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-medium text-[var(--text-muted)]">
                      Saldo:
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span
                        className={cn(
                          'text-sm font-semibold tabular-nums',
                          summary.netTotalCents >= 0
                            ? 'text-[var(--income)]'
                            : 'text-[var(--expense)]',
                        )}
                      >
                        {summary.netTotalCents > 0 ? '+' : ''}
                        {formatCurrency(summary.netTotalCents)}
                      </span>
                    </td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              )}
            </Table>
          </Card>

          {/* Mobile Bank-Statement List (estilo Nubank/Inter — divisores finos, toque abre Bottom Sheet) */}
          <Card className="md:hidden overflow-hidden divide-y divide-[var(--border)]">
            {items.map((tx) => {
              const displayDate =
                dateMode === 'settlement' ? tx.settlementOn : tx.occurredOn;

              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => setMobileDetailTx(tx)}
                  className={cn(
                    'flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors active:bg-[var(--surface-elevated)] cursor-pointer',
                    tx.status === 'CANCELLED' && 'opacity-55',
                  )}
                >
                  {/* Avatar circular com ícone + cor */}
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: tx.category.color || '#6366F1' }}
                  >
                    <DynamicCategoryIcon
                      name={tx.category.icon}
                      className="h-4 w-4"
                    />
                  </span>

                  {/* Centro: Descrição + sublinha compacta */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p
                        className={cn(
                          'truncate text-sm font-medium text-[var(--text)]',
                          tx.status === 'CANCELLED' && 'line-through',
                        )}
                      >
                        {tx.description}
                      </p>
                      {tx.installmentNumber && tx.totalInstallments && (
                        <span className="shrink-0 rounded bg-[var(--primary-soft)] px-1.5 py-0.2 text-[10px] font-semibold text-[var(--primary)] tabular-nums">
                          {tx.installmentNumber}/{tx.totalInstallments}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span>{formatIsoDateShort(displayDate)}</span>
                      <span>·</span>
                      <span className="truncate">
                        {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                      </span>
                      {tx.status === 'PENDING' && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-[var(--pending)]">
                            Pendente
                          </span>
                        </>
                      )}
                      {tx.status === 'CANCELLED' && (
                        <>
                          <span>·</span>
                          <span>Cancelada</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Direita: Valor colorido + seta discreta */}
                  <div className="flex items-center gap-1 shrink-0">
                    {tx.amountCents === null ? (
                      <Badge variant="pending">A definir</Badge>
                    ) : (
                      <span
                        className={cn(
                          'text-sm font-semibold tabular-nums whitespace-nowrap',
                          tx.status === 'CANCELLED'
                            ? 'text-[var(--text-muted)] line-through'
                            : tx.type === 'INCOME'
                              ? 'text-[var(--income)]'
                              : 'text-[var(--expense)]',
                        )}
                      >
                        {tx.type === 'INCOME' ? '+' : '-'}
                        {formatCurrency(tx.amountCents)}
                      </span>
                    )}
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]/60" />
                  </div>
                </button>
              );
            })}
          </Card>

          {/* Pagination */}
          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 sm:px-4 sm:py-3 text-xs">
              <span className="text-[var(--text-muted)] tabular-nums">
                Pág. <strong className="text-[var(--text)]">{meta.page}</strong>/
                <strong className="text-[var(--text)]">{meta.totalPages}</strong>{' '}
                <span className="hidden sm:inline">
                  · {meta.total} {meta.total === 1 ? 'registro' : 'registros'}
                </span>
              </span>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Anterior
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Próxima
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mobile Bottom Sheet de Filtros */}
      <Dialog
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title="Filtros do Extrato"
        description="Combine período, regime e filtros múltiplos"
        size="md"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                resetFilters();
                setMobileFiltersOpen(false);
              }}
            >
              Limpar
            </Button>
            <Button onClick={() => setMobileFiltersOpen(false)}>Aplicar</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Período
            </span>
            <PeriodFilter
              value={period}
              onChange={(next) => {
                setPeriod(next);
                setPage(1);
              }}
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Regime de visualização
            </span>
            <DateModeToggle
              value={dateMode}
              onChange={(mode) => {
                setDateMode(mode);
                setPage(1);
              }}
              className="w-full grid grid-cols-2"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Refinar lançamentos
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <MultiSelect
                label="Tipos"
                options={TYPE_OPTIONS}
                selected={types}
                onChange={(next) => {
                  setTypes(next as TransactionType[]);
                  setPage(1);
                }}
              />
              <MultiSelect
                label="Status"
                options={STATUS_OPTIONS}
                selected={statuses}
                onChange={(next) => {
                  setStatuses(next as TransactionStatus[]);
                  setPage(1);
                }}
                align="right"
              />
              <MultiSelect
                label="Categorias"
                options={categoryOptions}
                selected={categoryIds}
                onChange={(next) => {
                  setCategoryIds(next);
                  setPage(1);
                }}
                searchable
                searchPlaceholder="Buscar categoria..."
              />
              <MultiSelect
                label="Contas"
                options={accountOptions}
                selected={accountIds}
                onChange={(next) => {
                  setAccountIds(next);
                  setPage(1);
                }}
                searchable
                searchPlaceholder="Buscar conta..."
                align="right"
              />
              <MultiSelect
                label="Cartões"
                options={cardOptions}
                selected={creditCardIds}
                onChange={(next) => {
                  setCreditCardIds(next);
                  setPage(1);
                }}
              />
              <MultiSelect
                label="Pagamento"
                options={PAYMENT_METHOD_OPTIONS}
                selected={paymentMethods}
                onChange={(next) => {
                  setPaymentMethods(next as PaymentMethod[]);
                  setPage(1);
                }}
                align="right"
              />
            </div>
          </div>
        </div>
      </Dialog>

      {/* Mobile Bottom Sheet de Detalhes & Ações da Transação */}
      <Dialog
        open={Boolean(mobileDetailTx)}
        onClose={() => setMobileDetailTx(null)}
        title={mobileDetailTx?.description ?? 'Detalhes da Movimentação'}
        description={
          mobileDetailTx
            ? `${mobileDetailTx.category.name} · ${PAYMENT_METHOD_LABELS[mobileDetailTx.paymentMethod]}`
            : undefined
        }
        size="sm"
      >
        {mobileDetailTx && (
          <div className="space-y-4">
            {/* Value & Status */}
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-3.5">
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Valor</p>
                {mobileDetailTx.amountCents === null ? (
                  <div className="mt-1">
                    <Badge variant="pending">A definir</Badge>
                  </div>
                ) : (
                  <p
                    className={cn(
                      'text-xl font-bold tabular-nums',
                      mobileDetailTx.type === 'INCOME'
                        ? 'text-[var(--income)]'
                        : 'text-[var(--expense)]',
                    )}
                  >
                    {mobileDetailTx.type === 'INCOME' ? '+' : '-'}{' '}
                    {formatCurrency(mobileDetailTx.amountCents)}
                  </p>
                )}
              </div>
              <Badge variant={getStatusBadgeVariant(mobileDetailTx.status)}>
                {TRANSACTION_STATUS_LABELS[mobileDetailTx.status]}
              </Badge>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <p className="text-[10px] text-[var(--text-muted)]">Caixa (Liquidação)</p>
                <p className="mt-0.5 font-medium text-[var(--text)]">
                  {formatIsoDate(mobileDetailTx.settlementOn)}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <p className="text-[10px] text-[var(--text-muted)]">Competência</p>
                <p className="mt-0.5 font-medium text-[var(--text)]">
                  {formatIsoDate(mobileDetailTx.occurredOn)}
                </p>
              </div>
              {(mobileDetailTx.creditCard || mobileDetailTx.account) && (
                <div className="col-span-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <p className="text-[10px] text-[var(--text-muted)]">
                    {mobileDetailTx.creditCard ? 'Cartão de Crédito' : 'Conta'}
                  </p>
                  <p className="mt-0.5 font-medium text-[var(--text)]">
                    {mobileDetailTx.creditCard
                      ? `${mobileDetailTx.creditCard.name}${mobileDetailTx.creditCard.lastFourDigits ? ` •••• ${mobileDetailTx.creditCard.lastFourDigits}` : ''}`
                      : mobileDetailTx.account?.name}
                    {mobileDetailTx.installmentNumber &&
                      mobileDetailTx.totalInstallments &&
                      ` · Parcela ${mobileDetailTx.installmentNumber}/${mobileDetailTx.totalInstallments}`}
                  </p>
                </div>
              )}
            </div>

            {mobileDetailTx.notes && (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs">
                <p className="text-[10px] text-[var(--text-muted)]">Observações</p>
                <p className="mt-0.5 text-[var(--text-secondary)]">
                  {mobileDetailTx.notes}
                </p>
              </div>
            )}

            {/* Ergonomic Touch Action Buttons */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              {mobileDetailTx.status === 'PENDING' && (
                <Button
                  className="col-span-2 h-11"
                  onClick={() => {
                    const target = mobileDetailTx;
                    setMobileDetailTx(null);
                    setConfirmTarget(target);
                  }}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmar Lançamento
                </Button>
              )}

              <Button
                variant="secondary"
                className="h-10"
                onClick={() => {
                  const target = mobileDetailTx;
                  setMobileDetailTx(null);
                  setEditingTx(target);
                  setTxModalOpen(true);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Editar
              </Button>

              {mobileDetailTx.status !== 'CANCELLED' ? (
                <Button
                  variant="outline"
                  className="h-10 text-[var(--pending)] border-[var(--pending)]/30"
                  onClick={() => {
                    const target = mobileDetailTx;
                    setMobileDetailTx(null);
                    setCancelTarget(target);
                  }}
                >
                  <Ban className="h-3.5 w-3.5" />
                  Cancelar
                </Button>
              ) : (
                <Button
                  variant="danger"
                  className="h-10"
                  onClick={() => {
                    const target = mobileDetailTx;
                    setMobileDetailTx(null);
                    setDeleteTarget(target);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Excluir
                </Button>
              )}

              {mobileDetailTx.status !== 'CANCELLED' && (
                <Button
                  variant="ghost"
                  className="col-span-2 h-10 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                  onClick={() => {
                    const target = mobileDetailTx;
                    setMobileDetailTx(null);
                    setDeleteTarget(target);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Excluir movimentação
                </Button>
              )}
            </div>
          </div>
        )}
      </Dialog>

      {/* Modals */}
      <TransactionModal
        open={txModalOpen}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        transaction={editingTx}
        initialTab={txModalTab}
      />

      <ConfirmTransactionModal
        transaction={confirmTarget}
        onClose={() => setConfirmTarget(null)}
      />

      {/* Cancel confirmation */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => void handleCancelTransaction()}
        title="Cancelar Movimentação"
        description={`Deseja marcar "${cancelTarget?.description ?? ''}" como cancelada? Ela deixará de compor os totais do mês e da fatura.`}
        confirmLabel="Cancelar lançamento"
        variant="primary"
        isLoading={cancelMutation.isPending}
      />

      {/* Delete confirmation — differentiates installment vs single */}
      {deleteTarget?.installmentGroupId ? (
        <Dialog
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title="Excluir Parcelamento"
          description="Este lançamento faz parte de uma compra parcelada no cartão de crédito."
          size="sm"
          footer={
            <Button
              variant="ghost"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending || deleteGroupMutation.isPending}
            >
              Fechar
            </Button>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">
              Escolha como deseja excluir{' '}
              <strong className="text-[var(--text)]">
                {deleteTarget.description} ({deleteTarget.installmentNumber}/
                {deleteTarget.totalInstallments})
              </strong>
              :
            </p>

            <div className="grid grid-cols-1 gap-2.5 pt-1">
              <Button
                variant="outline"
                className="justify-start h-auto py-3 px-4 text-left"
                isLoading={deleteMutation.isPending}
                disabled={deleteGroupMutation.isPending}
                onClick={() => void handleDeleteSingle()}
              >
                <div>
                  <p className="text-xs font-semibold text-[var(--text)]">
                    Excluir apenas esta parcela ({deleteTarget.installmentNumber}/
                    {deleteTarget.totalInstallments})
                  </p>
                  <p className="text-[11px] font-normal text-[var(--text-muted)]">
                    As demais parcelas permanecerão nas respectivas faturas.
                  </p>
                </div>
              </Button>

              <Button
                variant="danger"
                className="justify-start h-auto py-3 px-4 text-left"
                isLoading={deleteGroupMutation.isPending}
                disabled={deleteMutation.isPending}
                onClick={() => void handleDeleteGroup()}
              >
                <div>
                  <p className="text-xs font-semibold text-white">
                    Excluir todo o parcelamento ({deleteTarget.totalInstallments} parcelas)
                  </p>
                  <p className="text-[11px] font-normal text-white/80">
                    Remove atomicamente todas as parcelas ativas desta compra.
                  </p>
                </div>
              </Button>
            </div>
          </div>
        </Dialog>
      ) : (
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => void handleDeleteSingle()}
          title="Excluir Movimentação"
          description={`Tem certeza que deseja excluir "${deleteTarget?.description ?? ''}"? Esta ação não pode ser desfeita na interface.`}
          confirmLabel="Excluir"
          isLoading={deleteMutation.isPending}
        />
      )}
    </div>
  );
}
