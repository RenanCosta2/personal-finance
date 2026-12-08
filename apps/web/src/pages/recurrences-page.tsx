import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CreditCard,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField, Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  useAccounts,
  useCategories,
  useCreateRecurrence,
  useCreditCards,
  useDeleteRecurrence,
  useMaterializeRecurrences,
  useRecurrences,
  useUpdateRecurrence,
} from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import {
  formatCurrency,
  formatIsoDate,
  getCurrentYearMonth,
  getEndOfYearMonth,
  getTodayIsoDate,
  PAYMENT_METHOD_LABELS,
  RECURRENCE_FREQUENCY_LABELS,
  RECURRENCE_INTERVAL_UNIT_LABELS,
} from '@/lib/format';
import { DynamicCategoryIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type {
  CreateRecurrenceRequest,
  DeleteRecurrenceTransactionsMode,
  PaymentMethod,
  RecurrenceFrequency,
  RecurrenceIntervalUnit,
  RecurrenceRuleDto,
  TransactionType,
  UpdateRecurrenceRequest,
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

const FREQUENCIES: RecurrenceFrequency[] = [
  'MONTHLY',
  'WEEKLY',
  'DAILY',
  'YEARLY',
  'CUSTOM',
];

const INTERVAL_UNITS: RecurrenceIntervalUnit[] = ['DAY', 'WEEK', 'MONTH', 'YEAR'];

const DELETE_SCOPE_OPTIONS: Array<{
  value: DeleteRecurrenceTransactionsMode;
  title: string;
  description: string;
  badge?: string;
}> = [
  {
    value: 'PENDING_ONLY',
    title: 'Excluir regra e lançamentos pendentes',
    description:
      'Remove todas as ocorrências pendentes geradas por esta regra e preserva o histórico já confirmado.',
    badge: 'Recomendado',
  },
  {
    value: 'ALL',
    title: 'Excluir regra e todos os lançamentos',
    description:
      'Remove pendências e também lançamentos confirmados vinculados (exceto itens em faturas já pagas).',
  },
  {
    value: 'NONE',
    title: 'Excluir apenas a regra',
    description: 'Mantém todos os lançamentos já gerados no seu histórico.',
  },
];

function formatFrequencySummary(rule: RecurrenceRuleDto): string {
  if (rule.frequency === 'CUSTOM' && rule.intervalUnit) {
    return `A cada ${rule.intervalValue} ${RECURRENCE_INTERVAL_UNIT_LABELS[rule.intervalUnit].toLowerCase()}`;
  }
  const base = RECURRENCE_FREQUENCY_LABELS[rule.frequency];
  if (rule.intervalValue > 1) {
    return `${base} (a cada ${rule.intervalValue})`;
  }
  if (rule.frequency === 'MONTHLY' && rule.dayOfMonth) {
    return `Mensal (dia ${rule.dayOfMonth})`;
  }
  return base;
}

export function RecurrencesPage() {
  const [includeInactive, setIncludeInactive] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurrenceRuleDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RecurrenceRuleDto | null>(null);
  const [deleteScope, setDeleteScope] =
    useState<DeleteRecurrenceTransactionsMode>('PENDING_ONLY');

  // Form states
  const [type, setType] = useState<TransactionType>('EXPENSE');
  const [description, setDescription] = useState('');
  const [isAmountUndefined, setIsAmountUndefined] = useState(false);
  const [defaultAmountCents, setDefaultAmountCents] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PIX');
  const [accountId, setAccountId] = useState('');
  const [creditCardId, setCreditCardId] = useState('');
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('MONTHLY');
  const [intervalValue, setIntervalValue] = useState('1');
  const [intervalUnit, setIntervalUnit] = useState<RecurrenceIntervalUnit>('MONTH');
  const [startOn, setStartOn] = useState(getTodayIsoDate());
  const [endOn, setEndOn] = useState('');
  const [dayOfMonth, setDayOfMonth] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [syncPending, setSyncPending] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Evita sobrescrever categoryId na hidratação inicial em modo edição
  const typeChangedByUserRef = useRef(false);

  const recurrencesQuery = useRecurrences(includeInactive);
  const categoriesQuery = useCategories(type);
  const accountsQuery = useAccounts(false);
  const cardsQuery = useCreditCards(false);

  const createRecurrence = useCreateRecurrence();
  const updateRecurrence = useUpdateRecurrence();
  const deleteRecurrence = useDeleteRecurrence();
  const materializeMutation = useMaterializeRecurrences();

  const rules = recurrencesQuery.data ?? [];
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);
  const cards = useMemo(() => cardsQuery.data ?? [], [cardsQuery.data]);

  // Fallback seguro de categoria:
  // - Em criação: seleciona a primeira categoria válida assim que o tipo carregar.
  // - Em edição: preserva sempre editing.categoryId; só reconcilia após troca manual de tipo.
  useEffect(() => {
    if (!modalOpen || categoriesQuery.isFetching || categories.length === 0) return;

    const categoriesMatchType = categories.every(
      (c) => c.type === type || c.type === 'BOTH',
    );
    if (!categoriesMatchType) return;

    if (!editing) {
      const stillValid = categories.some((c) => c.id === categoryId);
      if (!categoryId || !stillValid) {
        setCategoryId(categories[0]?.id ?? '');
      }
      return;
    }

    if (typeChangedByUserRef.current) {
      const stillValid = categories.some((c) => c.id === categoryId);
      if (!stillValid) {
        if (type === editing.type) {
          setCategoryId(editing.categoryId);
        } else {
          setCategoryId(categories[0]?.id ?? '');
        }
      }
      typeChangedByUserRef.current = false;
    }
  }, [modalOpen, editing, type, categories, categoriesQuery.isFetching, categoryId]);

  // Auto-seleciona o primeiro cartão ativo se pagamento for CREDIT e nenhum cartão estiver selecionado
  useEffect(() => {
    if (!modalOpen) return;
    if (editing && editing.creditCardId) return;
    if (paymentMethod === 'CREDIT' && !creditCardId && cards.length > 0) {
      setCreditCardId(cards[0]?.id ?? '');
    }
  }, [modalOpen, editing, paymentMethod, creditCardId, cards]);

  const isCredit = paymentMethod === 'CREDIT';

  const selectedCard = useMemo(
    () => cards.find((c) => c.id === creditCardId) ?? null,
    [cards, creditCardId],
  );

  const linkedCardAccount = useMemo(() => {
    if (!selectedCard?.accountId) return null;
    return accounts.find((a) => a.id === selectedCard.accountId) ?? null;
  }, [selectedCard, accounts]);

  const fallbackCategory = useMemo(() => {
    if (!editing) return null;
    if (categoryId !== editing.categoryId) return null;
    if (categories.some((c) => c.id === editing.categoryId)) return null;
    return editing.category;
  }, [editing, categoryId, categories]);

  const fallbackCard = useMemo(() => {
    if (!editing?.creditCard) return null;
    if (creditCardId !== editing.creditCard.id) return null;
    if (cards.some((c) => c.id === editing.creditCard?.id)) return null;
    return editing.creditCard;
  }, [editing, creditCardId, cards]);

  const handleCloseModal = () => {
    typeChangedByUserRef.current = false;
    setModalOpen(false);
  };

  const handleTypeChange = (nextType: TransactionType) => {
    if (nextType === type) return;
    typeChangedByUserRef.current = true;
    setType(nextType);
  };

  const handlePaymentMethodChange = (nextMethod: PaymentMethod) => {
    setPaymentMethod(nextMethod);
    if (nextMethod === 'CREDIT' && !creditCardId && cards.length > 0) {
      setCreditCardId(cards[0]?.id ?? '');
    }
  };

  const openCreateModal = () => {
    const today = getTodayIsoDate();
    typeChangedByUserRef.current = false;
    setEditing(null);
    setType('EXPENSE');
    setDescription('');
    setIsAmountUndefined(false);
    setDefaultAmountCents(null);
    setCategoryId('');
    setPaymentMethod('PIX');
    setAccountId('');
    setCreditCardId('');
    setFrequency('MONTHLY');
    setIntervalValue('1');
    setIntervalUnit('MONTH');
    setStartOn(today);
    setEndOn('');
    setDayOfMonth(String(Number.parseInt(today.split('-')[2] ?? '1', 10)));
    setIsActive(true);
    setSyncPending(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (rule: RecurrenceRuleDto) => {
    typeChangedByUserRef.current = false;
    setEditing(rule);
    setType(rule.type);
    setDescription(rule.description);
    setIsAmountUndefined(rule.isAmountUndefined);
    setDefaultAmountCents(rule.defaultAmountCents);
    setCategoryId(rule.categoryId);
    setPaymentMethod(rule.paymentMethod);
    setAccountId(rule.accountId ?? '');
    setCreditCardId(rule.creditCardId ?? '');
    setFrequency(rule.frequency);
    setIntervalValue(String(rule.intervalValue));
    setIntervalUnit(rule.intervalUnit ?? 'MONTH');
    setStartOn(rule.startOn);
    setEndOn(rule.endOn ?? '');
    setDayOfMonth(rule.dayOfMonth !== null ? String(rule.dayOfMonth) : '');
    setIsActive(rule.isActive);
    setSyncPending(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openDeleteModal = (rule: RecurrenceRuleDto) => {
    setDeleteScope('PENDING_ONLY');
    setDeleteTarget(rule);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setFormError('Informe a descrição da recorrência.');
      return;
    }

    if (!isAmountUndefined && (!defaultAmountCents || defaultAmountCents <= 0)) {
      setFormError(
        'Informe um valor padrão maior que zero ou ative "Valor indefinido / variável".',
      );
      return;
    }

    if (!categoryId) {
      setFormError('Selecione uma categoria.');
      return;
    }

    if (isCredit && !creditCardId) {
      setFormError('Pagamentos no crédito exigem selecionar um cartão de crédito.');
      return;
    }

    const parsedInterval = Number.parseInt(intervalValue, 10);
    if (!Number.isInteger(parsedInterval) || parsedInterval < 1 || parsedInterval > 365) {
      setFormError('O intervalo deve estar entre 1 e 365.');
      return;
    }

    const parsedDayOfMonth = dayOfMonth.trim()
      ? Number.parseInt(dayOfMonth.trim(), 10)
      : null;

    if (
      parsedDayOfMonth !== null &&
      (!Number.isInteger(parsedDayOfMonth) || parsedDayOfMonth < 1 || parsedDayOfMonth > 31)
    ) {
      setFormError('Dia do mês deve ser entre 1 e 31.');
      return;
    }

    if (endOn && endOn < startOn) {
      setFormError('A data final deve ser igual ou posterior à data inicial.');
      return;
    }

    const basePayload = {
      type,
      description: trimmedDesc,
      isAmountUndefined,
      defaultAmountCents: isAmountUndefined ? null : defaultAmountCents,
      categoryId,
      creditCardId: isCredit ? creditCardId : null,
      paymentMethod,
      frequency,
      intervalValue: parsedInterval,
      intervalUnit: frequency === 'CUSTOM' ? intervalUnit : null,
      startOn,
      endOn: endOn || null,
      dayOfMonth:
        frequency === 'MONTHLY' || frequency === 'YEARLY' || frequency === 'CUSTOM'
          ? parsedDayOfMonth
          : null,
      isActive,
    };

    try {
      if (editing) {
        const resolvedCreditAccountId = selectedCard
          ? (selectedCard.accountId ?? null)
          : editing.creditCardId === creditCardId
            ? editing.accountId
            : null;

        const updatePayload: UpdateRecurrenceRequest = {
          ...basePayload,
          accountId: isCredit ? resolvedCreditAccountId : accountId || null,
          syncPending,
        };

        const result = await updateRecurrence.mutateAsync({
          id: editing.id,
          payload: updatePayload,
        });

        const { updatedPendingCount, deletedPendingCount, recreatedPendingCount } =
          result.sync;

        if (!syncPending) {
          toast.success(
            'Recorrência atualizada (lançamentos pendentes anteriores mantidos).',
          );
        } else if (recreatedPendingCount > 0) {
          toast.success(
            `Recorrência atualizada e ${recreatedPendingCount} ${recreatedPendingCount === 1 ? 'pendência recriada' : 'pendências recriadas'}.`,
          );
        } else if (updatedPendingCount > 0) {
          toast.success(
            `Recorrência atualizada e ${updatedPendingCount} ${updatedPendingCount === 1 ? 'pendência sincronizada' : 'pendências sincronizadas'}.`,
          );
        } else if (deletedPendingCount > 0) {
          toast.success(
            `Recorrência atualizada e ${deletedPendingCount} ${deletedPendingCount === 1 ? 'lançamento pendente removido' : 'lançamentos pendentes removidos'}.`,
          );
        } else {
          toast.success('Recorrência atualizada com sucesso.');
        }
      } else {
        // Quando CREDIT, omitimos accountId para herança automática da conta padrão do cartão na API
        const createPayload: CreateRecurrenceRequest = {
          ...basePayload,
          ...(isCredit ? {} : { accountId: accountId || null }),
        };

        await createRecurrence.mutateAsync(createPayload);
        toast.success(
          createPayload.isActive
            ? 'Recorrência criada e lançamentos do mês atual sincronizados.'
            : 'Regra de recorrência criada (pausada).',
        );
      }
      handleCloseModal();
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    }
  };

  const handleToggleActive = async (rule: RecurrenceRuleDto) => {
    const nextIsActive = !rule.isActive;
    try {
      const result = await updateRecurrence.mutateAsync({
        id: rule.id,
        payload: { isActive: nextIsActive, syncPending: true },
      });

      const { deletedPendingCount, recreatedPendingCount } = result.sync;

      if (!nextIsActive) {
        if (deletedPendingCount > 0) {
          toast.success(
            `Recorrência pausada e ${deletedPendingCount} ${deletedPendingCount === 1 ? 'lançamento pendente removido' : 'lançamentos pendentes removidos'}.`,
          );
        } else {
          toast.success('Recorrência pausada.');
        }
      } else if (recreatedPendingCount > 0) {
        toast.success(
          `Recorrência ativada e ${recreatedPendingCount} ${recreatedPendingCount === 1 ? 'pendência sincronizada' : 'pendências sincronizadas'}.`,
        );
      } else {
        toast.success('Recorrência ativada.');
      }
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const result = await deleteRecurrence.mutateAsync({
        id: deleteTarget.id,
        deleteTransactions: deleteScope,
      });

      const preservedNote =
        result.preservedPaidTransactionsCount > 0
          ? ` ${result.preservedPaidTransactionsCount} ${result.preservedPaidTransactionsCount === 1 ? 'item em fatura paga foi preservado' : 'itens em fatura paga foram preservados'}.`
          : '';

      if (result.deleteTransactions === 'NONE') {
        toast.success('Recorrência excluída (lançamentos já gerados foram preservados).');
      } else if (result.deletedTransactionsCount > 0) {
        toast.success(
          `Recorrência excluída e ${result.deletedTransactionsCount} ${result.deletedTransactionsCount === 1 ? 'lançamento removido' : 'lançamentos removidos'}.${preservedNote}`,
        );
      } else {
        toast.success(`Recorrência excluída.${preservedNote}`);
      }

      setDeleteTarget(null);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleMaterializeMonth = async () => {
    const until = getEndOfYearMonth(getCurrentYearMonth());
    try {
      const result = await materializeMutation.mutateAsync(until);
      if (result.createdCount > 0) {
        toast.success(
          `${result.createdCount} ${result.createdCount === 1 ? 'pendência gerada' : 'pendências geradas'} até ${formatIsoDate(result.until)} (${result.skippedCount} já existentes).`,
        );
      } else {
        toast.info(
          `Nenhuma nova pendência para gerar até ${formatIsoDate(result.until)} (${result.skippedCount} já existentes).`,
        );
      }
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
            Recorrências
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Automatize contas fixas, assinaturas, salário e despesas variáveis mensais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer mr-1">
            <Switch
              checked={includeInactive}
              onCheckedChange={setIncludeInactive}
              label="Mostrar pausadas"
            />
            <span>Mostrar pausadas</span>
          </label>

          <Button
            variant="outline"
            size="sm"
            isLoading={materializeMutation.isPending}
            onClick={() => void handleMaterializeMonth()}
            title="Força a atualização imediata das ocorrências pendentes do mês atual"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            Sincronizar mês atual
          </Button>

          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Nova Recorrência
          </Button>
        </div>
      </div>

      {/* Bloco informativo didático */}
      <div className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
        <p className="leading-relaxed">
          <strong className="font-medium text-[var(--text)]">Como funciona:</strong>{' '}
          Recorrências são modelos automáticos (contas fixas ou receitas periódicas). O
          sistema cria os lançamentos pendentes automaticamente sempre que você acessa o
          mês no Dashboard ou em Movimentações.
        </p>
      </div>

      {/* Rules List */}
      {recurrencesQuery.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : rules.length === 0 ? (
        <EmptyState
          icon={<Repeat className="h-5 w-5" />}
          title="Nenhuma regra de recorrência"
          description="Cadastre contas recorrentes como aluguel, energia, internet ou salário para gerar pendências automaticamente."
          action={
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Criar Primeira Recorrência
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {rules.map((rule) => (
            <Card
              key={rule.id}
              className={cn(
                'transition-colors hover:border-[var(--border-strong)]',
                !rule.isActive && 'opacity-65',
              )}
            >
              <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: rule.category.color || '#6366F1' }}
                  >
                    <DynamicCategoryIcon
                      name={rule.category.icon}
                      className="h-5 w-5"
                    />
                  </span>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-sm font-semibold text-[var(--text)]">
                        {rule.description}
                      </h2>
                      <Badge variant={rule.isActive ? 'income' : 'muted'}>
                        {rule.isActive ? 'Ativa' : 'Pausada'}
                      </Badge>
                      <Badge variant="outline">{formatFrequencySummary(rule)}</Badge>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] tabular-nums">
                      {rule.category.name} · {PAYMENT_METHOD_LABELS[rule.paymentMethod]}
                      {rule.creditCard ? ` (${rule.creditCard.name})` : ''}
                      {rule.account ? ` · ${rule.account.name}` : ''} · Início:{' '}
                      {formatIsoDate(rule.startOn)}
                      {rule.endOn ? ` até ${formatIsoDate(rule.endOn)}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pl-13 sm:pl-0">
                  <div className="text-right">
                    {rule.isAmountUndefined || rule.defaultAmountCents === null ? (
                      <Badge variant="pending">Valor variável</Badge>
                    ) : (
                      <span
                        className={cn(
                          'text-sm font-semibold tabular-nums',
                          rule.type === 'INCOME'
                            ? 'text-[var(--income)]'
                            : 'text-[var(--expense)]',
                        )}
                      >
                        {rule.type === 'INCOME' ? '+' : '-'}{' '}
                        {formatCurrency(rule.defaultAmountCents)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Switch
                      checked={rule.isActive}
                      onCheckedChange={() => void handleToggleActive(rule)}
                      label={rule.isActive ? 'Pausar recorrência' : 'Ativar recorrência'}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      title="Editar recorrência"
                      onClick={() => openEditModal(rule)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                      title="Excluir recorrência"
                      onClick={() => openDeleteModal(rule)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Dialog
        open={modalOpen}
        onClose={handleCloseModal}
        title={editing ? 'Editar Recorrência' : 'Nova Regra de Recorrência'}
        description="Gera lançamentos pendentes automaticamente no calendário financeiro."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={handleCloseModal}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="recurrence-form"
              isLoading={createRecurrence.isPending || updateRecurrence.isPending}
            >
              {editing ? 'Salvar Alterações' : 'Criar Recorrência'}
            </Button>
          </>
        }
      >
        <form id="recurrence-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3 py-2 text-xs text-[var(--expense)]">
              {formError}
            </div>
          )}

          {/* Tipo + Ativa */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-end">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                Tipo
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['EXPENSE', 'INCOME'] as const).map((t) => {
                  const active = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleTypeChange(t)}
                      className={cn(
                        'flex h-9 items-center justify-center rounded-lg border text-xs font-medium transition-colors cursor-pointer',
                        active && t === 'EXPENSE'
                          ? 'border-[var(--expense)] bg-[var(--expense-soft)] text-[var(--expense)]'
                          : active && t === 'INCOME'
                            ? 'border-[var(--income)] bg-[var(--income-soft)] text-[var(--income)]'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)]',
                      )}
                    >
                      {t === 'EXPENSE' ? 'Despesa' : 'Receita'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex h-9 items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Regra ativa
              </span>
              <Switch
                checked={isActive}
                onCheckedChange={setIsActive}
                label="Ativar ou pausar regra"
              />
            </div>
          </div>

          <FormField label="Descrição" htmlFor="rec-desc" required>
            <Input
              id="rec-desc"
              placeholder="Ex.: Aluguel, Conta de Energia, Salário..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={255}
              required
            />
          </FormField>

          {/* Valor Variável / Padrão */}
          <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[var(--text)]">
                  Valor indefinido / variável
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Ideal para contas que mudam todo mês (luz, água, gás).
                </p>
              </div>
              <Switch
                checked={isAmountUndefined}
                onCheckedChange={(checked) => {
                  setIsAmountUndefined(checked);
                  if (checked) setDefaultAmountCents(null);
                }}
                label="Valor indefinido / variável"
              />
            </div>

            {!isAmountUndefined && (
              <FormField label="Valor Padrão" htmlFor="rec-amount" required>
                <CurrencyInput
                  id="rec-amount"
                  valueCents={defaultAmountCents}
                  onChangeCents={setDefaultAmountCents}
                />
              </FormField>
            )}
          </div>

          {/* Categoria + Pagamento */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Categoria" htmlFor="rec-category" required>
              <Select
                id="rec-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
              >
                {fallbackCategory && (
                  <option value={fallbackCategory.id}>
                    {fallbackCategory.name}
                  </option>
                )}
                {categories.length === 0 && !fallbackCategory && (
                  <option value="">Carregando...</option>
                )}
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              label="Forma de Pagamento"
              htmlFor="rec-payment"
              required
              hint="Cartão de Crédito vincula as ocorrências a um cartão e sua fatura."
            >
              <Select
                id="rec-payment"
                value={paymentMethod}
                onChange={(e) =>
                  handlePaymentMethodChange(e.target.value as PaymentMethod)
                }
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {PAYMENT_METHOD_LABELS[pm]}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          {/* Cartão de Crédito (quando CREDIT) OU Conta Bancária (demais formas) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {isCredit ? (
              <FormField
                label="Cartão de Crédito"
                htmlFor="rec-card"
                required
                className="sm:col-span-2"
                hint={
                  linkedCardAccount
                    ? `Conta vinculada ao cartão: ${linkedCardAccount.name}${linkedCardAccount.institution ? ` (${linkedCardAccount.institution})` : ''} (herdada automaticamente)`
                    : undefined
                }
              >
                {cards.length > 0 || fallbackCard ? (
                  <Select
                    id="rec-card"
                    value={creditCardId}
                    onChange={(e) => setCreditCardId(e.target.value)}
                    required
                  >
                    <option value="">Selecione um cartão...</option>
                    {fallbackCard && (
                      <option value={fallbackCard.id}>
                        {fallbackCard.name}
                        {fallbackCard.lastFourDigits
                          ? ` •••• ${fallbackCard.lastFourDigits}`
                          : ''}{' '}
                        (arquivado)
                      </option>
                    )}
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.lastFourDigits ? ` •••• ${c.lastFourDigits}` : ''}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <div className="flex items-center justify-between rounded-lg border border-[var(--pending)]/30 bg-[var(--pending-soft)] px-3 py-2 text-xs text-[var(--pending)]">
                    <span className="flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5" />
                      Sem cartão ativo
                    </span>
                    <Link
                      to="/cards"
                      onClick={handleCloseModal}
                      className="font-semibold underline"
                    >
                      Cadastrar
                    </Link>
                  </div>
                )}
              </FormField>
            ) : (
              <FormField
                label="Conta Bancária (opcional)"
                htmlFor="rec-account"
                className="sm:col-span-2"
              >
                <Select
                  id="rec-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  <option value="">Sem conta vinculada</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                      {acc.institution ? ` (${acc.institution})` : ''}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
          </div>

          {/* Frequência + Intervalo */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField label="Frequência" htmlFor="rec-freq" required>
              <Select
                id="rec-freq"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurrenceFrequency)}
              >
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {RECURRENCE_FREQUENCY_LABELS[f]}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="A cada (intervalo)" htmlFor="rec-interval" required>
              <Input
                id="rec-interval"
                type="number"
                min={1}
                max={365}
                value={intervalValue}
                onChange={(e) => setIntervalValue(e.target.value)}
                className="tabular-nums"
                required
              />
            </FormField>

            {frequency === 'CUSTOM' ? (
              <FormField label="Unidade" htmlFor="rec-unit" required>
                <Select
                  id="rec-unit"
                  value={intervalUnit}
                  onChange={(e) =>
                    setIntervalUnit(e.target.value as RecurrenceIntervalUnit)
                  }
                >
                  {INTERVAL_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {RECURRENCE_INTERVAL_UNIT_LABELS[u]}
                    </option>
                  ))}
                </Select>
              </FormField>
            ) : (
              <FormField
                label="Dia do mês (opcional)"
                htmlFor="rec-dom"
                hint="1 a 31 (para mensais/anuais)"
              >
                <Input
                  id="rec-dom"
                  type="number"
                  min={1}
                  max={31}
                  placeholder="Ex.: 5"
                  disabled={frequency === 'DAILY' || frequency === 'WEEKLY'}
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(e.target.value)}
                  className="tabular-nums"
                />
              </FormField>
            )}
          </div>

          {/* Datas Início / Fim */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Data de Início" htmlFor="rec-start" required>
              <Input
                id="rec-start"
                type="date"
                value={startOn}
                onChange={(e) => setStartOn(e.target.value)}
                className="tabular-nums"
                required
              />
            </FormField>

            <FormField
              label="Data de Término (opcional)"
              htmlFor="rec-end"
              hint="Deixe vazio para recorrência contínua."
            >
              <Input
                id="rec-end"
                type="date"
                value={endOn}
                onChange={(e) => setEndOn(e.target.value)}
                className="tabular-nums"
              />
            </FormField>
          </div>

          {/* Sincronização de pendências (somente edição) */}
          {editing && (
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-3.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncPending}
                onChange={(e) => setSyncPending(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--border)] accent-[var(--primary)] cursor-pointer"
              />
              <div className="space-y-0.5">
                <p className="text-xs font-medium text-[var(--text)]">
                  Atualizar lançamentos pendentes já gerados
                </p>
                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Lançamentos já confirmados e faturas pagas nunca são alterados.
                </p>
              </div>
            </label>
          )}
        </form>
      </Dialog>

      {/* Modal de Exclusão com Escolha de Escopo */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir Regra de Recorrência"
        description={
          deleteTarget
            ? `Escolha o que fazer com os lançamentos já gerados por "${deleteTarget.description}".`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteRecurrence.isPending}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleDelete()}
              isLoading={deleteRecurrence.isPending}
            >
              Confirmar Exclusão
            </Button>
          </>
        }
      >
        <div
          role="radiogroup"
          aria-label="Escopo de exclusão dos lançamentos da recorrência"
          className="space-y-2.5"
        >
          {DELETE_SCOPE_OPTIONS.map((option) => {
            const selected = deleteScope === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  'flex items-start gap-3 rounded-xl border p-3.5 transition-all duration-150 cursor-pointer',
                  selected
                    ? option.value === 'ALL'
                      ? 'border-[var(--expense)] bg-[var(--expense-soft)]/60 shadow-[var(--shadow-sm)]'
                      : 'border-[var(--primary)] bg-[var(--primary-soft)]/60 shadow-[var(--shadow-sm)]'
                    : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]',
                )}
              >
                <input
                  type="radio"
                  name="delete-recurrence-scope"
                  value={option.value}
                  checked={selected}
                  onChange={() => setDeleteScope(option.value)}
                  className={cn(
                    'mt-0.5 h-4 w-4 shrink-0 cursor-pointer',
                    option.value === 'ALL'
                      ? 'accent-[var(--expense)]'
                      : 'accent-[var(--primary)]',
                  )}
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[var(--text)]">
                      {option.title}
                    </span>
                    {option.badge && (
                      <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                        {option.badge}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    {option.description}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </Dialog>
    </div>
  );
}
