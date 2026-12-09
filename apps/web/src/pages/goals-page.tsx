import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  ArrowDownCircle,
  ArrowUpCircle,
  Calendar,
  CheckCircle2,
  Loader2,
  Pencil,
  PiggyBank,
  Plus,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { MonthSelector } from '@/components/shared/month-selector';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Dialog } from '@/components/ui/dialog';
import { ConfirmDialog, EmptyState } from '@/components/ui/empty-state';
import { FormField, Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import {
  goalsOverviewQueryOptions,
  useContributeGoal,
  useCreateGoal,
  useDeleteGoal,
  useGoalsOverview,
  useUpdateGoal,
} from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import {
  formatCurrency,
  formatIsoDate,
  formatYearMonth,
  getCurrentYearMonth,
  getTodayIsoDate,
  GOAL_TYPE_LABELS,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  CreateGoalRequest,
  FinancialGoalDto,
  GoalType,
  LongTermGoalOverviewDto,
  UpdateGoalRequest,
} from '@/types/api';

type MonthlyScope = 'default' | 'month';
type ContributeKind = 'deposit' | 'withdraw';
type MobileGoalsTab = 'monthly' | 'long_term';

function parseYearMonthParts(yearMonth: string): { year: number; month: number } {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number.parseInt(yStr ?? '', 10);
  const m = Number.parseInt(mStr ?? '', 10);
  return {
    year: Number.isFinite(y) ? y : new Date().getFullYear(),
    month: Number.isFinite(m) ? m : new Date().getMonth() + 1,
  };
}

export function GoalsPage() {
  const [month, setMonth] = useState<string>(getCurrentYearMonth);
  const [mobileTab, setMobileTab] = useState<MobileGoalsTab>('monthly');

  // Modal Criar / Editar Meta
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoalDto | null>(null);
  const [goalType, setGoalType] = useState<GoalType>('MONTHLY_SAVINGS');
  const [name, setName] = useState('');
  const [targetAmountCents, setTargetAmountCents] = useState<number | null>(null);
  const [currentAmountCents, setCurrentAmountCents] = useState<number | null>(0);
  const [monthlyScope, setMonthlyScope] = useState<MonthlyScope>('default');
  const [scopeMonth, setScopeMonth] = useState<string>(getCurrentYearMonth());
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [targetOn, setTargetOn] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Modal Aporte / Retirada
  const [contributeTarget, setContributeTarget] =
    useState<LongTermGoalOverviewDto | null>(null);
  const [contributeKind, setContributeKind] = useState<ContributeKind>('deposit');
  const [contributeAmountCents, setContributeAmountCents] = useState<number | null>(null);
  const [contributeError, setContributeError] = useState<string | null>(null);

  // Confirmação de Exclusão
  const [deleteTarget, setDeleteTarget] = useState<FinancialGoalDto | null>(null);

  const queryClient = useQueryClient();
  const overviewQuery = useGoalsOverview(month);
  const handlePrefetchMonth = useCallback(
    (targetMonth: string) => {
      void queryClient.prefetchQuery(goalsOverviewQueryOptions(targetMonth));
    },
    [queryClient],
  );
  const createGoal = useCreateGoal();
  const updateGoal = useUpdateGoal();
  const contributeGoal = useContributeGoal();
  const deleteGoal = useDeleteGoal();

  const overview = overviewQuery.data;
  const isInitialLoading = overviewQuery.isPending && !overview;
  const isUpdating =
    Boolean(overview) && (overviewQuery.isPlaceholderData || overviewQuery.isFetching);

  const openCreateModal = (
    presetType: GoalType = 'MONTHLY_SAVINGS',
    presetScope: MonthlyScope = 'default',
  ) => {
    setEditingGoal(null);
    setGoalType(presetType);
    setName(
      presetType === 'MONTHLY_SAVINGS'
        ? presetScope === 'month'
          ? `Economia ${formatYearMonth(month)}`
          : 'Economia Mensal Padrão'
        : presetType === 'MONTHLY_SPENDING_CAP'
          ? presetScope === 'month'
            ? `Teto de Gastos ${formatYearMonth(month)}`
            : 'Teto de Gastos Mensal'
          : '',
    );
    setTargetAmountCents(null);
    setCurrentAmountCents(0);
    setMonthlyScope(presetScope);
    setScopeMonth(month);
    setReplaceExisting(true);
    setTargetOn('');
    setNotes('');
    setFormError(null);
    setGoalModalOpen(true);
  };

  const openEditModal = (goal: FinancialGoalDto) => {
    setEditingGoal(goal);
    setGoalType(goal.type);
    setName(goal.name);
    setTargetAmountCents(goal.targetAmountCents);
    setCurrentAmountCents(goal.currentAmountCents);
    setMonthlyScope(goal.referenceYear && goal.referenceMonth ? 'month' : 'default');
    setScopeMonth(
      goal.referenceYear && goal.referenceMonth
        ? `${goal.referenceYear}-${String(goal.referenceMonth).padStart(2, '0')}`
        : month,
    );
    setReplaceExisting(false);
    setTargetOn(goal.targetOn ?? '');
    setNotes(goal.notes ?? '');
    setFormError(null);
    setGoalModalOpen(true);
  };

  const openContributeModal = (goal: LongTermGoalOverviewDto) => {
    setContributeTarget(goal);
    setContributeKind('deposit');
    setContributeAmountCents(
      goal.suggestedMonthlyContributionCents > 0
        ? goal.suggestedMonthlyContributionCents
        : null,
    );
    setContributeError(null);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Informe o nome da meta.');
      return;
    }

    if (!targetAmountCents || targetAmountCents <= 0) {
      setFormError('Informe um valor alvo maior que zero.');
      return;
    }

    const isLongTerm = goalType === 'LONG_TERM_SAVINGS';
    if (isLongTerm && (!targetOn || !/^\d{4}-\d{2}-\d{2}$/.test(targetOn))) {
      setFormError('Informe a data prazo (alvo) para a meta de longo prazo.');
      return;
    }

    try {
      if (editingGoal) {
        const payload: UpdateGoalRequest = {
          name: trimmedName,
          targetAmountCents,
          notes: notes.trim() || null,
        };
        if (editingGoal.type === 'LONG_TERM_SAVINGS') {
          payload.currentAmountCents = Math.max(0, currentAmountCents ?? 0);
          payload.targetOn = targetOn || null;
        }
        await updateGoal.mutateAsync({ id: editingGoal.id, payload });
        toast.success('Meta atualizada com sucesso.');
      } else {
        const payload: CreateGoalRequest = {
          type: goalType,
          name: trimmedName,
          targetAmountCents,
          notes: notes.trim() || null,
        };

        if (isLongTerm) {
          payload.currentAmountCents = Math.max(0, currentAmountCents ?? 0);
          payload.targetOn = targetOn;
        } else {
          payload.replaceExisting = replaceExisting;
          if (monthlyScope === 'month') {
            const parts = parseYearMonthParts(scopeMonth);
            payload.referenceYear = parts.year;
            payload.referenceMonth = parts.month;
          } else {
            payload.referenceYear = null;
            payload.referenceMonth = null;
          }
        }

        await createGoal.mutateAsync(payload);
        toast.success('Meta criada com sucesso!');
      }
      setGoalModalOpen(false);
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error));
    }
  };

  const handleArchiveGoal = async (goal: FinancialGoalDto) => {
    try {
      await updateGoal.mutateAsync({
        id: goal.id,
        payload: { status: 'ARCHIVED' },
      });
      toast.success('Meta arquivada.');
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error));
    }
  };

  const handleDeleteGoal = async () => {
    if (!deleteTarget) return;
    try {
      await deleteGoal.mutateAsync(deleteTarget.id);
      toast.success('Meta excluída.');
      setDeleteTarget(null);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error));
    }
  };

  const handleContributeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contributeTarget) return;
    setContributeError(null);

    if (!contributeAmountCents || contributeAmountCents <= 0) {
      setContributeError('Informe um valor maior que zero.');
      return;
    }

    const deltaCents =
      contributeKind === 'deposit' ? contributeAmountCents : -contributeAmountCents;

    if (contributeKind === 'withdraw' && contributeAmountCents > contributeTarget.currentAmountCents) {
      setContributeError(
        `O valor da retirada não pode ultrapassar o acumulado (${formatCurrency(contributeTarget.currentAmountCents)}).`,
      );
      return;
    }

    try {
      await contributeGoal.mutateAsync({
        id: contributeTarget.id,
        payload: { deltaCents },
      });
      toast.success(
        contributeKind === 'deposit'
          ? 'Aporte registrado com sucesso!'
          : 'Retirada registrada com sucesso!',
      );
      setContributeTarget(null);
    } catch (error) {
      setContributeError(getFriendlyErrorMessage(error));
    }
  };

  const capBarColor = useMemo(() => {
    const cap = overview?.monthlySpendingCap;
    if (!cap) return 'bg-[var(--primary)]';
    if (cap.isExceeded || cap.percentage > 100) return 'bg-[var(--expense)]';
    if (cap.percentage >= 80) return 'bg-[var(--pending)]';
    return 'bg-[var(--income)]';
  }, [overview?.monthlySpendingCap]);

  const savings = overview?.monthlySavings ?? null;
  const spendingCap = overview?.monthlySpendingCap ?? null;
  const monthlyFlow = overview?.monthlyFlow;
  const longTermGoals = overview?.longTermGoals ?? [];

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
              Metas Financeiras
            </h1>
            {isUpdating && (
              <Loader2
                className="h-4 w-4 animate-spin text-[var(--primary)]"
                aria-label="Atualizando metas"
              />
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Defina sua meta de economia, teto de gastos mensais e objetivos futuros de longo prazo.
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
                aria-label="Atualizando metas"
              />
            )}
          </div>
          <Button
            size="sm"
            className="shrink-0 lg:h-9 lg:px-3.5 lg:text-sm"
            onClick={() => openCreateModal('MONTHLY_SAVINGS', 'default')}
          >
            <Plus className="h-4 w-4" />
            <span className="sm:hidden">Nova</span>
            <span className="hidden sm:inline">Nova Meta</span>
          </Button>
        </div>
      </div>

      {/* Mobile: Abas internas (evita rolar 2 seções longas; no desktop ambas ficam visíveis) */}
      <div
        role="tablist"
        aria-label="Seções de metas"
        className="grid grid-cols-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'monthly'}
          onClick={() => setMobileTab('monthly')}
          className={cn(
            'rounded-lg py-2 text-xs font-medium transition-all cursor-pointer',
            mobileTab === 'monthly'
              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-sm)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text)]',
          )}
        >
          Metas do Mês
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'long_term'}
          onClick={() => setMobileTab('long_term')}
          className={cn(
            'rounded-lg py-2 text-xs font-medium transition-all cursor-pointer tabular-nums',
            mobileTab === 'long_term'
              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-sm)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text)]',
          )}
        >
          Longo Prazo ({longTermGoals.length})
        </button>
      </div>

      {/* Seção 1 — Metas do Mês */}
      <section
        className={cn(
          'space-y-3 transition-opacity duration-200',
          isUpdating ? 'opacity-75' : 'opacity-100',
          mobileTab !== 'monthly' && 'hidden lg:block',
        )}
      >
        <h2 className="hidden lg:block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Metas de {formatYearMonth(month)}
        </h2>

        {isInitialLoading ? (
          <div className="grid grid-cols-1 gap-3 lg:gap-4 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Card key={i} className="p-4 lg:p-5 space-y-3">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-7 w-32" />
                <Skeleton className="h-2.5 w-full" />
                <Skeleton className="h-4 w-48" />
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:gap-4 lg:grid-cols-3">
            {/* 1. Meta de Economia Mensal */}
            <Card className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--income-soft)] text-[var(--income)]">
                      <PiggyBank className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle>Meta de Economia</CardTitle>
                      <CardDescription>
                        {savings ? savings.goal.name : 'Quanto você quer guardar no mês'}
                      </CardDescription>
                    </div>
                  </div>
                  {savings && (
                    <Badge variant={savings.isDefault ? 'muted' : 'default'}>
                      {savings.isDefault ? 'Padrão' : 'Específica do mês'}
                    </Badge>
                  )}
                </div>
              </CardHeader>

              <CardContent className="flex-1 flex flex-col justify-between space-y-4 pt-2">
                {savings ? (
                  <>
                    <div className="space-y-3">
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-xl font-semibold text-[var(--text)]">
                          {formatCurrency(savings.projectedSavingsCents)}
                        </span>
                        <span className="text-xs text-[var(--text-muted)]">
                          alvo {formatCurrency(savings.targetAmountCents)}
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            savings.isOnTrack
                              ? 'bg-[var(--income)]'
                              : savings.percentage >= 60
                                ? 'bg-[var(--pending)]'
                                : 'bg-[var(--expense)]',
                          )}
                          style={{
                            width: `${Math.max(0, Math.min(100, savings.percentage))}%`,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs tabular-nums">
                        {savings.isOnTrack ? (
                          <Badge variant="income">
                            <CheckCircle2 className="h-3 w-3" />
                            No caminho
                          </Badge>
                        ) : (
                          <Badge
                            variant={savings.percentage >= 60 ? 'pending' : 'expense'}
                          >
                            Faltam {formatCurrency(savings.remainingToGoalCents)}
                          </Badge>
                        )}
                        <span className="font-medium text-[var(--text-secondary)]">
                          {savings.percentage.toFixed(0)}%
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border)] pt-3">
                      {savings.isDefault ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openCreateModal('MONTHLY_SAVINGS', 'month')}
                        >
                          Personalizar só este mês
                        </Button>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Override ativo neste mês
                        </span>
                      )}

                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="Editar meta"
                          onClick={() => openEditModal(savings.goal)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="Arquivar meta"
                          onClick={() => void handleArchiveGoal(savings.goal)}
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                          title="Excluir meta"
                          onClick={() => setDeleteTarget(savings.goal)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-1 flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-[var(--border)] p-4">
                    <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                      Nenhuma meta de economia definida. Configurar uma meta ajuda a
                      proteger seu saldo livre na Lista de Desejos.
                    </p>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openCreateModal('MONTHLY_SAVINGS', 'default')}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Definir meta
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 2. Teto de Gastos Mensal */}
            <Card className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--expense-soft)] text-[var(--expense)]">
                      <ShieldAlert className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle>Teto de Gastos</CardTitle>
                      <CardDescription>
                        {spendingCap
                          ? spendingCap.goal.name
                          : 'Limite máximo de despesas no mês'}
                      </CardDescription>
                    </div>
                  </div>
                  {spendingCap && (
                    <Badge variant={spendingCap.isDefault ? 'muted' : 'default'}>
                      {spendingCap.isDefault ? 'Padrão' : 'Específica do mês'}
                    </Badge>
                  )}
                </div>
              </CardHeader>

              <CardContent className="flex-1 flex flex-col justify-between space-y-4 pt-2">
                {spendingCap ? (
                  <>
                    <div className="space-y-3">
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-xl font-semibold text-[var(--text)]">
                          {formatCurrency(spendingCap.expenseTotalCents)}
                        </span>
                        <span className="text-xs text-[var(--text-muted)]">
                          teto {formatCurrency(spendingCap.targetAmountCents)}
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            capBarColor,
                          )}
                          style={{
                            width: `${Math.max(0, Math.min(100, spendingCap.percentage))}%`,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs tabular-nums">
                        {spendingCap.isExceeded ? (
                          <Badge variant="expense">
                            Excedido em{' '}
                            {formatCurrency(Math.abs(spendingCap.remainingBudgetCents))}
                          </Badge>
                        ) : (
                          <Badge
                            variant={spendingCap.percentage >= 80 ? 'pending' : 'income'}
                          >
                            Restam {formatCurrency(spendingCap.remainingBudgetCents)}
                          </Badge>
                        )}
                        <span className="font-medium text-[var(--text-secondary)]">
                          {spendingCap.percentage.toFixed(0)}%
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border)] pt-3">
                      {spendingCap.isDefault ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openCreateModal('MONTHLY_SPENDING_CAP', 'month')}
                        >
                          Personalizar só este mês
                        </Button>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Override ativo neste mês
                        </span>
                      )}

                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="Editar teto"
                          onClick={() => openEditModal(spendingCap.goal)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="Arquivar teto"
                          onClick={() => void handleArchiveGoal(spendingCap.goal)}
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                          title="Excluir teto"
                          onClick={() => setDeleteTarget(spendingCap.goal)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-1 flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-[var(--border)] p-4">
                    <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                      Nenhum teto de gastos definido. Estabeleça um limite mensal para
                      receber alertas visuais quando os gastos se aproximarem.
                    </p>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openCreateModal('MONTHLY_SPENDING_CAP', 'default')}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Definir teto
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 3. Saldo Livre Projetado */}
            <Card className="flex flex-col justify-between border-[var(--primary)]/25">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle>Saldo Livre Projetado</CardTitle>
                    <CardDescription>
                      Disponível após despesas e metas ativas
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="flex-1 flex flex-col justify-between space-y-4 pt-2">
                {monthlyFlow && (
                  <>
                    <div className="space-y-3">
                      <p
                        className={cn(
                          'text-2xl font-bold tracking-tight tabular-nums',
                          monthlyFlow.availableForWishlistCents >= 0
                            ? 'text-[var(--primary)]'
                            : 'text-[var(--expense)]',
                        )}
                      >
                        {formatCurrency(monthlyFlow.availableForWishlistCents)}
                      </p>

                      <div className="space-y-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                        <div className="flex justify-between">
                          <span>Receitas previstas/conf.:</span>
                          <span className="text-[var(--income)] font-medium">
                            {formatCurrency(monthlyFlow.incomeTotalCents)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Despesas previstas/conf.:</span>
                          <span className="text-[var(--expense)] font-medium">
                            {formatCurrency(monthlyFlow.expenseTotalCents)}
                          </span>
                        </div>
                      </div>

                      {monthlyFlow.undefinedPendingCount > 0 && (
                        <div className="flex items-start gap-2 rounded-lg border border-[var(--pending)]/30 bg-[var(--pending-soft)] px-2.5 py-2 text-[11px] text-[var(--pending)]">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            {monthlyFlow.undefinedPendingCount}{' '}
                            {monthlyFlow.undefinedPendingCount === 1
                              ? 'conta pendente está com valor a definir.'
                              : 'contas pendentes estão com valor a definir.'}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="border-t border-[var(--border)] pt-3">
                      <Link to={`/wishlist?month=${month}`} className="block">
                        <Button variant="secondary" size="sm" className="w-full">
                          <Sparkles className="h-3.5 w-3.5 text-[var(--primary)]" />
                          Ver Lista de Desejos
                        </Button>
                      </Link>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </section>

      {/* Seção 2 — Metas Futuras de Longo Prazo */}
      <section
        className={cn(
          'space-y-3 transition-opacity duration-200',
          isUpdating ? 'opacity-75' : 'opacity-100',
          mobileTab !== 'long_term' && 'hidden lg:block',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <span className="lg:hidden">Objetivos ({longTermGoals.length})</span>
            <span className="hidden lg:inline">
              Metas Futuras de Longo Prazo ({longTermGoals.length})
            </span>
          </h2>
          <Button
            size="sm"
            variant="outline"
            onClick={() => openCreateModal('LONG_TERM_SAVINGS')}
          >
            <Plus className="h-3.5 w-3.5" />
            Criar Meta Futura
          </Button>
        </div>

        {isInitialLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <Card key={i} className="p-5 space-y-3">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-12 w-full" />
              </Card>
            ))}
          </div>
        ) : longTermGoals.length === 0 ? (
          <EmptyState
            icon={<Target className="h-5 w-5" />}
            title="Nenhuma meta futura cadastrada"
            description="Planeje sua reserva de emergência, viagem ou compra importante acompanhando o aporte mensal sugerido."
            action={
              <Button
                size="sm"
                onClick={() => openCreateModal('LONG_TERM_SAVINGS')}
              >
                <Plus className="h-4 w-4" />
                Criar Meta Futura
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {longTermGoals.map((goal) => {
              const isCompleted = goal.status === 'COMPLETED';
              return (
                <Card
                  key={goal.id}
                  className={cn(
                    'flex flex-col justify-between transition-all duration-150 hover:border-[var(--border-strong)]',
                    isCompleted && 'border-[var(--income)]/40',
                  )}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <CardTitle className="truncate">{goal.name}</CardTitle>
                          {isCompleted && (
                            <Badge variant="income">
                              <CheckCircle2 className="h-3 w-3" />
                              Concluída
                            </Badge>
                          )}
                        </div>
                        <CardDescription className="mt-0.5 flex items-center gap-1.5 tabular-nums">
                          <Calendar className="h-3 w-3" />
                          Prazo: {formatIsoDate(goal.targetOn)} ·{' '}
                          {goal.monthsRemaining === 0
                            ? 'Prazo atual'
                            : `${goal.monthsRemaining} ${goal.monthsRemaining === 1 ? 'mês restante' : 'meses restantes'}`}
                        </CardDescription>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="Editar meta"
                          onClick={() => openEditModal(goal)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                          title="Excluir meta"
                          onClick={() => setDeleteTarget(goal)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="flex-1 flex flex-col justify-between space-y-4 pt-2">
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="text-[var(--text-secondary)]">
                            Acumulado:{' '}
                            <strong className="text-[var(--text)]">
                              {formatCurrency(goal.currentAmountCents)}
                            </strong>{' '}
                            de {formatCurrency(goal.targetAmountCents)}
                          </span>
                          <span className="font-semibold text-[var(--primary)]">
                            {goal.progressPercentage.toFixed(0)}%
                          </span>
                        </div>

                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all duration-300',
                              isCompleted ? 'bg-[var(--income)]' : 'bg-[var(--primary)]',
                            )}
                            style={{
                              width: `${Math.max(0, Math.min(100, goal.progressPercentage))}%`,
                            }}
                          />
                        </div>
                      </div>

                      {!isCompleted ? (
                        <div className="flex items-center justify-between rounded-xl border border-[var(--primary)]/25 bg-[var(--primary-soft)]/50 px-3.5 py-2.5 text-xs">
                          <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                            <TrendingUp className="h-3.5 w-3.5 text-[var(--primary)]" />
                            Aporte mensal sugerido
                          </span>
                          <strong className="text-[var(--primary)] tabular-nums">
                            {formatCurrency(goal.suggestedMonthlyContributionCents)}/mês
                          </strong>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-[var(--income)]/30 bg-[var(--income-soft)] px-3.5 py-2.5 text-xs text-[var(--income)] font-medium">
                          Objetivo atingido! Você alcançou 100% desta meta.
                        </div>
                      )}

                      {goal.notes && (
                        <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                          {goal.notes}
                        </p>
                      )}
                    </div>

                    <div className="border-t border-[var(--border)] pt-3">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="w-full"
                        onClick={() => openContributeModal(goal)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Aportar / Retirar
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal Criar / Editar Meta */}
      <Dialog
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title={editingGoal ? 'Editar Meta Financeira' : 'Nova Meta Financeira'}
        description={
          editingGoal
            ? GOAL_TYPE_LABELS[editingGoal.type]
            : 'Configure uma meta mensal ou um objetivo futuro de longo prazo.'
        }
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setGoalModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="goal-form"
              isLoading={createGoal.isPending || updateGoal.isPending}
            >
              {editingGoal ? 'Salvar Alterações' : 'Criar Meta'}
            </Button>
          </>
        }
      >
        <form id="goal-form" onSubmit={handleSaveGoal} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]">
              {formError}
            </div>
          )}

          {!editingGoal && (
            <FormField label="Tipo de Meta" htmlFor="goal-type" required>
              <Select
                id="goal-type"
                value={goalType}
                onChange={(e) => setGoalType(e.target.value as GoalType)}
              >
                <option value="MONTHLY_SAVINGS">Meta de Economia Mensal</option>
                <option value="MONTHLY_SPENDING_CAP">Teto de Gastos Mensal</option>
                <option value="LONG_TERM_SAVINGS">Meta Futura (Longo Prazo)</option>
              </Select>
            </FormField>
          )}

          <FormField label="Nome da Meta" htmlFor="goal-name" required>
            <Input
              id="goal-name"
              placeholder={
                goalType === 'LONG_TERM_SAVINGS'
                  ? 'Ex.: Reserva de Emergência, Viagem, Carro Novo...'
                  : 'Ex.: Economia Mensal, Teto Mensal...'
              }
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
            />
          </FormField>

          <FormField label="Valor Alvo" htmlFor="goal-target" required>
            <CurrencyInput
              id="goal-target"
              valueCents={targetAmountCents}
              onChangeCents={setTargetAmountCents}
            />
          </FormField>

          {/* Campos específicos de metas mensais (somente criação) */}
          {!editingGoal && goalType !== 'LONG_TERM_SAVINGS' && (
            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-3.5">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Abrangência
                </span>
                <Tabs<MonthlyScope>
                  options={[
                    { value: 'default', label: 'Meta padrão (todos os meses)' },
                    { value: 'month', label: 'Mês específico' },
                  ]}
                  value={monthlyScope}
                  onChange={setMonthlyScope}
                />
              </div>

              {monthlyScope === 'month' && (
                <FormField label="Mês de Referência" htmlFor="goal-scope-month" required>
                  <Input
                    id="goal-scope-month"
                    type="month"
                    value={scopeMonth}
                    onChange={(e) => setScopeMonth(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </FormField>
              )}

              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border)] accent-[var(--primary)] cursor-pointer"
                />
                <span>Substituir meta ativa se já existir para este período</span>
              </label>
            </div>
          )}

          {/* Campos específicos de Longo Prazo */}
          {goalType === 'LONG_TERM_SAVINGS' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="Valor já acumulado (opcional)"
                htmlFor="goal-current"
              >
                <CurrencyInput
                  id="goal-current"
                  valueCents={currentAmountCents}
                  onChangeCents={(v) => setCurrentAmountCents(v ?? 0)}
                  placeholder="0,00"
                />
              </FormField>

              <FormField label="Data Alvo (Prazo)" htmlFor="goal-target-on" required>
                <Input
                  id="goal-target-on"
                  type="date"
                  min={getTodayIsoDate()}
                  value={targetOn}
                  onChange={(e) => setTargetOn(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </FormField>
            </div>
          )}

          <FormField label="Observações (opcional)" htmlFor="goal-notes">
            <Textarea
              id="goal-notes"
              placeholder="Detalhes ou estratégia para atingir esta meta..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
            />
          </FormField>
        </form>
      </Dialog>

      {/* Modal Aporte / Retirada */}
      <Dialog
        open={Boolean(contributeTarget)}
        onClose={() => setContributeTarget(null)}
        title="Registrar Movimentação na Meta"
        description={
          contributeTarget
            ? `${contributeTarget.name} · Acumulado atual: ${formatCurrency(contributeTarget.currentAmountCents)}`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setContributeTarget(null)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="contribute-form"
              variant={contributeKind === 'withdraw' ? 'danger' : 'primary'}
              isLoading={contributeGoal.isPending}
            >
              {contributeKind === 'deposit' ? 'Registrar Aporte' : 'Registrar Retirada'}
            </Button>
          </>
        }
      >
        <form id="contribute-form" onSubmit={handleContributeSubmit} className="space-y-4">
          {contributeError && (
            <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3 py-2 text-xs text-[var(--expense)]">
              {contributeError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setContributeKind('deposit')}
              className={cn(
                'flex h-10 items-center justify-center gap-2 rounded-lg border text-xs font-medium transition-all duration-150 cursor-pointer',
                contributeKind === 'deposit'
                  ? 'border-[var(--income)] bg-[var(--income-soft)] text-[var(--income)]'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]',
              )}
            >
              <ArrowUpCircle className="h-4 w-4" />
              Aporte (+)
            </button>
            <button
              type="button"
              onClick={() => setContributeKind('withdraw')}
              className={cn(
                'flex h-10 items-center justify-center gap-2 rounded-lg border text-xs font-medium transition-all duration-150 cursor-pointer',
                contributeKind === 'withdraw'
                  ? 'border-[var(--expense)] bg-[var(--expense-soft)] text-[var(--expense)]'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]',
              )}
            >
              <ArrowDownCircle className="h-4 w-4" />
              Retirada (-)
            </button>
          </div>

          <FormField label="Valor" htmlFor="contribute-amount" required>
            <CurrencyInput
              id="contribute-amount"
              valueCents={contributeAmountCents}
              onChangeCents={setContributeAmountCents}
              autoFocus
            />
          </FormField>
        </form>
      </Dialog>

      {/* Confirmar Exclusão */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteGoal()}
        title="Excluir Meta Financeira"
        description={`Tem certeza que deseja excluir a meta "${deleteTarget?.name ?? ''}"?`}
        confirmLabel="Excluir"
        isLoading={deleteGoal.isPending}
      />
    </div>
  );
}
