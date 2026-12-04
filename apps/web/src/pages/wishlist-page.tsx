import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArchiveX,
  ExternalLink,
  Heart,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { MonthSelector } from '@/components/shared/month-selector';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Dialog } from '@/components/ui/dialog';
import { ConfirmDialog, EmptyState } from '@/components/ui/empty-state';
import { FormField, Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import {
  useCreateWishlistItem,
  useDeleteWishlistItem,
  usePurchaseWishlistItem,
  useUpdateWishlistItem,
  useWishlist,
} from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import {
  calculateInstallmentSplit,
  formatCurrency,
  formatYearMonth,
  formatYearMonthShort,
  getCurrentYearMonth,
  WISHLIST_PRIORITY_LABELS,
  WISHLIST_STATUS_LABELS,
  WISHLIST_TRAFFIC_LIGHT_LABELS,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  CreateWishlistRequest,
  WishlistItemWithViabilityDto,
  WishlistPriority,
  WishlistStatus,
  WishlistTrafficLight,
} from '@/types/api';

type StatusFilter = WishlistStatus | 'ALL';
type PriorityFilter = WishlistPriority | 'ALL';

const STATUS_TABS = [
  { value: 'WANTING' as const, label: 'Desejando' },
  { value: 'PURCHASED' as const, label: 'Comprados' },
  { value: 'DISCARDED' as const, label: 'Descartados' },
  { value: 'ALL' as const, label: 'Todos' },
];

function getTrafficLightStyles(light: WishlistTrafficLight) {
  if (light === 'GREEN') {
    return {
      border: 'border-l-[var(--income)]',
      dot: 'bg-[var(--income)]',
      pill: 'bg-[var(--income-soft)] text-[var(--income)] border-[var(--income)]/25',
    };
  }
  if (light === 'YELLOW') {
    return {
      border: 'border-l-[var(--pending)]',
      dot: 'bg-[var(--pending)]',
      pill: 'bg-[var(--pending-soft)] text-[var(--pending)] border-[var(--pending)]/25',
    };
  }
  return {
    border: 'border-l-[var(--expense)]',
    dot: 'bg-[var(--expense)]',
    pill: 'bg-[var(--expense-soft)] text-[var(--expense)] border-[var(--expense)]/25',
  };
}

function getPriorityBadgeVariant(priority: WishlistPriority) {
  if (priority === 'HIGH') return 'expense';
  if (priority === 'MEDIUM') return 'pending';
  return 'muted';
}

export function WishlistPage() {
  const [searchParams] = useSearchParams();
  const [month, setMonth] = useState<string>(
    () => searchParams.get('month') || getCurrentYearMonth(),
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('WANTING');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('ALL');

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] =
    useState<WishlistItemWithViabilityDto | null>(null);
  const [name, setName] = useState('');
  const [priceCents, setPriceCents] = useState<number | null>(null);
  const [plannedInstallments, setPlannedInstallments] = useState('1');
  const [priority, setPriority] = useState<WishlistPriority>('MEDIUM');
  const [targetMonth, setTargetMonth] = useState('');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Confirm dialogs
  const [purchaseTarget, setPurchaseTarget] =
    useState<WishlistItemWithViabilityDto | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<WishlistItemWithViabilityDto | null>(null);

  const queryFilters = useMemo(
    () => ({
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      priority: priorityFilter === 'ALL' ? undefined : priorityFilter,
    }),
    [statusFilter, priorityFilter],
  );

  const wishlistQuery = useWishlist(month, queryFilters);
  const createItem = useCreateWishlistItem();
  const updateItem = useUpdateWishlistItem();
  const purchaseItem = usePurchaseWishlistItem();
  const deleteItem = useDeleteWishlistItem();

  const context = wishlistQuery.data?.context;
  const items = wishlistQuery.data?.data ?? [];
  const isInitialLoading = wishlistQuery.isPending && !wishlistQuery.data;
  const isUpdating =
    Boolean(wishlistQuery.data) &&
    (wishlistQuery.isPlaceholderData || wishlistQuery.isFetching);

  const parsedInstallments = Number.parseInt(plannedInstallments, 10);
  const monthlyImpactPreview = useMemo(() => {
    if (!priceCents || priceCents <= 0 || !Number.isInteger(parsedInstallments)) {
      return null;
    }
    if (parsedInstallments === 1) return priceCents;
    if (parsedInstallments < 1 || parsedInstallments > 120) return null;
    const split = calculateInstallmentSplit(priceCents, parsedInstallments);
    return split?.firstInstallmentCents ?? null;
  }, [priceCents, parsedInstallments]);

  const openCreateModal = () => {
    setEditingItem(null);
    setName('');
    setPriceCents(null);
    setPlannedInstallments('1');
    setPriority('MEDIUM');
    setTargetMonth(month);
    setUrl('');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: WishlistItemWithViabilityDto) => {
    setEditingItem(item);
    setName(item.name);
    setPriceCents(item.priceCents);
    setPlannedInstallments(String(item.plannedInstallments));
    setPriority(item.priority);
    setTargetMonth(item.targetMonth ?? '');
    setUrl(item.url ?? '');
    setNotes(item.notes ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Informe o nome do desejo.');
      return;
    }
    if (!priceCents || priceCents <= 0) {
      setFormError('Informe o preço maior que zero.');
      return;
    }
    if (
      !Number.isInteger(parsedInstallments) ||
      parsedInstallments < 1 ||
      parsedInstallments > 120
    ) {
      setFormError('Parcelas planejadas deve estar entre 1 e 120.');
      return;
    }

    const trimmedUrl = url.trim();
    if (trimmedUrl) {
      try {
        const parsedUrl = new URL(trimmedUrl);
        if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
          setFormError('O link deve começar com http:// ou https://.');
          return;
        }
      } catch {
        setFormError('Informe uma URL válida (ex.: https://loja.com/produto).');
        return;
      }
    }

    const payload: CreateWishlistRequest = {
      name: trimmedName,
      priceCents,
      plannedInstallments: parsedInstallments,
      priority,
      targetMonth: targetMonth.trim() || null,
      url: trimmedUrl || null,
      notes: notes.trim() || null,
    };

    try {
      if (editingItem) {
        await updateItem.mutateAsync({ id: editingItem.id, payload });
        toast.success('Desejo atualizado com sucesso.');
      } else {
        await createItem.mutateAsync(payload);
        toast.success('Item adicionado à Lista de Desejos!');
      }
      setModalOpen(false);
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error));
    }
  };

  const handleConfirmPurchase = async () => {
    if (!purchaseTarget) return;
    try {
      await purchaseItem.mutateAsync({ id: purchaseTarget.id });
      toast.success(`"${purchaseTarget.name}" marcado como comprado!`);
      setPurchaseTarget(null);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error));
    }
  };

  const handleChangeStatus = async (
    item: WishlistItemWithViabilityDto,
    nextStatus: WishlistStatus,
  ) => {
    try {
      await updateItem.mutateAsync({
        id: item.id,
        payload: { status: nextStatus },
      });
      toast.success(
        nextStatus === 'DISCARDED'
          ? 'Item movido para descartados.'
          : 'Item restaurado para Desejando.',
      );
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteItem.mutateAsync(deleteTarget.id);
      toast.success('Item excluído da Lista de Desejos.');
      setDeleteTarget(null);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error));
    }
  };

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
              Lista de Desejos
            </h1>
            {isUpdating && (
              <Loader2
                className="h-4 w-4 animate-spin text-[var(--primary)]"
                aria-label="Atualizando viabilidade"
              />
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Simule o impacto de cada compra no seu saldo livre projetado com semáforo inteligente.
          </p>
        </div>

        <div className="flex w-full items-center justify-between gap-2 lg:w-auto lg:justify-end lg:gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <MonthSelector month={month} onChange={setMonth} />
            {isUpdating && (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-[var(--primary)] lg:hidden"
                aria-label="Atualizando viabilidade"
              />
            )}
          </div>
          <Button
            size="sm"
            className="shrink-0 lg:h-9 lg:px-3.5 lg:text-sm"
            onClick={openCreateModal}
          >
            <Plus className="h-4 w-4" />
            <span className="sm:hidden">Novo</span>
            <span className="hidden sm:inline">Novo Desejo</span>
          </Button>
        </div>
      </div>

      {/* Painel de Contexto do Mês */}
      {isInitialLoading ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : context ? (
        <div
          className={cn(
            'space-y-2.5 lg:space-y-3 transition-opacity duration-200',
            isUpdating ? 'opacity-75' : 'opacity-100',
          )}
        >
          <Card className="border-[var(--primary)]/25">
            <CardContent className="p-3.5 lg:p-4 flex flex-col gap-3 lg:gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                    <Sparkles className="h-4 w-4 lg:h-5 lg:w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[11px] lg:text-xs font-medium text-[var(--text-muted)]">
                      Saldo Livre ({formatYearMonth(context.month)})
                    </p>
                    <p
                      className={cn(
                        'text-xl sm:text-2xl font-bold tracking-tight tabular-nums',
                        context.availableForWishlistCents >= 0
                          ? 'text-[var(--income)]'
                          : 'text-[var(--expense)]',
                      )}
                    >
                      {formatCurrency(context.availableForWishlistCents)}
                    </p>
                  </div>
                </div>

                <Link to="/goals" className="lg:hidden shrink-0">
                  <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs">
                    <Target className="h-3.5 w-3.5 text-[var(--primary)]" />
                    Metas
                  </Button>
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-2.5 lg:flex lg:flex-wrap lg:items-center lg:gap-3 lg:border-t-0 lg:pt-0 text-[11px] lg:text-xs">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 lg:px-3 tabular-nums">
                  <span className="block lg:inline text-[10px] lg:text-xs text-[var(--text-muted)]">
                    Meta economia:{' '}
                  </span>
                  <strong className="text-[var(--text)]">
                    {context.monthlySavingsTargetCents !== null
                      ? formatCurrency(context.monthlySavingsTargetCents)
                      : 'Não definida'}
                  </strong>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 lg:px-3 tabular-nums">
                  <span className="block lg:inline text-[10px] lg:text-xs text-[var(--text-muted)]">
                    Teto de gastos:{' '}
                  </span>
                  <strong className="text-[var(--text)]">
                    {context.monthlySpendingCapCents !== null
                      ? formatCurrency(context.monthlySpendingCapCents)
                      : 'Não definido'}
                  </strong>
                </div>
                <Link to="/goals" className="hidden lg:inline-flex">
                  <Button size="sm" variant="outline">
                    <Target className="h-3.5 w-3.5 text-[var(--primary)]" />
                    Ajustar metas
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          {context.undefinedPendingCount > 0 && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-[var(--pending)]/35 bg-[var(--pending-soft)] px-3 py-2.5 sm:px-4 sm:py-3 text-[11px] sm:text-xs text-[var(--text-secondary)]"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-[var(--pending)]" />
              <span>
                <strong className="text-[var(--text)]">Atenção:</strong>{' '}
                {context.undefinedPendingCount === 1
                  ? '1 lançamento pendente neste mês está com valor a definir.'
                  : `${context.undefinedPendingCount} lançamentos pendentes neste mês estão com valor a definir.`}{' '}
                A cor do semáforo pode mudar após confirmar esses valores.
              </span>
            </div>
          )}
        </div>
      ) : null}

      {/* Filtros de Status e Prioridade */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="overflow-x-auto no-scrollbar max-w-full">
          <Tabs<StatusFilter>
            options={STATUS_TABS}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          <span className="text-xs text-[var(--text-muted)]">Prioridade:</span>
          <Select
            aria-label="Filtrar por prioridade"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as PriorityFilter)}
            className="h-8 sm:h-9 w-36 text-xs sm:text-sm"
          >
            <option value="ALL">Todas</option>
            <option value="HIGH">Alta</option>
            <option value="MEDIUM">Média</option>
            <option value="LOW">Baixa</option>
          </Select>
        </div>
      </div>

      {/* Lista de Itens */}
      {isInitialLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-5 space-y-3">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-7 w-32" />
              <Skeleton className="h-14 w-full" />
            </Card>
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Heart className="h-5 w-5" />}
          title="Nenhum item encontrado"
          description={
            statusFilter === 'WANTING' && priorityFilter === 'ALL'
              ? 'Adicione itens que você deseja comprar para saber na hora se cabem no seu orçamento.'
              : 'Nenhum desejo corresponde aos filtros selecionados.'
          }
          action={
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Adicionar Primeiro Desejo
            </Button>
          }
        />
      ) : (
        <div
          className={cn(
            'grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 transition-opacity duration-200',
            isUpdating ? 'opacity-75' : 'opacity-100',
          )}
        >
          {items.map((item) => {
            const tl = getTrafficLightStyles(item.viability.trafficLight);
            const isWanting = item.status === 'WANTING';

            return (
              <Card
                key={item.id}
                className={cn(
                  'border-l-4 transition-all duration-150 hover:border-r-[var(--border-strong)] hover:border-t-[var(--border-strong)] hover:border-b-[var(--border-strong)] flex flex-col justify-between',
                  tl.border,
                  !isWanting && 'opacity-75',
                )}
              >
                <CardContent className="p-3.5 sm:p-5 space-y-3 sm:space-y-4 flex-1 flex flex-col justify-between">
                  <div className="space-y-2.5 sm:space-y-3">
                    {/* Top: Name + Traffic Light */}
                    <div className="flex items-start justify-between gap-2 sm:gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <h2
                            className={cn(
                              'text-sm font-semibold text-[var(--text)]',
                              item.status === 'DISCARDED' && 'line-through',
                            )}
                          >
                            {item.name}
                          </h2>
                          <Badge variant={getPriorityBadgeVariant(item.priority)}>
                            {WISHLIST_PRIORITY_LABELS[item.priority]}
                          </Badge>
                          {item.status !== 'WANTING' && (
                            <Badge
                              variant={item.status === 'PURCHASED' ? 'income' : 'muted'}
                            >
                              {WISHLIST_STATUS_LABELS[item.status]}
                            </Badge>
                          )}
                        </div>

                        {item.targetMonth && (
                          <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            Mês alvo: {formatYearMonthShort(item.targetMonth)}
                          </p>
                        )}
                      </div>

                      {/* Semáforo Pill */}
                      <span
                        className={cn(
                          'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-semibold',
                          tl.pill,
                        )}
                      >
                        <span className={cn('h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full', tl.dot)} />
                        {WISHLIST_TRAFFIC_LIGHT_LABELS[item.viability.trafficLight]}
                      </span>
                    </div>

                    {/* Price & Installments */}
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] tabular-nums">
                        {formatCurrency(item.priceCents)}
                      </p>
                      {item.plannedInstallments > 1 && (
                        <span className="rounded-lg bg-[var(--surface-elevated)] px-2 py-0.5 sm:px-2.5 sm:py-1 text-[11px] sm:text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                          {item.plannedInstallments}x ·{' '}
                          <strong className="text-[var(--text)]">
                            {formatCurrency(item.viability.monthlyImpactCents)}/mês
                          </strong>
                        </span>
                      )}
                    </div>

                    {/* Viability Details Box */}
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/70 p-3 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[var(--text-secondary)] leading-relaxed">
                          {item.viability.reason}
                        </p>
                        {item.viability.hasUndefinedPendingWarning && (
                          <span
                            title="Há pendências sem valor definido neste mês que podem alterar esta simulação"
                            className="shrink-0 text-[var(--pending)]"
                          >
                            <AlertTriangle className="h-4 w-4" />
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        Sobra estimada após compra:{' '}
                        <strong
                          className={cn(
                            item.viability.remainingAfterPurchaseCents >= 0
                              ? 'text-[var(--text)]'
                              : 'text-[var(--expense)]',
                          )}
                        >
                          {formatCurrency(item.viability.remainingAfterPurchaseCents)} (
                          {item.viability.remainingMarginPercent.toFixed(0)}%)
                        </strong>
                      </p>
                    </div>

                    {/* Link & Notes */}
                    {(item.url || item.notes) && (
                      <div className="space-y-1.5 text-xs">
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-medium text-[var(--primary)] hover:underline break-all"
                          >
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                            Ver link do produto
                          </a>
                        )}
                        {item.notes && (
                          <p className="text-[var(--text-muted)] leading-relaxed">
                            {item.notes}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Footer Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                    {isWanting ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPurchaseTarget(item)}
                      >
                        <ShoppingBag className="h-3.5 w-3.5 text-[var(--income)]" />
                        Marcar como Comprado
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleChangeStatus(item, 'WANTING')}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restaurar para Desejando
                      </Button>
                    )}

                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        title="Editar desejo"
                        onClick={() => openEditModal(item)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {isWanting && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          title="Descartar desejo"
                          onClick={() => void handleChangeStatus(item, 'DISCARDED')}
                        >
                          <ArchiveX className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                        title="Excluir desejo"
                        onClick={() => setDeleteTarget(item)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Wishlist Item Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingItem ? 'Editar Desejo' : 'Novo Item na Lista de Desejos'}
        description="Simule se a compra cabe à vista ou parcelada no seu saldo livre mensal."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="wishlist-form"
              isLoading={createItem.isPending || updateItem.isPending}
            >
              {editingItem ? 'Salvar Alterações' : 'Adicionar Desejo'}
            </Button>
          </>
        }
      >
        <form id="wishlist-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]">
              {formError}
            </div>
          )}

          <FormField label="Nome do Item" htmlFor="wish-name" required>
            <Input
              id="wish-name"
              placeholder="Ex.: Teclado Mecânico, Cadeira Ergonômica, Tênis..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={160}
              required
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField
              label="Preço Total"
              htmlFor="wish-price"
              required
              className="sm:col-span-2"
            >
              <CurrencyInput
                id="wish-price"
                valueCents={priceCents}
                onChangeCents={setPriceCents}
              />
            </FormField>

            <FormField
              label="Parcelas (1 a 120)"
              htmlFor="wish-inst"
              required
            >
              <Input
                id="wish-inst"
                type="number"
                min={1}
                max={120}
                step={1}
                value={plannedInstallments}
                onChange={(e) => setPlannedInstallments(e.target.value)}
                className="tabular-nums"
                required
              />
            </FormField>
          </div>

          {monthlyImpactPreview !== null && parsedInstallments > 1 && (
            <div className="rounded-lg border border-[var(--primary)]/25 bg-[var(--primary-soft)]/50 px-3.5 py-2.5 text-xs text-[var(--text-secondary)] tabular-nums">
              Impacto mensal considerado no semáforo ({parsedInstallments}x):{' '}
              <strong className="text-[var(--primary)]">
                {formatCurrency(monthlyImpactPreview)}/mês
              </strong>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Prioridade" htmlFor="wish-priority" required>
              <Select
                id="wish-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as WishlistPriority)}
              >
                <option value="HIGH">Alta</option>
                <option value="MEDIUM">Média</option>
                <option value="LOW">Baixa</option>
              </Select>
            </FormField>

            <FormField label="Mês Alvo (opcional)" htmlFor="wish-month">
              <Input
                id="wish-month"
                type="month"
                value={targetMonth}
                onChange={(e) => setTargetMonth(e.target.value)}
                className="tabular-nums"
              />
            </FormField>
          </div>

          <FormField
            label="Link do Produto (opcional)"
            htmlFor="wish-url"
            hint="URL completa começando com https://"
          >
            <Input
              id="wish-url"
              type="url"
              placeholder="https://loja.exemplo.com/produto"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              maxLength={2048}
            />
          </FormField>

          <FormField label="Observações (opcional)" htmlFor="wish-notes">
            <Textarea
              id="wish-notes"
              placeholder="Modelo, cupom, loja preferida..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
            />
          </FormField>
        </form>
      </Dialog>

      {/* Confirmar Compra */}
      <ConfirmDialog
        open={Boolean(purchaseTarget)}
        onClose={() => setPurchaseTarget(null)}
        onConfirm={() => void handleConfirmPurchase()}
        title="Marcar como Comprado"
        description={`Confirmar que você comprou "${purchaseTarget?.name ?? ''}" (${purchaseTarget ? formatCurrency(purchaseTarget.priceCents) : ''})? O item será movido para a aba Comprados.`}
        confirmLabel="Confirmar Compra"
        variant="primary"
        isLoading={purchaseItem.isPending}
      />

      {/* Confirmar Exclusão */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="Excluir Item da Lista de Desejos"
        description={`Tem certeza que deseja excluir "${deleteTarget?.name ?? ''}"?`}
        confirmLabel="Excluir"
        isLoading={deleteItem.isPending}
      />
    </div>
  );
}
