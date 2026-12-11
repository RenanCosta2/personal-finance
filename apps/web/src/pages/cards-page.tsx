import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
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
import { FormField, Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  useAccounts,
  useCardStatements,
  useCloseStatement,
  useCreateCreditCard,
  useCreditCards,
  useDeleteCreditCard,
  usePayStatement,
  useStatementDetail,
  useUpdateCreditCard,
} from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import {
  formatCurrency,
  formatIsoDate,
  formatTimestampLocal,
  formatYearMonth,
  STATEMENT_STATUS_LABELS,
  TRANSACTION_STATUS_LABELS,
} from '@/lib/format';
import { DynamicCategoryIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type { CreditCardDto, StatementStatus } from '@/types/api';

function getStatementBadgeVariant(status: StatementStatus) {
  if (status === 'PAID') return 'income';
  if (status === 'CLOSED') return 'pending';
  return 'info';
}

export function CardsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [includeArchived, setIncludeArchived] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(
    searchParams.get('cardId'),
  );
  const [selectedYear, setSelectedYear] = useState<number>(() =>
    new Date().getFullYear(),
  );
  const [detailStatementId, setDetailStatementId] = useState<string | null>(
    searchParams.get('statementId'),
  );

  // Card form modal state
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardDto | null>(null);
  const [name, setName] = useState('');
  const [lastFourDigits, setLastFourDigits] = useState('');
  const [creditLimitCents, setCreditLimitCents] = useState<number | null>(null);
  const [closingDay, setClosingDay] = useState('10');
  const [dueDay, setDueDay] = useState('17');
  const [accountId, setAccountId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Confirm modals
  const [deleteCardTarget, setDeleteCardTarget] = useState<CreditCardDto | null>(null);
  const [confirmPayOpen, setConfirmPayOpen] = useState(false);

  const cardsQuery = useCreditCards(includeArchived);
  const accountsQuery = useAccounts(false);
  const statementsQuery = useCardStatements(selectedCardId, selectedYear);
  const statementDetailQuery = useStatementDetail(detailStatementId);

  const createCard = useCreateCreditCard();
  const updateCard = useUpdateCreditCard();
  const deleteCard = useDeleteCreditCard();
  const closeStatement = useCloseStatement();
  const payStatement = usePayStatement();

  const cards = useMemo(() => cardsQuery.data ?? [], [cardsQuery.data]);
  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);

  // Seleciona automaticamente o primeiro cartão caso nenhum esteja selecionado
  useEffect(() => {
    if (cards.length === 0) {
      setSelectedCardId(null);
      return;
    }
    if (!selectedCardId || !cards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(cards[0]?.id ?? null);
    }
  }, [cards, selectedCardId]);

  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) ?? null,
    [cards, selectedCardId],
  );

  const openCreateModal = () => {
    setEditingCard(null);
    setName('');
    setLastFourDigits('');
    setCreditLimitCents(null);
    setClosingDay('10');
    setDueDay('17');
    setAccountId('');
    setFormError(null);
    setCardModalOpen(true);
  };

  const openEditModal = (card: CreditCardDto) => {
    setEditingCard(card);
    setName(card.name);
    setLastFourDigits(card.lastFourDigits ?? '');
    setCreditLimitCents(card.creditLimitCents);
    setClosingDay(String(card.closingDay));
    setDueDay(String(card.dueDay));
    setAccountId(card.accountId ?? '');
    setFormError(null);
    setCardModalOpen(true);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const digits = lastFourDigits.trim();
    const cDay = Number.parseInt(closingDay, 10);
    const dDay = Number.parseInt(dueDay, 10);

    if (!trimmedName) {
      setFormError('Informe o nome do cartão.');
      return;
    }
    if (digits && !/^\d{4}$/.test(digits)) {
      setFormError('Os últimos dígitos devem conter exatamente 4 números.');
      return;
    }
    if (!Number.isInteger(cDay) || cDay < 1 || cDay > 31) {
      setFormError('Dia de fechamento deve ser entre 1 e 31.');
      return;
    }
    if (!Number.isInteger(dDay) || dDay < 1 || dDay > 31) {
      setFormError('Dia de vencimento deve ser entre 1 e 31.');
      return;
    }

    const payload = {
      name: trimmedName,
      lastFourDigits: digits ? digits : null,
      creditLimitCents: creditLimitCents && creditLimitCents > 0 ? creditLimitCents : null,
      closingDay: cDay,
      dueDay: dDay,
      accountId: accountId || null,
    };

    try {
      if (editingCard) {
        await updateCard.mutateAsync({ id: editingCard.id, payload });
        toast.success('Cartão atualizado com sucesso.');
      } else {
        const created = await createCard.mutateAsync(payload);
        setSelectedCardId(created.id);
        toast.success('Cartão cadastrado com sucesso.');
      }
      setCardModalOpen(false);
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    }
  };

  const handleToggleArchive = async (card: CreditCardDto) => {
    try {
      await updateCard.mutateAsync({
        id: card.id,
        payload: { isArchived: !card.isArchived },
      });
      toast.success(card.isArchived ? 'Cartão reativado.' : 'Cartão arquivado.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDeleteCard = async () => {
    if (!deleteCardTarget) return;
    try {
      await deleteCard.mutateAsync(deleteCardTarget.id);
      toast.success('Cartão excluído.');
      setDeleteCardTarget(null);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleCloseStatement = async () => {
    if (!detailStatementId) return;
    try {
      await closeStatement.mutateAsync(detailStatementId);
      toast.success('Fatura marcada como fechada.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handlePayStatement = async () => {
    if (!detailStatementId) return;
    try {
      await payStatement.mutateAsync(detailStatementId);
      toast.success('Fatura marcada como paga!');
      setConfirmPayOpen(false);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const closeStatementModal = () => {
    setDetailStatementId(null);
    if (searchParams.has('statementId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('statementId');
      setSearchParams(next, { replace: true });
    }
  };

  const statementDetail = statementDetailQuery.data;
  const isInitialStatementsLoading = statementsQuery.isPending && !statementsQuery.data;
  const isStatementsUpdating =
    Boolean(statementsQuery.data) &&
    (statementsQuery.isPlaceholderData || statementsQuery.isFetching);

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="hidden lg:block">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
            Cartões & Faturas
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Gerencie seus cartões de crédito, acompanhe faturas mensais e registre pagamentos.
          </p>
        </div>

        <div className="flex w-full items-center justify-between gap-2 lg:w-auto lg:justify-end lg:gap-3">
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <Switch
              checked={includeArchived}
              onCheckedChange={setIncludeArchived}
              label="Mostrar arquivados"
            />
            <span>Arquivados</span>
          </label>
          <Button size="sm" className="lg:h-9 lg:px-3.5 lg:text-sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            <span className="sm:hidden">Novo</span>
            <span className="hidden sm:inline">Novo Cartão</span>
          </Button>
        </div>
      </div>

      {/* Cards Grid + Statements Panel */}
      {cardsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-36 w-full" />
          ))}
        </div>
      ) : cards.length === 0 ? (
        <EmptyState
          icon={<CreditCard className="h-5 w-5" />}
          title="Nenhum cartão de crédito cadastrado"
          description="Cadastre seus cartões informando dia de fechamento e vencimento para gerar faturas automaticamente."
          action={
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Cadastrar Primeiro Cartão
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:gap-6 lg:grid-cols-12">
          {/* Left: Cards List (Carrossel horizontal estilo Wallet no mobile, coluna vertical no desktop) */}
          <div className="lg:col-span-5 space-y-2 lg:space-y-3">
            {cards.length > 1 && (
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] lg:hidden">
                <span>Seus cartões ({cards.length})</span>
                <span>Deslize para alternar</span>
              </div>
            )}

            <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1 -mx-3.5 px-3.5 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 lg:block lg:space-y-3 lg:overflow-visible lg:pb-0">
              {cards.map((card) => {
                const isSelected = card.id === selectedCardId;
                const linkedAccount = accounts.find((a) => a.id === card.accountId);

                return (
                  <div
                    key={card.id}
                    onClick={() => setSelectedCardId(card.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedCardId(card.id);
                      }
                    }}
                    className={cn(
                      'w-[272px] shrink-0 snap-start lg:w-auto rounded-xl border p-3.5 lg:p-4 transition-all cursor-pointer',
                      isSelected
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)]/50 shadow-[var(--shadow-sm)]'
                        : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]',
                      card.isArchived && 'opacity-70',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 lg:gap-3 min-w-0">
                        <div className="flex h-9 w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                          <CreditCard className="h-4 w-4 lg:h-5 lg:w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h2 className="truncate text-sm font-semibold text-[var(--text)]">
                              {card.name}
                            </h2>
                            {card.isArchived && <Badge variant="muted">Arquivado</Badge>}
                          </div>
                          <p className="truncate text-[11px] lg:text-xs text-[var(--text-muted)] tabular-nums">
                            {card.lastFourDigits ? `•••• ${card.lastFourDigits}` : 'Sem final'} ·
                            Fecha {card.closingDay} · Vence {card.dueDay}
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="Editar cartão"
                          onClick={() => openEditModal(card)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title={card.isArchived ? 'Desarquivar' : 'Arquivar'}
                          onClick={() => void handleToggleArchive(card)}
                        >
                          {card.isArchived ? (
                            <ArchiveRestore className="h-3.5 w-3.5" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                          title="Excluir cartão"
                          onClick={() => setDeleteCardTarget(card)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="mt-2.5 lg:mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-2 lg:pt-2.5 text-[11px] lg:text-xs">
                      <span className="truncate text-[var(--text-muted)]">
                        {linkedAccount ? linkedAccount.name : 'Sem conta padrão'}
                      </span>
                      <span className="shrink-0 font-medium text-[var(--text)] tabular-nums">
                        {card.creditLimitCents
                          ? formatCurrency(card.creditLimitCents)
                          : 'Sem limite'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Statements for Selected Card */}
          <Card className="lg:col-span-7">
            <CardHeader className="p-4 lg:p-5 flex-row flex-wrap items-center justify-between gap-3 space-y-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <CardTitle className="truncate">
                    Faturas {selectedCard ? `— ${selectedCard.name}` : ''}
                  </CardTitle>
                  {isStatementsUpdating && (
                    <Loader2
                      className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--primary)]"
                      aria-label="Atualizando faturas"
                    />
                  )}
                </div>
                <CardDescription className="hidden sm:block">
                  Selecione uma fatura para consultar os lançamentos ou registrar pagamento
                </CardDescription>
              </div>

              <div className="inline-flex shrink-0 items-center rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedYear((y) => Math.max(2000, y - 1))}
                  aria-label="Ano anterior"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-2.5 sm:px-3 text-xs font-semibold tabular-nums">
                  {selectedYear}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedYear((y) => Math.min(2100, y + 1))}
                  aria-label="Próximo ano"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </CardHeader>

            <CardContent
              className={cn(
                'p-4 pt-0 lg:p-5 lg:pt-0 space-y-2.5 transition-opacity duration-200',
                isStatementsUpdating ? 'opacity-75' : 'opacity-100',
              )}
            >
              {isInitialStatementsLoading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-16 w-full" />
                ))
              ) : (statementsQuery.data ?? []).length === 0 ? (
                <EmptyState
                  icon={<Receipt className="h-5 w-5" />}
                  title={`Nenhuma fatura em ${selectedYear}`}
                  description="As faturas são criadas automaticamente ao lançar compras no crédito neste cartão."
                />
              ) : (
                (statementsQuery.data ?? []).map((st) => {
                  const refMonthStr = `${st.referenceYear}-${String(st.referenceMonth).padStart(2, '0')}`;
                  return (
                    <div
                      key={st.id}
                      onClick={() => setDetailStatementId(st.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDetailStatementId(st.id);
                        }
                      }}
                      className={cn(
                        'flex flex-col gap-2.5 sm:gap-3 rounded-xl border p-3 sm:p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between cursor-pointer',
                        st.status === 'CLOSED'
                          ? 'border-[var(--pending)]/35 bg-[var(--pending-soft)]/20 hover:border-[var(--pending)]/60'
                          : 'border-[var(--border)] bg-[var(--bg)]/60 hover:border-[var(--border-strong)]',
                      )}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 sm:justify-start">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="truncate text-sm font-semibold text-[var(--text)]">
                              {formatYearMonth(refMonthStr)}
                            </span>
                            <Badge variant={getStatementBadgeVariant(st.status)}>
                              {STATEMENT_STATUS_LABELS[st.status]}
                            </Badge>
                          </div>
                          <span className="text-sm font-semibold text-[var(--text)] tabular-nums sm:hidden">
                            {formatCurrency(st.totalAmountCents)}
                          </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-[var(--text-muted)] tabular-nums">
                          Fecha {formatIsoDate(st.closingOn)} · Vence{' '}
                          {formatIsoDate(st.dueOn)} · {st.itemsCount}{' '}
                          {st.itemsCount === 1 ? 'item' : 'itens'}
                        </p>
                      </div>

                      <div
                        className="flex items-center justify-end gap-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="hidden sm:inline text-base font-semibold text-[var(--text)] tabular-nums">
                          {formatCurrency(st.totalAmountCents)}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full sm:w-auto"
                          onClick={() => setDetailStatementId(st.id)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {st.status === 'CLOSED'
                            ? 'Detalhes / Pagar'
                            : st.status === 'OPEN'
                              ? 'Ver Detalhes'
                              : 'Detalhes'}
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Create / Edit Credit Card Modal */}
      <Dialog
        open={cardModalOpen}
        onClose={() => setCardModalOpen(false)}
        title={editingCard ? 'Editar Cartão de Crédito' : 'Novo Cartão de Crédito'}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCardModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="card-form"
              isLoading={createCard.isPending || updateCard.isPending}
            >
              {editingCard ? 'Salvar Alterações' : 'Cadastrar Cartão'}
            </Button>
          </>
        }
      >
        <form id="card-form" onSubmit={handleSaveCard} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3 py-2 text-xs text-[var(--expense)]">
              {formError}
            </div>
          )}

          <FormField label="Nome do Cartão" htmlFor="card-name" required>
            <Input
              id="card-name"
              placeholder="Ex.: Mastercard Black, Nubank Ultravioleta..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Últimos 4 dígitos (opcional)"
              htmlFor="card-digits"
              hint="Nunca informe o número completo."
            >
              <Input
                id="card-digits"
                placeholder="9876"
                maxLength={4}
                inputMode="numeric"
                value={lastFourDigits}
                onChange={(e) =>
                  setLastFourDigits(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                className="tabular-nums"
              />
            </FormField>

            <FormField label="Limite (opcional)" htmlFor="card-limit">
              <CurrencyInput
                id="card-limit"
                valueCents={creditLimitCents}
                onChangeCents={setCreditLimitCents}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <FormField label="Dia de Fechamento" htmlFor="card-closing" required>
              <Input
                id="card-closing"
                type="number"
                min={1}
                max={31}
                value={closingDay}
                onChange={(e) => setClosingDay(e.target.value)}
                className="tabular-nums"
                required
              />
            </FormField>

            <FormField label="Dia de Vencimento" htmlFor="card-due" required>
              <Input
                id="card-due"
                type="number"
                min={1}
                max={31}
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="tabular-nums"
                required
              />
            </FormField>
          </div>

          <FormField label="Conta Padrão para Pagamento (opcional)" htmlFor="card-account">
            <Select
              id="card-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              <option value="">Sem conta padrão</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                  {acc.institution ? ` (${acc.institution})` : ''}
                </option>
              ))}
            </Select>
          </FormField>
        </form>
      </Dialog>

      {/* Statement Detail Modal */}
      <Dialog
        open={Boolean(detailStatementId)}
        onClose={closeStatementModal}
        title={
          statementDetail
            ? `Fatura ${formatYearMonth(`${statementDetail.referenceYear}-${String(statementDetail.referenceMonth).padStart(2, '0')}`)} — ${statementDetail.creditCard.name}`
            : 'Detalhes da Fatura'
        }
        description={
          statementDetail
            ? `Fechamento em ${formatIsoDate(statementDetail.closingOn)} · Vencimento em ${formatIsoDate(statementDetail.dueOn)}`
            : undefined
        }
        size="lg"
        footer={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" onClick={closeStatementModal}>
              Voltar
            </Button>
            {statementDetail && statementDetail.status === 'OPEN' && (
              <Button
                variant="outline"
                onClick={() => void handleCloseStatement()}
                isLoading={closeStatement.isPending}
              >
                <Lock className="h-4 w-4" />
                Fechar Fatura
              </Button>
            )}
            {statementDetail && statementDetail.status !== 'PAID' && (
              <Button
                onClick={() => setConfirmPayOpen(true)}
                disabled={closeStatement.isPending}
              >
                <CheckCircle2 className="h-4 w-4" />
                Marcar Fatura como Paga
              </Button>
            )}
          </div>
        }
      >
        {statementDetailQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : statementDetail ? (
          <div className="space-y-5">
            {/* Summary Banner */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]/50 p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant={getStatementBadgeVariant(statementDetail.status)}>
                    {STATEMENT_STATUS_LABELS[statementDetail.status]}
                  </Badge>
                  <span className="text-xs text-[var(--text-muted)] tabular-nums">
                    {statementDetail.itemsCount}{' '}
                    {statementDetail.itemsCount === 1 ? 'lançamento' : 'lançamentos'}
                  </span>
                </div>
                {statementDetail.status === 'CLOSED' && (
                  <p className="text-xs text-[var(--pending)]">
                    Fatura fechada — pronta para pagamento.
                  </p>
                )}
                {statementDetail.status === 'OPEN' && (
                  <p className="text-xs text-[var(--text-muted)]">
                    Fatura aberta — compras futuras entram até o fechamento.
                  </p>
                )}
                {statementDetail.paidAt && (
                  <p className="text-xs text-[var(--income)]">
                    Paga em {formatTimestampLocal(statementDetail.paidAt)}
                  </p>
                )}
              </div>

              <div className="text-right">
                <p className="text-xs text-[var(--text-muted)]">Total da Fatura</p>
                <p className="text-2xl font-semibold text-[var(--text)] tabular-nums">
                  {formatCurrency(statementDetail.totalAmountCents)}
                </p>
              </div>
            </div>

            {/* Statement Transactions */}
            {statementDetail.transactions.length === 0 ? (
              <EmptyState
                title="Sem lançamentos nesta fatura"
                description="Todas as compras associadas a este ciclo aparecerão listadas aqui."
              />
            ) : (
              <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                {statementDetail.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className={cn(
                      'flex items-center justify-between gap-3 px-4 py-3',
                      tx.status === 'CANCELLED' && 'opacity-55',
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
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
                          Compra em {formatIsoDate(tx.occurredOn)} · {tx.category.name} ·{' '}
                          {TRANSACTION_STATUS_LABELS[tx.status]}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {tx.amountCents === null ? (
                        <Badge variant="pending">A definir</Badge>
                      ) : (
                        <span className="text-sm font-semibold text-[var(--text)] tabular-nums">
                          {formatCurrency(tx.amountCents)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </Dialog>

      {/* Confirm Pay Statement */}
      <ConfirmDialog
        open={confirmPayOpen}
        onClose={() => setConfirmPayOpen(false)}
        onConfirm={() => void handlePayStatement()}
        title="Marcar Fatura como Paga"
        description={`Confirmar o pagamento desta fatura no total de ${statementDetail ? formatCurrency(statementDetail.totalAmountCents) : ''}? Lançamentos pendentes com valor definido vinculados a ela também serão confirmados automaticamente.`}
        confirmLabel="Confirmar Pagamento"
        variant="primary"
        isLoading={payStatement.isPending}
      />

      {/* Confirm Delete Card */}
      <ConfirmDialog
        open={Boolean(deleteCardTarget)}
        onClose={() => setDeleteCardTarget(null)}
        onConfirm={() => void handleDeleteCard()}
        title="Excluir Cartão"
        description={`Tem certeza que deseja excluir o cartão "${deleteCardTarget?.name ?? ''}"? Caso queira manter histórico sem exibir em novos lançamentos, prefira arquivar.`}
        confirmLabel="Excluir"
        isLoading={deleteCard.isPending}
      />
    </div>
  );
}
