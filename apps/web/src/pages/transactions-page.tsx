import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { DateModeToggle } from '@/components/shared/date-mode-toggle';
import { MonthSelector } from '@/components/shared/month-selector';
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
import { Select } from '@/components/ui/select';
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
  formatIsoDate,
  getCurrentYearMonth,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_STATUS_LABELS,
} from '@/lib/format';
import { DynamicCategoryIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type {
  DateMode,
  PaymentMethod,
  TransactionDto,
  TransactionStatus,
  TransactionType,
} from '@/types/api';

const PAYMENT_METHODS: PaymentMethod[] = [
  'PIX',
  'DEBIT',
  'CREDIT',
  'CASH',
  'BOLETO',
  'BANK_TRANSFER',
  'OTHER',
];

function getStatusBadgeVariant(status: TransactionStatus) {
  if (status === 'CONFIRMED') return 'income';
  if (status === 'PENDING') return 'pending';
  return 'muted';
}

export function TransactionsPage() {
  const [searchParams] = useSearchParams();

  const initialMonth = searchParams.get('month') || getCurrentYearMonth();
  const initialStatus = (searchParams.get('status') as TransactionStatus | null) || '';

  const [month, setMonth] = useState<string>(initialMonth);
  const [dateMode, setDateMode] = useState<DateMode>('settlement');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TransactionType | ''>('');
  const [statusFilter, setStatusFilter] = useState<TransactionStatus | ''>(initialStatus);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [creditCardId, setCreditCardId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [page, setPage] = useState(1);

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

  const queryParams = useMemo(
    () => ({
      month,
      dateMode,
      search: debouncedSearch || undefined,
      type: typeFilter || undefined,
      status: statusFilter || undefined,
      categoryId: categoryId || undefined,
      accountId: accountId || undefined,
      creditCardId: creditCardId || undefined,
      paymentMethod: paymentMethod || undefined,
      page,
      pageSize: 20,
    }),
    [
      month,
      dateMode,
      debouncedSearch,
      typeFilter,
      statusFilter,
      categoryId,
      accountId,
      creditCardId,
      paymentMethod,
      page,
    ],
  );

  const transactionsQuery = useTransactions(queryParams);
  const cancelMutation = useCancelTransaction();
  const deleteMutation = useDeleteTransaction();
  const deleteGroupMutation = useDeleteInstallmentGroup();

  const items = transactionsQuery.data?.data ?? [];
  const meta = transactionsQuery.data?.meta;
  const isInitialLoading = transactionsQuery.isPending && !transactionsQuery.data;
  const isUpdating =
    Boolean(transactionsQuery.data) &&
    (transactionsQuery.isPlaceholderData || transactionsQuery.isFetching);

  const hasActiveFilters = Boolean(
    debouncedSearch ||
      typeFilter ||
      statusFilter ||
      categoryId ||
      accountId ||
      creditCardId ||
      paymentMethod,
  );

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setTypeFilter('');
    setStatusFilter('');
    setCategoryId('');
    setAccountId('');
    setCreditCardId('');
    setPaymentMethod('');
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
    <div className="space-y-6">
      {/* Indicador discreto de atualização */}
      <div className="relative h-0.5 w-full overflow-hidden rounded-full bg-transparent -mb-4">
        {isUpdating && (
          <div className="progress-indeterminate h-full w-1/3 rounded-full bg-[var(--primary)]" />
        )}
      </div>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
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

      {/* Period & Filters Card */}
      <Card>
        <CardContent className="p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <MonthSelector
                month={month}
                onChange={(next) => {
                  setMonth(next);
                  setPage(1);
                }}
              />
              <DateModeToggle
                value={dateMode}
                onChange={(mode) => {
                  setDateMode(mode);
                  setPage(1);
                }}
              />
            </div>

            {hasActiveFilters && (
              <Button size="sm" variant="ghost" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" />
                Limpar filtros
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {/* Search */}
            <div className="relative sm:col-span-2 lg:col-span-2 xl:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                placeholder="Buscar descrição ou notas..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-8"
              />
            </div>

            {/* Type */}
            <Select
              aria-label="Filtrar por tipo"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as TransactionType | '');
                setPage(1);
              }}
            >
              <option value="">Todos os tipos</option>
              <option value="EXPENSE">Despesas</option>
              <option value="INCOME">Receitas</option>
            </Select>

            {/* Status */}
            <Select
              aria-label="Filtrar por status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as TransactionStatus | '');
                setPage(1);
              }}
            >
              <option value="">Todos os status</option>
              <option value="CONFIRMED">Confirmadas</option>
              <option value="PENDING">Pendentes</option>
              <option value="CANCELLED">Canceladas</option>
            </Select>

            {/* Category */}
            <Select
              aria-label="Filtrar por categoria"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todas categorias</option>
              {(categoriesQuery.data ?? []).map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </Select>

            {/* Account */}
            <Select
              aria-label="Filtrar por conta"
              value={accountId}
              onChange={(e) => {
                setAccountId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todas contas</option>
              {(accountsQuery.data ?? []).map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </Select>

            {/* Card / Payment Method */}
            <Select
              aria-label="Filtrar por cartão"
              value={creditCardId}
              onChange={(e) => {
                setCreditCardId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todos cartões</option>
              {(cardsQuery.data ?? []).map((card) => (
                <option key={card.id} value={card.id}>
                  {card.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            <Select
              aria-label="Filtrar por forma de pagamento"
              value={paymentMethod}
              onChange={(e) => {
                setPaymentMethod(e.target.value as PaymentMethod | '');
                setPage(1);
              }}
            >
              <option value="">Todas formas de pagamento</option>
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {PAYMENT_METHOD_LABELS[pm]}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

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
              : 'Comece registrando sua primeira movimentação ou compra parcelada neste mês.'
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
          {/* Desktop Table */}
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
            </Table>
          </Card>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {items.map((tx) => (
              <Card
                key={tx.id}
                className={cn('p-4 space-y-3', tx.status === 'CANCELLED' && 'opacity-65')}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                      style={{ backgroundColor: tx.category.color || '#6366F1' }}
                    >
                      <DynamicCategoryIcon
                        name={tx.category.icon}
                        className="h-4 w-4"
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-medium text-[var(--text)]">
                          {tx.description}
                        </p>
                        {tx.installmentNumber && tx.totalInstallments && (
                          <Badge variant="default" className="tabular-nums">
                            {tx.installmentNumber}/{tx.totalInstallments}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] tabular-nums">
                        {formatIsoDate(
                          dateMode === 'settlement' ? tx.settlementOn : tx.occurredOn,
                        )}{' '}
                        · {tx.category.name} · {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {tx.amountCents === null ? (
                      <Badge variant="pending">A definir</Badge>
                    ) : (
                      <p
                        className={cn(
                          'text-sm font-semibold tabular-nums',
                          tx.type === 'INCOME'
                            ? 'text-[var(--income)]'
                            : 'text-[var(--expense)]',
                        )}
                      >
                        {tx.type === 'INCOME' ? '+' : '-'}{' '}
                        {formatCurrency(tx.amountCents)}
                      </p>
                    )}
                    <div className="mt-1">
                      <Badge variant={getStatusBadgeVariant(tx.status)}>
                        {TRANSACTION_STATUS_LABELS[tx.status]}
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1.5 border-t border-[var(--border)] pt-2.5">
                  {tx.status === 'PENDING' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmTarget(tx)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--income)]" />
                      Confirmar
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingTx(tx);
                      setTxModalOpen(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </Button>
                  {tx.status !== 'CANCELLED' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setCancelTarget(tx)}
                    >
                      <Ban className="h-3.5 w-3.5 text-[var(--pending)]" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteTarget(tx)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--expense)]" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          {/* Pagination */}
          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs">
              <span className="text-[var(--text-muted)] tabular-nums">
                Página <strong className="text-[var(--text)]">{meta.page}</strong> de{' '}
                <strong className="text-[var(--text)]">{meta.totalPages}</strong> ·{' '}
                {meta.total} {meta.total === 1 ? 'registro' : 'registros'}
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
