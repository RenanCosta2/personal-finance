import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Loader2,
  Plus,
  Receipt,
  Repeat,
} from 'lucide-react';
import { MonthSelector } from '@/components/shared/month-selector';
import {
  ConfirmTransactionModal,
  type ConfirmableTransaction,
} from '@/components/transactions/confirm-transaction-modal';
import { TransactionModal } from '@/components/transactions/transaction-modal';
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
import { Skeleton } from '@/components/ui/skeleton';
import { calendarQueryOptions, useCalendar } from '@/hooks/use-finance-queries';
import {
  formatCurrency,
  formatCurrencyCompact,
  formatIsoDate,
  formatYearMonth,
  getCurrentYearMonth,
  getTodayIsoDate,
  PAYMENT_METHOD_LABELS,
  STATEMENT_STATUS_LABELS,
  TRANSACTION_STATUS_LABELS,
} from '@/lib/format';
import { DynamicCategoryIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type {
  CalendarDayDto,
  CalendarEventDto,
  StatementStatus,
} from '@/types/api';

const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
const DEFAULT_MOBILE_ITEMS_PER_PAGE = 4;
const MIN_ITEMS_PER_PAGE = 2;
const ESTIMATED_CARD_HEIGHT = 94;
const CARD_GAP = 10;
const LIST_PADDING_Y = 28;
const BASE_FOOTER_HEIGHT = 62;
const PAGINATION_ROW_HEIGHT = 38;
const XL_BREAKPOINT_PX = 1280;

type DayEventTab = 'all' | 'statements' | 'expenses' | 'incomes';

interface CalendarGridCell {
  isoDate: string | null;
  dayNumber: number | null;
}

/**
 * Gera a matriz de células do mês (7 colunas Dom..Sáb) usando exclusivamente
 * aritmética UTC para evitar qualquer desvio de fuso horário local.
 */
function buildMonthGridUtc(yearMonth: string): CalendarGridCell[] {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number.parseInt(yStr ?? '', 10);
  const month = Number.parseInt(mStr ?? '', 10);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return [];

  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ isoDate: null, dayNumber: null });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ isoDate, dayNumber: d });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ isoDate: null, dayNumber: null });
  }
  return cells;
}

function getStatementBadgeVariant(status: StatementStatus) {
  if (status === 'PAID') return 'income';
  if (status === 'CLOSED') return 'pending';
  return 'info';
}

function getEventPillStyle(event: CalendarEventDto): string {
  if (event.kind === 'STATEMENT_DUE') {
    return 'bg-[var(--expense-soft)] text-[var(--expense)] border-[var(--expense)]/25';
  }
  if (event.kind === 'STATEMENT_CLOSING') {
    return 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/25';
  }
  if (event.status === 'PENDING') {
    return 'bg-[var(--pending-soft)] text-[var(--pending)] border-[var(--pending)]/25';
  }
  if (event.type === 'INCOME') {
    return 'bg-[var(--income-soft)] text-[var(--income)] border-[var(--income)]/25';
  }
  return 'bg-[var(--surface-elevated)] text-[var(--text-secondary)] border-[var(--border)]';
}

function getEventDotColor(event: CalendarEventDto): string {
  if (event.kind === 'STATEMENT_DUE') return 'bg-[var(--expense)]';
  if (event.kind === 'STATEMENT_CLOSING') return 'bg-[var(--info)]';
  if (event.status === 'PENDING') return 'bg-[var(--pending)]';
  if (event.type === 'INCOME') return 'bg-[var(--income)]';
  return 'bg-[var(--expense)]/80';
}

function getEventShortLabel(event: CalendarEventDto): string {
  if (event.kind === 'STATEMENT_DUE') {
    return `Fatura ${event.cardName}`;
  }
  if (event.kind === 'STATEMENT_CLOSING') {
    return `Fecha ${event.cardName}`;
  }
  return event.description;
}

export function CalendarPage() {
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [month, setMonth] = useState<string>(getCurrentYearMonth);
  const [selectedDate, setSelectedDate] = useState<string>(() => todayIso);

  const [newEventModalOpen, setNewEventModalOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmableTransaction | null>(null);
  const [activeEventTab, setActiveEventTab] = useState<DayEventTab>('all');
  const [eventsPage, setEventsPage] = useState<number>(1);
  const [panelMetrics, setPanelMetrics] = useState<{
    isDesktopXl: boolean;
    fitNoPagination: number;
    fitWithPagination: number;
  }>({
    isDesktopXl: false,
    fitNoPagination: DEFAULT_MOBILE_ITEMS_PER_PAGE,
    fitWithPagination: DEFAULT_MOBILE_ITEMS_PER_PAGE,
  });

  const panelWrapperRef = useRef<HTMLDivElement | null>(null);
  const panelHeaderRef = useRef<HTMLDivElement | null>(null);
  const eventsListRef = useRef<HTMLDivElement | null>(null);

  const queryClient = useQueryClient();
  const calendarQuery = useCalendar(month);
  const handlePrefetchMonth = useCallback(
    (targetMonth: string) => {
      void queryClient.prefetchQuery(calendarQueryOptions(targetMonth));
    },
    [queryClient],
  );
  const data = calendarQuery.data;
  const isInitialLoading = calendarQuery.isPending && !data;
  const isUpdating =
    Boolean(data) && (calendarQuery.isPlaceholderData || calendarQuery.isFetching);

  const daysByDate = useMemo(() => {
    const map = new Map<string, CalendarDayDto>();
    for (const day of data?.days ?? []) {
      map.set(day.date, day);
    }
    return map;
  }, [data?.days]);

  const gridCells = useMemo(() => buildMonthGridUtc(month), [month]);

  // Mantém a data selecionada dentro do mês ativo
  useEffect(() => {
    if (selectedDate.startsWith(`${month}-`)) return;
    if (todayIso.startsWith(`${month}-`)) {
      setSelectedDate(todayIso);
      return;
    }
    setSelectedDate(`${month}-01`);
  }, [month, selectedDate, todayIso]);

  const selectedDay = daysByDate.get(selectedDate) ?? null;
  const summary = data?.summary;

  const dayEvents = useMemo(() => selectedDay?.events ?? [], [selectedDay]);

  const eventCounts = useMemo(() => {
    let statements = 0;
    let expenses = 0;
    let incomes = 0;
    for (const ev of dayEvents) {
      if (ev.kind === 'STATEMENT_DUE' || ev.kind === 'STATEMENT_CLOSING') {
        statements += 1;
      } else if (ev.type === 'INCOME') {
        incomes += 1;
      } else {
        expenses += 1;
      }
    }
    return {
      all: dayEvents.length,
      statements,
      expenses,
      incomes,
    };
  }, [dayEvents]);

  const availableTabs = useMemo(() => {
    const tabs: Array<{ value: DayEventTab; label: string; count: number }> = [
      { value: 'all', label: 'Todos', count: eventCounts.all },
    ];
    if (eventCounts.statements > 0) {
      tabs.push({ value: 'statements', label: 'Faturas', count: eventCounts.statements });
    }
    if (eventCounts.expenses > 0) {
      tabs.push({ value: 'expenses', label: 'Despesas', count: eventCounts.expenses });
    }
    if (eventCounts.incomes > 0) {
      tabs.push({ value: 'incomes', label: 'Receitas', count: eventCounts.incomes });
    }
    return tabs;
  }, [eventCounts]);

  const distinctTypesCount =
    (eventCounts.statements > 0 ? 1 : 0) +
    (eventCounts.expenses > 0 ? 1 : 0) +
    (eventCounts.incomes > 0 ? 1 : 0);

  const showEventTabs =
    dayEvents.length > 0 && (distinctTypesCount >= 2 || dayEvents.length > 1);

  const filteredEvents = useMemo(() => {
    if (activeEventTab === 'all') return dayEvents;
    if (activeEventTab === 'statements') {
      return dayEvents.filter(
        (ev) => ev.kind === 'STATEMENT_DUE' || ev.kind === 'STATEMENT_CLOSING',
      );
    }
    if (activeEventTab === 'expenses') {
      return dayEvents.filter(
        (ev) => ev.kind === 'TRANSACTION' && ev.type === 'EXPENSE',
      );
    }
    return dayEvents.filter((ev) => ev.kind === 'TRANSACTION' && ev.type === 'INCOME');
  }, [dayEvents, activeEventTab]);

  const hasDayEvents = dayEvents.length > 0;

  // Mede a altura real disponível do painel pareado ao calendário (xl+) via ResizeObserver.
  // Observa wrapper externo + cabeçalho (nunca afetados pela linha de paginação -> zero oscilação).
  useEffect(() => {
    const wrapperEl = panelWrapperRef.current;
    const headerEl = panelHeaderRef.current;
    if (!wrapperEl) return;

    const recompute = () => {
      const isDesktopXl = window.innerWidth >= XL_BREAKPOINT_PX;
      if (!isDesktopXl) {
        setPanelMetrics((prev) =>
          !prev.isDesktopXl &&
          prev.fitNoPagination === DEFAULT_MOBILE_ITEMS_PER_PAGE &&
          prev.fitWithPagination === DEFAULT_MOBILE_ITEMS_PER_PAGE
            ? prev
            : {
                isDesktopXl: false,
                fitNoPagination: DEFAULT_MOBILE_ITEMS_PER_PAGE,
                fitWithPagination: DEFAULT_MOBILE_ITEMS_PER_PAGE,
              },
        );
        return;
      }

      const panelHeight = wrapperEl.clientHeight;
      const headerHeight = headerEl?.offsetHeight ?? 0;
      if (panelHeight <= 0) return;

      // 2px para bordas superior e inferior do Card; rodapé base (botão Novo Evento) está sempre visível
      const usableNoPagination = Math.max(
        0,
        panelHeight - headerHeight - BASE_FOOTER_HEIGHT - LIST_PADDING_Y - 2,
      );
      const usableWithPagination = Math.max(
        0,
        usableNoPagination - PAGINATION_ROW_HEIGHT,
      );

      const fitNoPagination = Math.max(
        MIN_ITEMS_PER_PAGE,
        Math.floor((usableNoPagination + CARD_GAP) / (ESTIMATED_CARD_HEIGHT + CARD_GAP)),
      );
      const fitWithPagination = Math.max(
        MIN_ITEMS_PER_PAGE,
        Math.floor(
          (usableWithPagination + CARD_GAP) / (ESTIMATED_CARD_HEIGHT + CARD_GAP),
        ),
      );

      setPanelMetrics((prev) =>
        prev.isDesktopXl === isDesktopXl &&
        prev.fitNoPagination === fitNoPagination &&
        prev.fitWithPagination === fitWithPagination
          ? prev
          : { isDesktopXl, fitNoPagination, fitWithPagination },
      );
    };

    recompute();

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(recompute) : null;
    observer?.observe(wrapperEl);
    if (headerEl) observer?.observe(headerEl);
    window.addEventListener('resize', recompute);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', recompute);
    };
  }, [showEventTabs, hasDayEvents, month]);

  const itemsPerPage = panelMetrics.isDesktopXl
    ? filteredEvents.length <= panelMetrics.fitNoPagination
      ? panelMetrics.fitNoPagination
      : panelMetrics.fitWithPagination
    : DEFAULT_MOBILE_ITEMS_PER_PAGE;

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / itemsPerPage));
  const safePage = Math.min(eventsPage, totalPages);

  const paginatedEvents = useMemo(() => {
    const start = (safePage - 1) * itemsPerPage;
    return filteredEvents.slice(start, start + itemsPerPage);
  }, [filteredEvents, safePage, itemsPerPage]);

  const rangeStart =
    filteredEvents.length === 0 ? 0 : (safePage - 1) * itemsPerPage + 1;
  const rangeEnd = Math.min(safePage * itemsPerPage, filteredEvents.length);

  // Reseta aba e paginação ao trocar de dia ou mês
  useEffect(() => {
    setActiveEventTab('all');
    setEventsPage(1);
  }, [selectedDate, month]);

  // Se a aba ativa deixar de existir após atualização/exclusão, retorna para 'all'
  useEffect(() => {
    if (
      activeEventTab !== 'all' &&
      !availableTabs.some((tab) => tab.value === activeEventTab)
    ) {
      setActiveEventTab('all');
      setEventsPage(1);
    }
  }, [activeEventTab, availableTabs]);

  // Ajusta página caso o total de páginas diminua
  useEffect(() => {
    if (eventsPage > totalPages) {
      setEventsPage(totalPages);
    }
  }, [eventsPage, totalPages]);

  // Volta o scroll interno ao topo ao trocar de página, aba ou dia
  useEffect(() => {
    eventsListRef.current?.scrollTo({ top: 0 });
  }, [safePage, activeEventTab, selectedDate]);

  const handleSelectEventTab = useCallback((tab: DayEventTab) => {
    setActiveEventTab(tab);
    setEventsPage(1);
  }, []);

  const closeNewEventModal = useCallback(() => setNewEventModalOpen(false), []);
  const closeConfirmModal = useCallback(() => setConfirmTarget(null), []);

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* Indicador discreto de atualização */}
      <div className="relative h-0.5 w-full overflow-hidden rounded-full bg-transparent -mb-3 lg:-mb-4">
        {isUpdating && (
          <div className="progress-indeterminate h-full w-1/3 rounded-full bg-[var(--primary)]" />
        )}
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="hidden lg:block">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
              Calendário Financeiro
            </h1>
            {isUpdating && (
              <Loader2
                className="h-4 w-4 animate-spin text-[var(--primary)]"
                aria-label="Atualizando calendário"
              />
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Visualize vencimentos, recorrências, faturas de cartão e eventos futuros de valor indefinido em um só lugar.
          </p>
        </div>

        <div className="flex w-full items-center justify-between gap-2 lg:w-auto lg:justify-end lg:gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <MonthSelector
              month={month}
              onChange={setMonth}
              onPrefetchMonth={handlePrefetchMonth}
            />
            {isUpdating && (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-[var(--primary)] lg:hidden"
                aria-label="Atualizando calendário"
              />
            )}
          </div>
          <Button
            size="sm"
            className="shrink-0 lg:h-9 lg:px-3.5 lg:text-sm"
            onClick={() => setNewEventModalOpen(true)}
          >
            <Plus className="h-4 w-4" />
            <span className="sm:hidden">Evento</span>
            <span className="hidden sm:inline">Novo Evento</span>
          </Button>
        </div>
      </div>

      {/* Resumo Mensal do Calendário */}
      {isInitialLoading ? (
        <>
          <Skeleton className="h-16 w-full rounded-xl sm:hidden" />
          <div className="hidden sm:grid grid-cols-3 gap-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        </>
      ) : summary ? (
        <>
          {/* Mobile: faixa horizontal compacta em 1 card (economiza ~200px verticais) */}
          <Card
            className={cn(
              'sm:hidden transition-opacity duration-200',
              isUpdating ? 'opacity-75' : 'opacity-100',
            )}
          >
            <CardContent className="p-3">
              <div className="grid grid-cols-3 divide-x divide-[var(--border)] text-center tabular-nums">
                <div className="px-1">
                  <p className="text-[10px] text-[var(--text-muted)]">Receitas</p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-[var(--income)]">
                    {formatCurrencyCompact(summary.incomeTotalCents)}
                  </p>
                </div>
                <div className="px-1">
                  <p className="text-[10px] text-[var(--text-muted)]">Despesas</p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-[var(--expense)]">
                    {formatCurrencyCompact(summary.expenseTotalCents)}
                  </p>
                </div>
                <div className="px-1">
                  <p className="text-[10px] text-[var(--text-muted)]">Pendências</p>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--pending)]">
                    {summary.pendingCount}
                  </p>
                </div>
              </div>
              {(summary.undefinedAmountCount > 0 || summary.statementsDueCount > 0) && (
                <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-[var(--border)]/70 pt-2 text-[10px] text-[var(--text-muted)] tabular-nums">
                  {summary.undefinedAmountCount > 0 && (
                    <span className="text-[var(--pending)] font-medium">
                      {summary.undefinedAmountCount} a definir
                    </span>
                  )}
                  {summary.statementsDueCount > 0 && (
                    <span className="text-[var(--primary)] font-medium">
                      {summary.statementsDueCount}{' '}
                      {summary.statementsDueCount === 1 ? 'fatura vencendo' : 'faturas vencendo'}
                    </span>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Desktop / Tablet: 5 KPIs preservados */}
          <div
            className={cn(
              'hidden sm:grid sm:grid-cols-3 gap-3 lg:grid-cols-5 transition-opacity duration-200',
              isUpdating ? 'opacity-75' : 'opacity-100',
            )}
          >
            <Card>
              <CardContent className="p-3.5">
                <p className="text-[11px] text-[var(--text-muted)]">Receitas do mês</p>
                <p className="mt-1 text-base font-semibold text-[var(--income)] tabular-nums">
                  {formatCurrency(summary.incomeTotalCents)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-3.5">
                <p className="text-[11px] text-[var(--text-muted)]">Despesas do mês</p>
                <p className="mt-1 text-base font-semibold text-[var(--expense)] tabular-nums">
                  {formatCurrency(summary.expenseTotalCents)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-3.5">
                <p className="text-[11px] text-[var(--text-muted)]">Pendências</p>
                <p className="mt-1 text-base font-semibold text-[var(--pending)] tabular-nums">
                  {summary.pendingCount}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-3.5">
                <p className="text-[11px] text-[var(--text-muted)]">Valores a definir</p>
                <p className="mt-1 text-base font-semibold text-[var(--text)] tabular-nums">
                  {summary.undefinedAmountCount}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-3.5">
                <p className="text-[11px] text-[var(--text-muted)]">Faturas vencendo</p>
                <p className="mt-1 text-base font-semibold text-[var(--primary)] tabular-nums">
                  {summary.statementsDueCount}
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      {/* Legenda Visual */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:gap-x-4 sm:gap-y-1.5 text-[10px] sm:text-[11px] text-[var(--text-muted)]">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-[var(--income)]" />
          Receita
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-[var(--expense)]/80" />
          Despesa / Fatura
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-[var(--pending)]" />
          Pendente
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-[var(--info)]" />
          Fechamento
        </span>
      </div>

      {/* Main Split: Calendar Grid + Selected Day Panel */}
      <div
        className={cn(
          'grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-12 items-stretch transition-opacity duration-200',
          isUpdating ? 'opacity-75' : 'opacity-100',
        )}
      >
        {/* Grade Mensal (7 colunas Dom..Sáb) */}
        <Card className="xl:col-span-8 overflow-hidden">
          <CardHeader className="p-3.5 pb-2 sm:p-5 sm:pb-3 flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-sm sm:text-base">{formatYearMonth(month)}</CardTitle>
              <CardDescription className="hidden sm:block">
                Clique em qualquer dia para inspecionar eventos ou criar um lançamento
              </CardDescription>
            </div>
            {!month.startsWith(todayIso.slice(0, 7)) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setMonth(todayIso.slice(0, 7));
                  setSelectedDate(todayIso);
                }}
              >
                Hoje
              </Button>
            )}
          </CardHeader>

          <CardContent className="p-2 sm:p-4 pt-0">
            {/* Weekday headers */}
            <div className="grid grid-cols-7 border-b border-[var(--border)] pb-1.5 sm:pb-2 text-center text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {WEEKDAY_LABELS.map((day) => (
                <div key={day}>{day}</div>
              ))}
            </div>

            {isInitialLoading ? (
              <div className="grid grid-cols-7 gap-1 pt-2">
                {Array.from({ length: 35 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-11 sm:h-24 w-full rounded-lg" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-1 pt-1.5 sm:pt-2">
                {gridCells.map((cell, index) => {
                  if (!cell.isoDate || !cell.dayNumber) {
                    return (
                      <div
                        key={`empty-${index}`}
                        className="h-11 sm:min-h-[92px] sm:h-auto rounded-lg bg-[var(--surface-elevated)]/20"
                      />
                    );
                  }

                  const dayData = daysByDate.get(cell.isoDate);
                  const events = dayData?.events ?? [];
                  const isToday = cell.isoDate === todayIso;
                  const isSelected = cell.isoDate === selectedDate;

                  return (
                    <button
                      key={cell.isoDate}
                      type="button"
                      onClick={() => setSelectedDate(cell.isoDate!)}
                      className={cn(
                        'group relative flex h-11 sm:h-auto sm:min-h-[96px] flex-col items-center sm:items-stretch rounded-lg border p-1 sm:p-1.5 text-center sm:text-left transition-all duration-150 cursor-pointer',
                        isSelected
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)]/50 ring-1 ring-[var(--primary)]'
                          : 'border-[var(--border)]/70 bg-[var(--bg)]/50 hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]/60',
                      )}
                    >
                      {/* Day header */}
                      <div className="flex w-full items-center justify-center sm:justify-between gap-1">
                        <span
                          className={cn(
                            'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums',
                            isToday
                              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold'
                              : isSelected
                                ? 'text-[var(--primary)] font-semibold'
                                : 'text-[var(--text-secondary)]',
                          )}
                        >
                          {cell.dayNumber}
                        </span>

                        {dayData?.hasUndefinedAmount && (
                          <span
                            title="Dia com lançamento de valor a definir"
                            className="absolute right-0.5 top-0.5 sm:static inline-flex h-3.5 w-3.5 sm:h-4 sm:w-4 items-center justify-center rounded-full bg-[var(--pending-soft)] text-[var(--pending)]"
                          >
                            <AlertTriangle className="h-2 w-2 sm:h-2.5 sm:w-2.5" />
                          </span>
                        )}
                      </div>

                      {/* Desktop: up to 2 concise event pills + overflow */}
                      <div className="mt-1 hidden sm:flex flex-1 flex-col gap-1 overflow-hidden">
                        {events.slice(0, 2).map((ev) => (
                          <span
                            key={`${ev.kind}-${ev.id}`}
                            className={cn(
                              'truncate rounded border px-1.5 py-0.5 text-[10px] font-medium leading-tight',
                              getEventPillStyle(ev),
                            )}
                          >
                            {getEventShortLabel(ev)}
                          </span>
                        ))}
                        {events.length > 2 && (
                          <span className="px-1 text-[10px] font-medium text-[var(--text-muted)] tabular-nums">
                            +{events.length - 2} mais
                          </span>
                        )}
                      </div>

                      {/* Mobile: compact colored dots */}
                      {events.length > 0 && (
                        <div className="mt-auto flex items-center justify-center gap-0.5 sm:hidden">
                          {events.slice(0, 4).map((ev) => (
                            <span
                              key={`${ev.kind}-${ev.id}`}
                              className={cn(
                                'h-1.5 w-1.5 rounded-full',
                                getEventDotColor(ev),
                              )}
                            />
                          ))}
                          {events.length > 4 && (
                            <span className="text-[8px] leading-none text-[var(--text-muted)]">
                              +
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Painel de Detalhes do Dia Selecionado (altura pareada ao calendário em xl+, paginação dinâmica sem scrollbar) */}
        <div ref={panelWrapperRef} className="xl:col-span-4 xl:relative">
          <Card className="flex flex-col overflow-hidden xl:absolute xl:inset-0">
            <div ref={panelHeaderRef} className="shrink-0">
              <CardHeader className="border-b border-[var(--border)] p-4 space-y-3">
                {/* 1. Título da data + total de eventos */}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm sm:text-base tabular-nums">
                      {formatIsoDate(selectedDate)}
                    </CardTitle>
                    {selectedDate === todayIso && (
                      <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                        Hoje
                      </Badge>
                    )}
                  </div>
                  <CardDescription className="mt-0.5 tabular-nums">
                    {selectedDay && selectedDay.events.length > 0
                      ? `${selectedDay.events.length} ${selectedDay.events.length === 1 ? 'evento' : 'eventos'} neste dia`
                      : 'Nenhum evento agendado'}
                  </CardDescription>
                </div>

                {/* 2. Mini-faixa estruturada de Resumo do Dia */}
                {selectedDay && selectedDay.events.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)]/70 px-3 py-2">
                      <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                        <ArrowUpRight className="h-3 w-3 text-[var(--income)]" />
                        <span>Entradas</span>
                      </div>
                      <p
                        className={cn(
                          'mt-0.5 truncate text-xs font-semibold tabular-nums',
                          selectedDay.incomeTotalCents > 0
                            ? 'text-[var(--income)]'
                            : 'text-[var(--text-muted)]',
                        )}
                      >
                        {formatCurrency(selectedDay.incomeTotalCents)}
                      </p>
                    </div>

                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)]/70 px-3 py-2">
                      <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                        <ArrowDownRight className="h-3 w-3 text-[var(--expense)]" />
                        <span>Saídas</span>
                      </div>
                      <p
                        className={cn(
                          'mt-0.5 truncate text-xs font-semibold tabular-nums',
                          selectedDay.expenseTotalCents > 0
                            ? 'text-[var(--expense)]'
                            : 'text-[var(--text-muted)]',
                        )}
                      >
                        {formatCurrency(selectedDay.expenseTotalCents)}
                      </p>
                    </div>
                  </div>
                )}

                {/* 3. Barra de abas por tipo de evento */}
                {showEventTabs && (
                  <div
                    role="tablist"
                    aria-label="Filtrar eventos do dia por tipo"
                    className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5"
                  >
                    {availableTabs.map((tab) => {
                      const active = activeEventTab === tab.value;
                      return (
                        <button
                          key={tab.value}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleSelectEventTab(tab.value)}
                          className={cn(
                            'inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-all duration-150 cursor-pointer tabular-nums',
                            active
                              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-sm)]'
                              : 'text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]',
                          )}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={cn(
                              'rounded-full px-1.5 py-0 text-[10px] leading-4',
                              active
                                ? 'bg-[var(--primary-foreground)]/20 text-[var(--primary-foreground)]'
                                : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]',
                            )}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </CardHeader>
            </div>

            <CardContent className="flex flex-1 min-h-0 flex-col p-0">
              <div
                ref={eventsListRef}
                className="flex flex-1 min-h-0 max-h-[460px] flex-col overflow-y-auto no-scrollbar overflow-x-hidden xl:max-h-none p-3.5"
              >
                {!selectedDay || filteredEvents.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center py-4">
                    <EmptyState
                      icon={<CalendarDays className="h-5 w-5" />}
                      title={dayEvents.length === 0 ? 'Dia livre' : 'Sem eventos nesta aba'}
                      description={
                        dayEvents.length === 0
                          ? 'Nenhum lançamento ou evento de fatura nesta data. Use o botão abaixo para agendar um evento previsto ou indefinido.'
                          : 'Nenhum evento deste tipo encontrado nesta data.'
                      }
                    />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {paginatedEvents.map((ev) => {
                      if (ev.kind === 'STATEMENT_DUE') {
                        return (
                          <div
                            key={`due-${ev.id}`}
                            className="min-w-0 min-h-[90px] flex flex-col justify-between gap-2 rounded-xl border border-[var(--expense)]/30 bg-[var(--expense-soft)]/50 p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--expense)] text-white">
                                  <CreditCard className="h-4 w-4" />
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-[13px] font-semibold leading-tight text-[var(--text)]">
                                    Fatura · {ev.cardName}
                                  </p>
                                  <p className="mt-0.5 truncate text-[11px] text-[var(--expense)] tabular-nums">
                                    Vencimento · {ev.itemsCount}{' '}
                                    {ev.itemsCount === 1 ? 'lançamento' : 'lançamentos'}
                                  </p>
                                </div>
                              </div>
                              <span className="shrink-0 text-[13px] font-semibold text-[var(--text)] tabular-nums">
                                {formatCurrency(ev.totalAmountCents)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <Badge
                                variant={getStatementBadgeVariant(ev.status)}
                                className="px-2 py-0.5 text-[10px] shrink-0"
                              >
                                {STATEMENT_STATUS_LABELS[ev.status]}
                              </Badge>
                              <Link
                                to={`/cards?cardId=${ev.creditCardId}&statementId=${ev.statementId}`}
                                className="shrink-0"
                              >
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2.5 text-[11px]"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  Abrir / Pagar
                                </Button>
                              </Link>
                            </div>
                          </div>
                        );
                      }

                      if (ev.kind === 'STATEMENT_CLOSING') {
                        return (
                          <div
                            key={`closing-${ev.id}`}
                            className="min-w-0 min-h-[90px] flex flex-col justify-between gap-2 rounded-xl border border-[var(--info)]/30 bg-[var(--info-soft)]/40 p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--info)] text-white">
                                  <Receipt className="h-4 w-4" />
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-[13px] font-semibold leading-tight text-[var(--text)]">
                                    Fechamento · {ev.cardName}
                                  </p>
                                  <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)] tabular-nums">
                                    Vencimento: {formatIsoDate(ev.dueOn)}
                                  </p>
                                </div>
                              </div>
                              <span className="shrink-0 text-[13px] font-semibold text-[var(--text)] tabular-nums">
                                {formatCurrency(ev.totalAmountCents)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <Badge variant="info" className="px-2 py-0.5 text-[10px]">
                                Fechamento
                              </Badge>
                              <Link
                                to={`/cards?cardId=${ev.creditCardId}&statementId=${ev.statementId}`}
                                className="shrink-0 text-xs font-medium text-[var(--primary)] hover:underline"
                              >
                                Ver fatura
                              </Link>
                            </div>
                          </div>
                        );
                      }

                      // TRANSACTION event (confortável em 2 linhas, altura consistente ~90-94px)
                      return (
                        <div
                          key={`tx-${ev.id}`}
                          className="min-w-0 min-h-[90px] flex flex-col justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                                style={{ backgroundColor: ev.category.color || '#6366F1' }}
                              >
                                <DynamicCategoryIcon
                                  name={ev.category.icon}
                                  className="h-4 w-4"
                                />
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="truncate text-[13px] font-medium leading-tight text-[var(--text)]">
                                    {ev.description}
                                  </p>
                                  {ev.isRecurrent && (
                                    <Repeat
                                      className="h-3 w-3 shrink-0 text-[var(--text-muted)]"
                                      aria-label="Recorrente"
                                    />
                                  )}
                                  {ev.installmentNumber && ev.totalInstallments && (
                                    <Badge
                                      variant="default"
                                      className="px-1.5 py-0 text-[10px] leading-4 tabular-nums shrink-0"
                                    >
                                      {ev.installmentNumber}/{ev.totalInstallments}
                                    </Badge>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                                  {ev.category.name} · {PAYMENT_METHOD_LABELS[ev.paymentMethod]}
                                </p>
                              </div>
                            </div>

                            {ev.amountCents === null ? (
                              <Badge
                                variant="pending"
                                className="px-2 py-0.5 text-[10px] shrink-0"
                              >
                                A definir
                              </Badge>
                            ) : (
                              <span
                                className={cn(
                                  'shrink-0 text-[13px] font-semibold tabular-nums',
                                  ev.type === 'INCOME'
                                    ? 'text-[var(--income)]'
                                    : 'text-[var(--expense)]',
                                )}
                              >
                                {ev.type === 'INCOME' ? '+' : '-'}{' '}
                                {formatCurrency(ev.amountCents)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <Badge
                              variant={
                                ev.status === 'CONFIRMED'
                                  ? 'income'
                                  : ev.status === 'PENDING'
                                    ? 'pending'
                                    : 'muted'
                              }
                              className="px-2 py-0.5 text-[10px]"
                            >
                              {TRANSACTION_STATUS_LABELS[ev.status]}
                            </Badge>

                            {ev.status === 'PENDING' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2.5 text-[11px]"
                                onClick={() =>
                                  setConfirmTarget({
                                    id: ev.id,
                                    description: ev.description,
                                    type: ev.type,
                                    amountCents: ev.amountCents,
                                    settlementOn: ev.date,
                                  })
                                }
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--income)]" />
                                Confirmar
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </CardContent>

            {/* Rodapé fixo ancorado na base: paginação (quando > 1 pág.) + botão Novo Evento */}
            <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-2.5">
              {totalPages > 1 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {rangeStart}–{rangeEnd} de {filteredEvents.length}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEventsPage((p) => Math.max(1, p - 1))}
                      disabled={safePage <= 1}
                      aria-label="Página anterior"
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>

                    {totalPages <= 5 ? (
                      Array.from({ length: totalPages }, (_, idx) => {
                        const pageNum = idx + 1;
                        const isCurrent = pageNum === safePage;
                        return (
                          <button
                            key={pageNum}
                            type="button"
                            onClick={() => setEventsPage(pageNum)}
                            aria-label={`Página ${pageNum}`}
                            aria-current={isCurrent ? 'page' : undefined}
                            className={cn(
                              'flex h-7 min-w-[28px] items-center justify-center rounded-md px-1.5 text-[11px] font-medium tabular-nums transition-colors cursor-pointer',
                              isCurrent
                                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                                : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]',
                            )}
                          >
                            {pageNum}
                          </button>
                        );
                      })
                    ) : (
                      <span className="px-2 text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                        Pág. {safePage} / {totalPages}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setEventsPage((p) => Math.min(totalPages, p + 1))}
                      disabled={safePage >= totalPages}
                      aria-label="Próxima página"
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <Button
                size="sm"
                className="w-full"
                onClick={() => setNewEventModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Novo Evento neste Dia
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Modal de Novo Evento no Dia Selecionado (abre pré-preenchido com data + PENDING) */}
      <TransactionModal
        open={newEventModalOpen}
        onClose={closeNewEventModal}
        defaultOccurredOn={selectedDate}
        defaultSettlementOn={selectedDate}
        defaultStatus="PENDING"
      />

      {/* Modal de Confirmação Rápida */}
      <ConfirmTransactionModal
        transaction={confirmTarget}
        onClose={closeConfirmModal}
      />
    </div>
  );
}
