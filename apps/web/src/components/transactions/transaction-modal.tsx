import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator, CreditCard, Info } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Dialog } from '@/components/ui/dialog';
import { FormField, Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Tabs } from '@/components/ui/tabs';
import {
  useAccounts,
  useCategories,
  useCreateInstallments,
  useCreateTransaction,
  useCreditCards,
  useUpdateTransaction,
} from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import {
  calculateInstallmentSplit,
  formatCurrency,
  getTodayIsoDate,
  PAYMENT_METHOD_LABELS,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  CreateInstallmentsRequest,
  CreateTransactionRequest,
  PaymentMethod,
  TransactionDto,
  TransactionStatus,
  TransactionType,
  UpdateTransactionRequest,
} from '@/types/api';

export type TransactionModalTab = 'simple' | 'installment';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  transaction?: TransactionDto | null;
  defaultType?: TransactionType;
  defaultStatus?: TransactionStatus;
  defaultOccurredOn?: string;
  defaultSettlementOn?: string;
  initialTab?: TransactionModalTab;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'PIX',
  'DEBIT',
  'CREDIT',
  'CASH',
  'BOLETO',
  'BANK_TRANSFER',
  'OTHER',
];

const MODAL_TABS = [
  { value: 'simple' as const, label: 'Lançamento Simples' },
  { value: 'installment' as const, label: 'Compra Parcelada' },
];

export function TransactionModal({
  open,
  onClose,
  transaction,
  defaultType = 'EXPENSE',
  defaultStatus = 'CONFIRMED',
  defaultOccurredOn,
  defaultSettlementOn,
  initialTab = 'simple',
}: TransactionModalProps) {
  const isEditing = Boolean(transaction);
  const [activeTab, setActiveTab] = useState<TransactionModalTab>(initialTab);

  // --- Estado do fluxo Simples / Edição ---
  const [type, setType] = useState<TransactionType>(defaultType);
  const [status, setStatus] = useState<TransactionStatus>('CONFIRMED');
  const [isUndefinedAmount, setIsUndefinedAmount] = useState(false);
  const [amountCents, setAmountCents] = useState<number | null>(null);
  const [description, setDescription] = useState('');
  const [occurredOn, setOccurredOn] = useState(getTodayIsoDate());
  const [settlementOn, setSettlementOn] = useState(getTodayIsoDate());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PIX');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [creditCardId, setCreditCardId] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // --- Estado do fluxo Compra Parcelada ---
  const [instDescription, setInstDescription] = useState('');
  const [instTotalAmountCents, setInstTotalAmountCents] = useState<number | null>(null);
  const [instTotalInstallments, setInstTotalInstallments] = useState<string>('3');
  const [instPurchaseOn, setInstPurchaseOn] = useState(getTodayIsoDate());
  const [instCreditCardId, setInstCreditCardId] = useState('');
  const [instCategoryId, setInstCategoryId] = useState('');
  const [instStatus, setInstStatus] = useState<'CONFIRMED' | 'PENDING'>('CONFIRMED');
  const [instNotes, setInstNotes] = useState('');
  const [instFormError, setInstFormError] = useState<string | null>(null);

  // Chaves de idempotência preservadas em retries do mesmo payload (independentes por fluxo)
  const simpleIdempotencyRef = useRef<{ key: string; payloadSignature: string | null }>({
    key: crypto.randomUUID(),
    payloadSignature: null,
  });
  const instIdempotencyRef = useRef<{ key: string; payloadSignature: string | null }>({
    key: crypto.randomUUID(),
    payloadSignature: null,
  });

  const categoriesQuery = useCategories(type);
  const expenseCategoriesQuery = useCategories('EXPENSE');
  const accountsQuery = useAccounts(false);
  const cardsQuery = useCreditCards(false);

  const createMutation = useCreateTransaction();
  const updateMutation = useUpdateTransaction();
  const createInstallmentsMutation = useCreateInstallments();

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const expenseCategories = useMemo(
    () => expenseCategoriesQuery.data ?? [],
    [expenseCategoriesQuery.data],
  );
  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);
  const cards = useMemo(() => cardsQuery.data ?? [], [cardsQuery.data]);

  // Inicializa o formulário ao abrir o modal
  useEffect(() => {
    if (!open) return;

    const today = getTodayIsoDate();
    setFormError(null);
    setInstFormError(null);

    simpleIdempotencyRef.current = {
      key: crypto.randomUUID(),
      payloadSignature: null,
    };
    instIdempotencyRef.current = {
      key: crypto.randomUUID(),
      payloadSignature: null,
    };

    if (transaction) {
      setActiveTab('simple');
      setType(transaction.type);
      setStatus(transaction.status);
      setIsUndefinedAmount(
        transaction.status === 'PENDING' && transaction.amountCents === null,
      );
      setAmountCents(transaction.amountCents);
      setDescription(transaction.description);
      setOccurredOn(transaction.occurredOn);
      setSettlementOn(transaction.settlementOn);
      setPaymentMethod(transaction.paymentMethod);
      setCategoryId(transaction.categoryId);
      setAccountId(transaction.accountId ?? '');
      setCreditCardId(transaction.creditCardId ?? '');
      setNotes(transaction.notes ?? '');
    } else {
      const occurredDefault = defaultOccurredOn || today;
      const settlementDefault = defaultSettlementOn || occurredDefault;
      setActiveTab(initialTab);
      // Reset Simples
      setType(defaultType);
      setStatus(defaultStatus);
      setIsUndefinedAmount(false);
      setAmountCents(null);
      setDescription('');
      setOccurredOn(occurredDefault);
      setSettlementOn(settlementDefault);
      setPaymentMethod('PIX');
      setCategoryId('');
      setAccountId('');
      setCreditCardId('');
      setNotes('');

      // Reset Parcelamento
      setInstDescription('');
      setInstTotalAmountCents(null);
      setInstTotalInstallments('3');
      setInstPurchaseOn(occurredDefault);
      setInstCreditCardId('');
      setInstCategoryId('');
      setInstStatus(defaultStatus === 'PENDING' ? 'PENDING' : 'CONFIRMED');
      setInstNotes('');
    }
  }, [
    open,
    transaction,
    defaultType,
    defaultStatus,
    defaultOccurredOn,
    defaultSettlementOn,
    initialTab,
  ]);

  // Garante categoria selecionada compatível com o tipo (Simples)
  useEffect(() => {
    if (!open || categories.length === 0) return;
    const stillValid = categories.some((c) => c.id === categoryId);
    if (!stillValid) {
      setCategoryId(categories[0]?.id ?? '');
    }
  }, [open, categories, categoryId]);

  // Garante categoria e cartão padrão selecionados (Parcelamento)
  useEffect(() => {
    if (!open || isEditing) return;
    if (expenseCategories.length > 0 && !expenseCategories.some((c) => c.id === instCategoryId)) {
      setInstCategoryId(expenseCategories[0]?.id ?? '');
    }
  }, [open, isEditing, expenseCategories, instCategoryId]);

  useEffect(() => {
    if (!open || isEditing) return;
    if (cards.length > 0 && !cards.some((c) => c.id === instCreditCardId)) {
      setInstCreditCardId(cards[0]?.id ?? '');
    }
  }, [open, isEditing, cards, instCreditCardId]);

  // Se mudar para CONFIRMED, desmarca valor indefinido
  useEffect(() => {
    if (status !== 'PENDING' && isUndefinedAmount) {
      setIsUndefinedAmount(false);
    }
  }, [status, isUndefinedAmount]);

  const isCredit = paymentMethod === 'CREDIT';
  const showInstallmentForm = !isEditing && activeTab === 'installment';

  const parsedInstallments = Number.parseInt(instTotalInstallments, 10);
  const splitPreview = useMemo(() => {
    if (!instTotalAmountCents || !Number.isInteger(parsedInstallments)) return null;
    if (parsedInstallments < 2 || parsedInstallments > 120) return null;
    return calculateInstallmentSplit(instTotalAmountCents, parsedInstallments);
  }, [instTotalAmountCents, parsedInstallments]);

  const isSubmitting =
    createMutation.isPending ||
    updateMutation.isPending ||
    createInstallmentsMutation.isPending;

  const handleSubmitSimple = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setFormError('Informe uma descrição para a movimentação.');
      return;
    }

    if (!categoryId) {
      setFormError('Selecione uma categoria.');
      return;
    }

    if (isCredit && !creditCardId) {
      setFormError('Selecione o cartão de crédito para pagamentos no crédito.');
      return;
    }

    const effectiveAmount =
      status === 'PENDING' && isUndefinedAmount ? null : amountCents;

    if (status === 'CONFIRMED' && (!effectiveAmount || effectiveAmount <= 0)) {
      setFormError('Lançamentos confirmados exigem um valor maior que zero.');
      return;
    }

    if (
      status === 'PENDING' &&
      !isUndefinedAmount &&
      (!effectiveAmount || effectiveAmount <= 0)
    ) {
      setFormError(
        'Informe um valor maior que zero ou marque "Valor indefinido (definir depois)".',
      );
      return;
    }

    const trimmedNotes = notes.trim();

    try {
      if (isEditing && transaction) {
        const payload: UpdateTransactionRequest = {
          type,
          status,
          amountCents: effectiveAmount,
          description: trimmedDesc,
          notes: trimmedNotes ? trimmedNotes : null,
          occurredOn,
          paymentMethod,
          categoryId,
          accountId: accountId || null,
          creditCardId: isCredit ? creditCardId : null,
        };
        if (!isCredit && settlementOn) {
          payload.settlementOn = settlementOn;
        }

        await updateMutation.mutateAsync({ id: transaction.id, payload });
        toast.success('Movimentação atualizada com sucesso.');
        onClose();
      } else {
        const payload: CreateTransactionRequest = {
          type,
          status,
          amountCents: effectiveAmount,
          description: trimmedDesc,
          notes: trimmedNotes ? trimmedNotes : null,
          occurredOn,
          settlementOn: isCredit ? null : settlementOn || occurredOn,
          paymentMethod,
          categoryId,
          accountId: accountId || null,
          creditCardId: isCredit ? creditCardId : null,
        };

        const signature = JSON.stringify(payload);
        if (
          simpleIdempotencyRef.current.payloadSignature &&
          simpleIdempotencyRef.current.payloadSignature !== signature
        ) {
          simpleIdempotencyRef.current.key = crypto.randomUUID();
        }
        simpleIdempotencyRef.current.payloadSignature = signature;

        await createMutation.mutateAsync({
          payload,
          idempotencyKey: simpleIdempotencyRef.current.key,
        });
        toast.success('Movimentação criada com sucesso.');
        onClose();
      }
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error));
    }
  };

  const handleSubmitInstallments = async (e: React.FormEvent) => {
    e.preventDefault();
    setInstFormError(null);

    const trimmedDesc = instDescription.trim();
    if (!trimmedDesc) {
      setInstFormError('Informe a descrição da compra.');
      return;
    }
    if (!instTotalAmountCents || instTotalAmountCents <= 0) {
      setInstFormError('Informe o valor total da compra maior que zero.');
      return;
    }
    if (
      !Number.isInteger(parsedInstallments) ||
      parsedInstallments < 2 ||
      parsedInstallments > 120
    ) {
      setInstFormError('O número de parcelas deve estar entre 2 e 120.');
      return;
    }
    if (!instCreditCardId) {
      setInstFormError('Selecione o cartão de crédito.');
      return;
    }
    if (!instCategoryId) {
      setInstFormError('Selecione uma categoria.');
      return;
    }

    const payload: CreateInstallmentsRequest = {
      description: trimmedDesc,
      totalAmountCents: instTotalAmountCents,
      totalInstallments: parsedInstallments,
      purchaseOn: instPurchaseOn,
      categoryId: instCategoryId,
      creditCardId: instCreditCardId,
      status: instStatus,
      notes: instNotes.trim() || null,
    };

    const signature = JSON.stringify(payload);
    if (
      instIdempotencyRef.current.payloadSignature &&
      instIdempotencyRef.current.payloadSignature !== signature
    ) {
      instIdempotencyRef.current.key = crypto.randomUUID();
    }
    instIdempotencyRef.current.payloadSignature = signature;

    try {
      await createInstallmentsMutation.mutateAsync({
        payload,
        idempotencyKey: instIdempotencyRef.current.key,
      });
      toast.success(
        `Compra parcelada em ${parsedInstallments}x lançada nas faturas do cartão.`,
      );
      onClose();
    } catch (error) {
      setInstFormError(getFriendlyErrorMessage(error));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar Movimentação' : 'Nova Movimentação'}
      description={
        isEditing
          ? 'Atualize os dados do lançamento financeiro.'
          : showInstallmentForm
            ? 'Informe o valor total e o sistema dilui exatamente em centavos nas faturas correspondentes.'
            : 'Registre uma receita ou despesa à vista, prevista ou no cartão de crédito.'
      }
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          {showInstallmentForm ? (
            <Button
              type="submit"
              form="installment-form"
              isLoading={createInstallmentsMutation.isPending}
              disabled={cards.length === 0}
            >
              Criar Parcelamento
            </Button>
          ) : (
            <Button
              type="submit"
              form="transaction-form"
              isLoading={createMutation.isPending || updateMutation.isPending}
            >
              {isEditing ? 'Salvar Alterações' : 'Registrar Movimentação'}
            </Button>
          )}
        </>
      }
    >
      {/* Abas unificadas somente no modo de criação */}
      {!isEditing && (
        <div className="mb-5 flex justify-center sm:justify-start">
          <Tabs<TransactionModalTab>
            options={MODAL_TABS}
            value={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              setFormError(null);
              setInstFormError(null);
            }}
            className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex"
          />
        </div>
      )}

      {showInstallmentForm ? (
        <form id="installment-form" onSubmit={handleSubmitInstallments} className="space-y-4">
          {instFormError && (
            <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]">
              {instFormError}
            </div>
          )}

          <FormField label="Descrição da Compra" htmlFor="inst-desc" required>
            <Input
              id="inst-desc"
              placeholder="Ex.: Monitor 4K, Notebook, Passagem aérea..."
              value={instDescription}
              onChange={(e) => setInstDescription(e.target.value)}
              maxLength={255}
              required
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField
              label="Valor Total da Compra"
              htmlFor="inst-total"
              required
              className="sm:col-span-2"
            >
              <CurrencyInput
                id="inst-total"
                valueCents={instTotalAmountCents}
                onChangeCents={setInstTotalAmountCents}
              />
            </FormField>

            <FormField label="Parcelas (2 a 120)" htmlFor="inst-count" required>
              <Input
                id="inst-count"
                type="number"
                min={2}
                max={120}
                step={1}
                value={instTotalInstallments}
                onChange={(e) => setInstTotalInstallments(e.target.value)}
                className="tabular-nums"
                required
              />
            </FormField>
          </div>

          {/* Prévia em Tempo Real da Divisão Exata em Centavos */}
          {splitPreview && instTotalAmountCents !== null && (
            <div className="rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] p-3.5">
              <div className="flex items-start gap-2.5">
                <Calculator className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-[var(--text)]">
                    Prévia exata das parcelas (sem erro de arredondamento)
                  </p>
                  <p className="text-[var(--text-secondary)] tabular-nums">
                    {splitPreview.hasRemainder ? (
                      <>
                        <strong>
                          1ª parcela de {formatCurrency(splitPreview.firstInstallmentCents)}
                        </strong>{' '}
                        + {splitPreview.remainingCount}x de{' '}
                        <strong>
                          {formatCurrency(splitPreview.remainingInstallmentCents)}
                        </strong>
                      </>
                    ) : (
                      <strong>
                        {parsedInstallments}x de{' '}
                        {formatCurrency(splitPreview.firstInstallmentCents)}
                      </strong>
                    )}
                    <span className="ml-2 text-[var(--text-muted)]">
                      (Total: {formatCurrency(instTotalAmountCents)})
                    </span>
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Data da Compra" htmlFor="inst-date" required>
              <Input
                id="inst-date"
                type="date"
                value={instPurchaseOn}
                onChange={(e) => setInstPurchaseOn(e.target.value)}
                className="tabular-nums"
                required
              />
            </FormField>

            <FormField label="Status das Parcelas" htmlFor="inst-status">
              <Select
                id="inst-status"
                value={instStatus}
                onChange={(e) => setInstStatus(e.target.value as 'CONFIRMED' | 'PENDING')}
              >
                <option value="CONFIRMED">Confirmadas</option>
                <option value="PENDING">Pendentes (previstas)</option>
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Cartão de Crédito" htmlFor="inst-card" required>
              {cards.length > 0 ? (
                <Select
                  id="inst-card"
                  value={instCreditCardId}
                  onChange={(e) => setInstCreditCardId(e.target.value)}
                  required
                >
                  <option value="">Selecione um cartão...</option>
                  {cards.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.name}
                      {card.lastFourDigits ? ` •••• ${card.lastFourDigits}` : ''}
                    </option>
                  ))}
                </Select>
              ) : (
                <div className="flex items-center justify-between rounded-lg border border-[var(--pending)]/30 bg-[var(--pending-soft)] px-3 py-2 text-xs text-[var(--pending)]">
                  <span className="flex items-center gap-1.5">
                    <CreditCard className="h-3.5 w-3.5" />
                    Cadastre um cartão primeiro
                  </span>
                  <Link
                    to="/cards"
                    onClick={onClose}
                    className="font-semibold underline"
                  >
                    Ir para Cartões
                  </Link>
                </div>
              )}
            </FormField>

            <FormField label="Categoria" htmlFor="inst-category" required>
              <Select
                id="inst-category"
                value={instCategoryId}
                onChange={(e) => setInstCategoryId(e.target.value)}
                required
              >
                {expenseCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <FormField label="Observações (opcional)" htmlFor="inst-notes">
            <Textarea
              id="inst-notes"
              placeholder="Loja, garantia, observações..."
              value={instNotes}
              onChange={(e) => setInstNotes(e.target.value)}
              maxLength={2000}
            />
          </FormField>
        </form>
      ) : (
        <form id="transaction-form" onSubmit={handleSubmitSimple} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]">
              {formError}
            </div>
          )}

          {/* Tipo + Status */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                        'flex h-9 items-center justify-center rounded-lg border text-xs font-medium transition-all duration-150 cursor-pointer',
                        active && t === 'EXPENSE'
                          ? 'border-[var(--expense)] bg-[var(--expense-soft)] text-[var(--expense)]'
                          : active && t === 'INCOME'
                            ? 'border-[var(--income)] bg-[var(--income-soft)] text-[var(--income)]'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]',
                      )}
                    >
                      {t === 'EXPENSE' ? 'Despesa' : 'Receita'}
                    </button>
                  );
                })}
              </div>
            </div>

            <FormField label="Status" htmlFor="tx-status">
              <Select
                id="tx-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TransactionStatus)}
              >
                <option value="CONFIRMED">Confirmada (efetivada)</option>
                <option value="PENDING">Pendente (prevista)</option>
                {isEditing && transaction?.status === 'CANCELLED' && (
                  <option value="CANCELLED">Cancelada</option>
                )}
              </Select>
            </FormField>
          </div>

          {/* Valor + Checkbox Indefinido */}
          <div className="space-y-2.5">
            <FormField
              label="Valor"
              htmlFor="tx-amount"
              required={!isUndefinedAmount}
            >
              <CurrencyInput
                id="tx-amount"
                valueCents={isUndefinedAmount ? null : amountCents}
                onChangeCents={setAmountCents}
                disabled={isUndefinedAmount}
                placeholder={isUndefinedAmount ? 'A definir depois' : '0,00'}
              />
            </FormField>

            {status === 'PENDING' && (
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isUndefinedAmount}
                  onChange={(e) => {
                    setIsUndefinedAmount(e.target.checked);
                    if (e.target.checked) setAmountCents(null);
                  }}
                  className="h-4 w-4 rounded border-[var(--border)] accent-[var(--primary)] cursor-pointer"
                />
                <span>Valor indefinido (definir depois ao confirmar)</span>
              </label>
            )}
          </div>

          {/* Descrição */}
          <FormField label="Descrição" htmlFor="tx-description" required>
            <Input
              id="tx-description"
              placeholder="Ex.: Supermercado, Aluguel, Salário..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={255}
              required
            />
          </FormField>

          {/* Forma de Pagamento + Categoria */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Forma de Pagamento" htmlFor="tx-payment-method" required>
              <Select
                id="tx-payment-method"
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

            <FormField label="Categoria" htmlFor="tx-category" required>
              <Select
                id="tx-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
              >
                {categories.length === 0 && <option value="">Carregando...</option>}
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          {/* Datas */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Data da Ocorrência (Competência)"
              htmlFor="tx-occurred-on"
              required
            >
              <Input
                id="tx-occurred-on"
                type="date"
                value={occurredOn}
                onChange={(e) => {
                  const next = e.target.value;
                  setOccurredOn(next);
                  if (!isEditing && !isCredit && settlementOn === occurredOn) {
                    setSettlementOn(next);
                  }
                }}
                className="tabular-nums"
                required
              />
            </FormField>

            {!isCredit ? (
              <FormField
                label="Data de Liquidação (Caixa)"
                htmlFor="tx-settlement-on"
                hint="Data em que o valor entra/sai do caixa."
              >
                <Input
                  id="tx-settlement-on"
                  type="date"
                  value={settlementOn}
                  onChange={(e) => setSettlementOn(e.target.value)}
                  className="tabular-nums"
                />
              </FormField>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)]/60 p-3 text-xs text-[var(--text-muted)] self-end">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>
                  No crédito, a data de liquidação é vinculada automaticamente ao
                  vencimento da fatura do cartão.
                </span>
              </div>
            )}
          </div>

          {/* Cartão de Crédito ou Conta */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {isCredit ? (
              <FormField
                label="Cartão de Crédito"
                htmlFor="tx-card"
                required
                className="sm:col-span-2"
              >
                {cards.length > 0 ? (
                  <Select
                    id="tx-card"
                    value={creditCardId}
                    onChange={(e) => setCreditCardId(e.target.value)}
                    required
                  >
                    <option value="">Selecione um cartão...</option>
                    {cards.map((card) => (
                      <option key={card.id} value={card.id}>
                        {card.name}
                        {card.lastFourDigits ? ` •••• ${card.lastFourDigits}` : ''} (fecha dia{' '}
                        {card.closingDay} / vence dia {card.dueDay})
                      </option>
                    ))}
                  </Select>
                ) : (
                  <div className="flex items-center justify-between rounded-lg border border-[var(--pending)]/30 bg-[var(--pending-soft)] px-3 py-2 text-xs text-[var(--pending)]">
                    <span className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 shrink-0" />
                      Nenhum cartão ativo cadastrado.
                    </span>
                    <Link
                      to="/cards"
                      onClick={onClose}
                      className="font-semibold underline hover:opacity-80"
                    >
                      Cadastrar cartão
                    </Link>
                  </div>
                )}
              </FormField>
            ) : null}

            <FormField
              label="Conta Bancária (opcional)"
              htmlFor="tx-account"
              className="sm:col-span-2"
            >
              <Select
                id="tx-account"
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
          </div>

          {/* Notas */}
          <FormField label="Observações (opcional)" htmlFor="tx-notes">
            <Textarea
              id="tx-notes"
              placeholder="Detalhes adicionais, número de pedido, referência..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
            />
          </FormField>
        </form>
      )}
    </Dialog>
  );
}
