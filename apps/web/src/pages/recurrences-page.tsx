import { useEffect, useMemo, useState } from 'react';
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
import { ConfirmDialog, EmptyState } from '@/components/ui/empty-state';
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
  PaymentMethod,
  RecurrenceFrequency,
  RecurrenceIntervalUnit,
  RecurrenceRuleDto,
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

const FREQUENCIES: RecurrenceFrequency[] = [
  'MONTHLY',
  'WEEKLY',
  'DAILY',
  'YEARLY',
  'CUSTOM',
];

const INTERVAL_UNITS: RecurrenceIntervalUnit[] = ['DAY', 'WEEK', 'MONTH', 'YEAR'];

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
  const [formError, setFormError] = useState<string | null>(null);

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
  const accounts = accountsQuery.data ?? [];
  const cards = cardsQuery.data ?? [];

  useEffect(() => {
    if (!modalOpen || categories.length === 0) return;
    if (!categories.some((c) => c.id === categoryId)) {
      setCategoryId(categories[0]?.id ?? '');
    }
  }, [modalOpen, categories, categoryId]);

  const openCreateModal = () => {
    const today = getTodayIsoDate();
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
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (rule: RecurrenceRuleDto) => {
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
    setFormError(null);
    setModalOpen(true);
  };

  const isCredit = paymentMethod === 'CREDIT';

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

    const payload: CreateRecurrenceRequest = {
      type,
      description: trimmedDesc,
      isAmountUndefined,
      defaultAmountCents: isAmountUndefined ? null : defaultAmountCents,
      categoryId,
      accountId: accountId || null,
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
        await updateRecurrence.mutateAsync({ id: editing.id, payload });
        toast.success('Recorrência atualizada com sucesso.');
      } else {
        await createRecurrence.mutateAsync(payload);
        toast.success(
          payload.isActive
            ? 'Recorrência criada e lançamentos do mês atual sincronizados.'
            : 'Regra de recorrência criada (pausada).',
        );
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    }
  };

  const handleToggleActive = async (rule: RecurrenceRuleDto) => {
    try {
      await updateRecurrence.mutateAsync({
        id: rule.id,
        payload: { isActive: !rule.isActive },
      });
      toast.success(rule.isActive ? 'Recorrência pausada.' : 'Recorrência ativada.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteRecurrence.mutateAsync(deleteTarget.id);
      toast.success('Recorrência excluída (lançamentos já gerados foram preservados).');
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
                      onClick={() => setDeleteTarget(rule)}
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
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Recorrência' : 'Nova Regra de Recorrência'}
        description="Gera lançamentos pendentes automaticamente no calendário financeiro."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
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
                      onClick={() => setType(t)}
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
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Forma de Pagamento" htmlFor="rec-payment" required>
              <Select
                id="rec-payment"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {PAYMENT_METHOD_LABELS[pm]}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          {/* Cartão (se CREDIT) + Conta */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {isCredit && (
              <FormField label="Cartão de Crédito" htmlFor="rec-card" required>
                {cards.length > 0 ? (
                  <Select
                    id="rec-card"
                    value={creditCardId}
                    onChange={(e) => setCreditCardId(e.target.value)}
                    required
                  >
                    <option value="">Selecione um cartão...</option>
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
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
                      onClick={() => setModalOpen(false)}
                      className="font-semibold underline"
                    >
                      Cadastrar
                    </Link>
                  </div>
                )}
              </FormField>
            )}

            <FormField
              label="Conta Bancária (opcional)"
              htmlFor="rec-account"
              className={isCredit ? '' : 'sm:col-span-2'}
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
                  </option>
                ))}
              </Select>
            </FormField>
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
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="Excluir Regra de Recorrência"
        description={`Deseja excluir "${deleteTarget?.description ?? ''}"? Lançamentos já materializados no histórico serão preservados.`}
        confirmLabel="Excluir"
        isLoading={deleteRecurrence.isPending}
      />
    </div>
  );
}
