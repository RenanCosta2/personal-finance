import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calculator,
  CreditCard,
  Info,
  Layers,
  Loader2,
  Lock,
  ReceiptText,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Dialog } from '@/components/ui/dialog';
import { FormField, Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import {
  useAccounts,
  useCategories,
  useCreateInstallments,
  useCreateTransaction,
  useCreditCards,
  useInstallmentGroup,
  useUpdateInstallmentGroup,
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
  UpdateInstallmentGroupRequest,
  UpdateTransactionRequest,
} from '@/types/api';

export type TransactionModalTab = 'simple' | 'installment';
type EditScope = 'group' | 'single';

interface GroupFormSnapshot {
  description: string;
  totalAmountCents: number;
  purchaseOn: string;
  creditCardId: string;
  categoryId: string;
  status: 'CONFIRMED' | 'PENDING';
  notes: string;
}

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
  const isInstallmentTransaction = Boolean(isEditing && transaction?.installmentGroupId);

  const [activeTab, setActiveTab] = useState<TransactionModalTab>(initialTab);
  const [editScope, setEditScope] = useState<EditScope>('group');

  // --- Estado do fluxo Simples / Edição de Parcela Única ---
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

  // --- Estado do fluxo Criação de Compra Parcelada ---
  const [instDescription, setInstDescription] = useState('');
  const [instTotalAmountCents, setInstTotalAmountCents] = useState<number | null>(null);
  const [instTotalInstallments, setInstTotalInstallments] = useState<string>('3');
  const [instPurchaseOn, setInstPurchaseOn] = useState(getTodayIsoDate());
  const [instCreditCardId, setInstCreditCardId] = useState('');
  const [instCategoryId, setInstCategoryId] = useState('');
  const [instStatus, setInstStatus] = useState<'CONFIRMED' | 'PENDING'>('CONFIRMED');
  const [instNotes, setInstNotes] = useState('');
  const [instFormError, setInstFormError] = useState<string | null>(null);

  // --- Estado do fluxo Edição de Grupo de Parcelamento ---
  const [grpDescription, setGrpDescription] = useState('');
  const [grpTotalAmountCents, setGrpTotalAmountCents] = useState<number | null>(null);
  const [grpPurchaseOn, setGrpPurchaseOn] = useState(getTodayIsoDate());
  const [grpCreditCardId, setGrpCreditCardId] = useState('');
  const [grpCategoryId, setGrpCategoryId] = useState('');
  const [grpStatus, setGrpStatus] = useState<'CONFIRMED' | 'PENDING'>('CONFIRMED');
  const [grpNotes, setGrpNotes] = useState('');
  const [grpFormError, setGrpFormError] = useState<string | null>(null);

  // Controle para evitar sobrescrever categoryId na hidratação inicial em modo edição
  const typeChangedByUserRef = useRef(false);
  const hydratedGroupKeyRef = useRef<string | null>(null);
  const initialGroupSnapshotRef = useRef<GroupFormSnapshot | null>(null);

  // Chaves de idempotência preservadas em retries do mesmo payload (independentes por fluxo)
  const simpleIdempotencyRef = useRef<{ key: string; payloadSignature: string | null }>({
    key: crypto.randomUUID(),
    payloadSignature: null,
  });
  const instIdempotencyRef = useRef<{ key: string; payloadSignature: string | null }>({
    key: crypto.randomUUID(),
    payloadSignature: null,
  });

  const isEditingGroup = isInstallmentTransaction && editScope === 'group';
  const showInstallmentCreateForm = !isEditing && activeTab === 'installment';

  const categoriesQuery = useCategories(type);
  const expenseCategoriesQuery = useCategories('EXPENSE');
  const accountsQuery = useAccounts(false);
  const cardsQuery = useCreditCards(false);
  const installmentGroupQuery = useInstallmentGroup(
    transaction?.installmentGroupId ?? null,
    open && isEditingGroup,
  );

  const createMutation = useCreateTransaction();
  const updateMutation = useUpdateTransaction();
  const createInstallmentsMutation = useCreateInstallments();
  const updateInstallmentGroupMutation = useUpdateInstallmentGroup();

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const expenseCategories = useMemo(
    () => expenseCategoriesQuery.data ?? [],
    [expenseCategoriesQuery.data],
  );
  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);
  const cards = useMemo(() => cardsQuery.data ?? [], [cardsQuery.data]);

  const groupDetail = installmentGroupQuery.data;
  const hasPaidStatement = groupDetail?.hasPaidStatement ?? false;

  const activeGroupReferenceTx = useMemo(() => {
    if (!groupDetail) return transaction ?? null;
    return (
      groupDetail.transactions.find((t) => t.status !== 'CANCELLED') ??
      groupDetail.transactions[0] ??
      transaction ??
      null
    );
  }, [groupDetail, transaction]);

  // Inicializa o formulário ao abrir o modal
  useEffect(() => {
    if (!open) {
      hydratedGroupKeyRef.current = null;
      initialGroupSnapshotRef.current = null;
      typeChangedByUserRef.current = false;
      return;
    }

    const today = getTodayIsoDate();
    setFormError(null);
    setInstFormError(null);
    setGrpFormError(null);
    typeChangedByUserRef.current = false;
    hydratedGroupKeyRef.current = null;
    initialGroupSnapshotRef.current = null;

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
      setEditScope(transaction.installmentGroupId ? 'group' : 'single');

      // Hidratação do formulário simples / parcela única (preservando categoryId exato)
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

      // Pré-preenchimento inicial do formulário de grupo até a query responder
      setGrpDescription(transaction.description);
      setGrpTotalAmountCents(null);
      setGrpPurchaseOn(transaction.occurredOn);
      setGrpCreditCardId(transaction.creditCardId ?? '');
      setGrpCategoryId(transaction.categoryId);
      setGrpStatus(transaction.status === 'PENDING' ? 'PENDING' : 'CONFIRMED');
      setGrpNotes(transaction.notes ?? '');
    } else {
      const occurredDefault = defaultOccurredOn || today;
      const settlementDefault = defaultSettlementOn || occurredDefault;
      setActiveTab(initialTab);
      setEditScope('single');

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

  // Hidrata os campos de edição de grupo quando GET /installment-groups/:id carregar
  useEffect(() => {
    if (!open || !isEditingGroup || !groupDetail) return;

    const hydrationKey = `${groupDetail.installmentGroup.id}:${groupDetail.installmentGroup.updatedAt}`;
    if (hydratedGroupKeyRef.current === hydrationKey) return;

    const refTx =
      groupDetail.transactions.find((t) => t.status !== 'CANCELLED') ??
      groupDetail.transactions[0] ??
      transaction ??
      null;

    const nextDescription = groupDetail.installmentGroup.description;
    const nextTotalAmountCents = groupDetail.installmentGroup.totalAmountCents;
    const nextPurchaseOn = groupDetail.installmentGroup.purchaseOn;
    const nextCreditCardId = groupDetail.installmentGroup.creditCardId ?? '';
    const nextCategoryId = refTx?.categoryId ?? transaction?.categoryId ?? '';
    const nextStatus: 'CONFIRMED' | 'PENDING' =
      refTx?.status === 'PENDING' ? 'PENDING' : 'CONFIRMED';
    const nextNotes = refTx?.notes ?? '';

    setGrpDescription(nextDescription);
    setGrpTotalAmountCents(nextTotalAmountCents);
    setGrpPurchaseOn(nextPurchaseOn);
    setGrpCreditCardId(nextCreditCardId);
    setGrpCategoryId(nextCategoryId);
    setGrpStatus(nextStatus);
    setGrpNotes(nextNotes);
    setGrpFormError(null);

    initialGroupSnapshotRef.current = {
      description: nextDescription,
      totalAmountCents: nextTotalAmountCents,
      purchaseOn: nextPurchaseOn,
      creditCardId: nextCreditCardId,
      categoryId: nextCategoryId,
      status: nextStatus,
      notes: nextNotes,
    };
    hydratedGroupKeyRef.current = hydrationKey;
  }, [open, isEditingGroup, groupDetail, transaction]);

  // Fallback seguro de categoria (Simples):
  // - Em criação: seleciona a primeira categoria válida assim que as categorias do tipo carregarem.
  // - Em edição: NUNCA sobrescreve a hidratação inicial; só reconcilia após troca manual de `type`.
  useEffect(() => {
    if (!open || categoriesQuery.isFetching || categories.length === 0) return;

    const categoriesMatchType = categories.every(
      (c) => c.type === type || c.type === 'BOTH',
    );
    if (!categoriesMatchType) return;

    if (!isEditing) {
      const stillValid = categories.some((c) => c.id === categoryId);
      if (!categoryId || !stillValid) {
        setCategoryId(categories[0]?.id ?? '');
      }
      return;
    }

    if (typeChangedByUserRef.current) {
      const stillValid = categories.some((c) => c.id === categoryId);
      if (!stillValid) {
        if (transaction && type === transaction.type) {
          setCategoryId(transaction.categoryId);
        } else {
          setCategoryId(categories[0]?.id ?? '');
        }
      }
      typeChangedByUserRef.current = false;
    }
  }, [
    open,
    isEditing,
    type,
    categories,
    categoriesQuery.isFetching,
    categoryId,
    transaction,
  ]);

  // Garante categoria e cartão padrão selecionados (Criação de Compra Parcelada)
  useEffect(() => {
    if (!open || isEditing) return;
    if (
      expenseCategories.length > 0 &&
      !expenseCategories.some((c) => c.id === instCategoryId)
    ) {
      setInstCategoryId(expenseCategories[0]?.id ?? '');
    }
  }, [open, isEditing, expenseCategories, instCategoryId]);

  useEffect(() => {
    if (!open || isEditing) return;
    if (cards.length > 0 && !cards.some((c) => c.id === instCreditCardId)) {
      setInstCreditCardId(cards[0]?.id ?? '');
    }
  }, [open, isEditing, cards, instCreditCardId]);

  // Auto-seleciona o primeiro cartão ativo se forma de pagamento for CREDIT e nenhum cartão estiver selecionado
  useEffect(() => {
    if (!open || isEditingGroup) return;
    if (isEditing && transaction?.creditCardId) return;
    if (paymentMethod === 'CREDIT' && !creditCardId && cards.length > 0) {
      setCreditCardId(cards[0]?.id ?? '');
    }
  }, [open, isEditing, isEditingGroup, transaction, paymentMethod, creditCardId, cards]);

  // Se mudar para CONFIRMED, desmarca valor indefinido
  useEffect(() => {
    if (status !== 'PENDING' && isUndefinedAmount) {
      setIsUndefinedAmount(false);
    }
  }, [status, isUndefinedAmount]);

  const isCredit = paymentMethod === 'CREDIT';

  // Cartão selecionado + conta padrão vinculada (Simples, Criação Parcelada e Edição de Grupo)
  const selectedSimpleCard = useMemo(
    () => cards.find((c) => c.id === creditCardId) ?? null,
    [cards, creditCardId],
  );
  const linkedSimpleCardAccount = useMemo(() => {
    if (!selectedSimpleCard?.accountId) return null;
    return accounts.find((a) => a.id === selectedSimpleCard.accountId) ?? null;
  }, [selectedSimpleCard, accounts]);

  const selectedInstCard = useMemo(
    () => cards.find((c) => c.id === instCreditCardId) ?? null,
    [cards, instCreditCardId],
  );
  const linkedInstCardAccount = useMemo(() => {
    if (!selectedInstCard?.accountId) return null;
    return accounts.find((a) => a.id === selectedInstCard.accountId) ?? null;
  }, [selectedInstCard, accounts]);

  const selectedGrpCard = useMemo(
    () => cards.find((c) => c.id === grpCreditCardId) ?? null,
    [cards, grpCreditCardId],
  );
  const linkedGrpCardAccount = useMemo(() => {
    if (!selectedGrpCard?.accountId) return null;
    return accounts.find((a) => a.id === selectedGrpCard.accountId) ?? null;
  }, [selectedGrpCard, accounts]);

  // Opções fallback para preservar categoria ou cartão arquivado/fora da lista ativa
  const simpleFallbackCategory = useMemo(() => {
    if (!isEditing || !transaction) return null;
    if (categoryId !== transaction.categoryId) return null;
    if (categories.some((c) => c.id === transaction.categoryId)) return null;
    return transaction.category;
  }, [isEditing, transaction, categoryId, categories]);

  const simpleFallbackCard = useMemo(() => {
    if (!isEditing || !transaction?.creditCard) return null;
    if (creditCardId !== transaction.creditCard.id) return null;
    if (cards.some((c) => c.id === transaction.creditCard?.id)) return null;
    return transaction.creditCard;
  }, [isEditing, transaction, creditCardId, cards]);

  const groupFallbackCategory = useMemo(() => {
    const refCategory = activeGroupReferenceTx?.category ?? transaction?.category ?? null;
    if (!refCategory || grpCategoryId !== refCategory.id) return null;
    if (expenseCategories.some((c) => c.id === refCategory.id)) return null;
    return refCategory;
  }, [activeGroupReferenceTx, transaction, grpCategoryId, expenseCategories]);

  const groupFallbackCard = useMemo(() => {
    const refCard = activeGroupReferenceTx?.creditCard ?? transaction?.creditCard ?? null;
    if (!refCard || grpCreditCardId !== refCard.id) return null;
    if (cards.some((c) => c.id === refCard.id)) return null;
    return refCard;
  }, [activeGroupReferenceTx, transaction, grpCreditCardId, cards]);

  const parsedInstallments = Number.parseInt(instTotalInstallments, 10);
  const splitPreview = useMemo(() => {
    if (!instTotalAmountCents || !Number.isInteger(parsedInstallments)) return null;
    if (parsedInstallments < 2 || parsedInstallments > 120) return null;
    return calculateInstallmentSplit(instTotalAmountCents, parsedInstallments);
  }, [instTotalAmountCents, parsedInstallments]);

  const groupTotalInstallments =
    groupDetail?.installmentGroup.totalInstallments ??
    transaction?.totalInstallments ??
    0;

  const groupSplitPreview = useMemo(() => {
    if (!grpTotalAmountCents || grpTotalAmountCents <= 0) return null;
    if (!Number.isInteger(groupTotalInstallments) || groupTotalInstallments < 1) {
      return null;
    }
    return calculateInstallmentSplit(grpTotalAmountCents, groupTotalInstallments);
  }, [grpTotalAmountCents, groupTotalInstallments]);

  const isSubmitting =
    createMutation.isPending ||
    updateMutation.isPending ||
    createInstallmentsMutation.isPending ||
    updateInstallmentGroupMutation.isPending;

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
        const resolvedCreditAccountId = selectedSimpleCard
          ? (selectedSimpleCard.accountId ?? null)
          : transaction.creditCardId === creditCardId
            ? transaction.accountId
            : null;

        const payload: UpdateTransactionRequest = {
          type,
          status,
          amountCents: effectiveAmount,
          description: trimmedDesc,
          notes: trimmedNotes ? trimmedNotes : null,
          occurredOn,
          paymentMethod,
          categoryId,
          accountId: isCredit ? resolvedCreditAccountId : accountId || null,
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
          creditCardId: isCredit ? creditCardId : null,
          // Quando CREDIT, omitimos accountId para herança automática da conta do cartão na API
          ...(isCredit ? {} : { accountId: accountId || null }),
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

  const handleSubmitEditGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrpFormError(null);

    if (!groupDetail) return;

    const trimmedDesc = grpDescription.trim();
    if (!trimmedDesc) {
      setGrpFormError('Informe a descrição do parcelamento.');
      return;
    }
    if (!grpCategoryId) {
      setGrpFormError('Selecione uma categoria.');
      return;
    }

    if (!hasPaidStatement) {
      if (!grpTotalAmountCents || grpTotalAmountCents <= 0) {
        setGrpFormError('Informe o valor total da compra maior que zero.');
        return;
      }
      if (!grpPurchaseOn) {
        setGrpFormError('Informe a data da compra.');
        return;
      }
      if (!grpCreditCardId) {
        setGrpFormError('Selecione o cartão de crédito.');
        return;
      }
    }

    const trimmedNotes = grpNotes.trim();
    const normalizedNotes = trimmedNotes ? trimmedNotes : null;
    const initial = initialGroupSnapshotRef.current;

    const payload: UpdateInstallmentGroupRequest = {};

    if (!initial || trimmedDesc !== initial.description) {
      payload.description = trimmedDesc;
    }
    if (!initial || grpCategoryId !== initial.categoryId) {
      payload.categoryId = grpCategoryId;
    }
    if (!initial || grpStatus !== initial.status) {
      payload.status = grpStatus;
    }
    const initialNotes = initial?.notes.trim() ? initial.notes.trim() : null;
    if (!initial || normalizedNotes !== initialNotes) {
      payload.notes = normalizedNotes;
    }

    // Campos estruturais NUNCA são enviados quando há fatura paga
    if (!hasPaidStatement) {
      if (
        grpTotalAmountCents !== null &&
        (!initial || grpTotalAmountCents !== initial.totalAmountCents)
      ) {
        payload.totalAmountCents = grpTotalAmountCents;
      }
      if (!initial || grpPurchaseOn !== initial.purchaseOn) {
        payload.purchaseOn = grpPurchaseOn;
      }
      if (!initial || grpCreditCardId !== initial.creditCardId) {
        payload.creditCardId = grpCreditCardId;
      }
    }

    if (Object.keys(payload).length === 0) {
      toast.info('Nenhuma alteração detectada no parcelamento.');
      onClose();
      return;
    }

    const hasStructuralChange =
      payload.purchaseOn !== undefined ||
      payload.creditCardId !== undefined ||
      payload.totalAmountCents !== undefined;

    try {
      await updateInstallmentGroupMutation.mutateAsync({
        id: groupDetail.installmentGroup.id,
        payload,
      });
      toast.success(
        hasStructuralChange
          ? 'Parcelamento atualizado e faturas recalculadas.'
          : 'Parcelamento atualizado com sucesso.',
      );
      onClose();
    } catch (error) {
      setGrpFormError(getFriendlyErrorMessage(error));
    }
  };

  const modalTitle = isEditingGroup
    ? 'Editar Parcelamento'
    : isEditing
      ? 'Editar Movimentação'
      : 'Nova Movimentação';

  const modalDescription = isEditingGroup
    ? 'Atualize os dados de todo o grupo de parcelamento e suas faturas vinculadas.'
    : isEditing
      ? 'Atualize os dados do lançamento financeiro.'
      : showInstallmentCreateForm
        ? 'Informe o valor total e o sistema dilui exatamente em centavos nas faturas correspondentes.'
        : 'Registre uma receita ou despesa à vista, prevista ou no cartão de crédito.';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={modalTitle}
      description={modalDescription}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          {isEditingGroup ? (
            <Button
              type="submit"
              form="edit-installment-group-form"
              isLoading={updateInstallmentGroupMutation.isPending}
              disabled={installmentGroupQuery.isPending || installmentGroupQuery.isError}
            >
              Salvar Parcelamento
            </Button>
          ) : showInstallmentCreateForm ? (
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

      {/* Seletor de escopo ao editar uma movimentação pertencente a um parcelamento */}
      {isInstallmentTransaction && transaction && (
        <div className="mb-5 space-y-1.5">
          <span className="block text-xs font-medium text-[var(--text-secondary)]">
            Escopo da edição
          </span>
          <div
            role="tablist"
            aria-label="Escopo da edição do parcelamento"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={editScope === 'group'}
              onClick={() => {
                setEditScope('group');
                setFormError(null);
                setGrpFormError(null);
              }}
              className={cn(
                'flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer',
                editScope === 'group'
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]/70 shadow-[var(--shadow-sm)]'
                  : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]',
              )}
            >
              <div
                className={cn(
                  'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                  editScope === 'group'
                    ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                    : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]',
                )}
              >
                <Layers className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <p
                  className={cn(
                    'text-xs font-semibold',
                    editScope === 'group' ? 'text-[var(--primary)]' : 'text-[var(--text)]',
                  )}
                >
                  Todo o parcelamento
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)] tabular-nums">
                  Recalcula todas as {groupTotalInstallments || transaction.totalInstallments}{' '}
                  parcelas e faturas
                </p>
              </div>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={editScope === 'single'}
              onClick={() => {
                setEditScope('single');
                setFormError(null);
                setGrpFormError(null);
              }}
              className={cn(
                'flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer',
                editScope === 'single'
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]/70 shadow-[var(--shadow-sm)]'
                  : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]',
              )}
            >
              <div
                className={cn(
                  'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                  editScope === 'single'
                    ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                    : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]',
                )}
              >
                <ReceiptText className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <p
                  className={cn(
                    'text-xs font-semibold',
                    editScope === 'single' ? 'text-[var(--primary)]' : 'text-[var(--text)]',
                  )}
                >
                  Apenas esta parcela
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)] tabular-nums">
                  Edita somente Parcela {transaction.installmentNumber ?? '?'}/
                  {transaction.totalInstallments ?? '?'}
                </p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* === Conteúdo Alternável por Aba / Escopo (com transição suave) === */}
      <div
        key={
          isEditingGroup
            ? 'edit-group'
            : showInstallmentCreateForm
              ? 'create-installment'
              : isEditing
                ? 'edit-single'
                : 'create-simple'
        }
        className="tab-content-enter"
      >
        {/* === MODO 1: Edição de Grupo de Parcelamento === */}
      {isEditingGroup ? (
        installmentGroupQuery.isPending ? (
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" />
              <span>Carregando dados do parcelamento...</span>
            </div>
            <Skeleton className="h-10 w-full rounded-lg" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Skeleton className="h-10 w-full rounded-lg sm:col-span-2" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
          </div>
        ) : installmentGroupQuery.isError ? (
          <div className="space-y-3 rounded-xl border border-[var(--expense)]/30 bg-[var(--expense-soft)] p-4 text-xs text-[var(--expense)]">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">Não foi possível carregar o parcelamento</p>
                <p className="text-[var(--text-secondary)]">
                  {getFriendlyErrorMessage(installmentGroupQuery.error)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void installmentGroupQuery.refetch()}
              >
                Tentar novamente
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setEditScope('single')}
              >
                Editar apenas esta parcela
              </Button>
            </div>
          </div>
        ) : (
          <form
            id="edit-installment-group-form"
            onSubmit={handleSubmitEditGroup}
            className="space-y-4"
          >
            {grpFormError && (
              <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]">
                {grpFormError}
              </div>
            )}

            {/* Trava contábil para parcelamentos com fatura paga */}
            {hasPaidStatement && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-[var(--pending)]/35 bg-[var(--pending-soft)] px-3.5 py-3 text-xs text-[var(--text-secondary)]"
              >
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pending)]" />
                <p className="leading-relaxed">
                  <strong className="text-[var(--text)]">Trava contábil ativa:</strong>{' '}
                  Este parcelamento já possui pelo menos uma fatura paga. Por segurança
                  contábil, data da compra, cartão e valor total estão bloqueados; você
                  ainda pode editar descrição, categoria, status e observações.
                </p>
              </div>
            )}

            <FormField label="Descrição da Compra" htmlFor="grp-desc" required>
              <Input
                id="grp-desc"
                placeholder="Ex.: Monitor 4K, Notebook, Cadeira..."
                value={grpDescription}
                onChange={(e) => setGrpDescription(e.target.value)}
                maxLength={255}
                required
              />
            </FormField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField
                label="Valor Total da Compra"
                htmlFor="grp-total"
                required={!hasPaidStatement}
                className="sm:col-span-2"
              >
                <CurrencyInput
                  id="grp-total"
                  valueCents={grpTotalAmountCents}
                  onChangeCents={setGrpTotalAmountCents}
                  disabled={hasPaidStatement}
                />
              </FormField>

              <FormField
                label="Parcelas"
                htmlFor="grp-count"
                hint="Número de parcelas mantido."
              >
                <Input
                  id="grp-count"
                  type="text"
                  value={groupTotalInstallments ? `${groupTotalInstallments}x` : '—'}
                  disabled
                  readOnly
                  className="tabular-nums"
                />
              </FormField>
            </div>

            {/* Prévia em Tempo Real da Divisão Exata em Centavos */}
            {groupSplitPreview && grpTotalAmountCents !== null && (
              <div className="rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] p-3.5">
                <div className="flex items-start gap-2.5">
                  <Calculator className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-[var(--text)]">
                      Prévia exata das parcelas (sem erro de arredondamento)
                    </p>
                    <p className="text-[var(--text-secondary)] tabular-nums">
                      {groupSplitPreview.hasRemainder ? (
                        <>
                          <strong>
                            1ª parcela de{' '}
                            {formatCurrency(groupSplitPreview.firstInstallmentCents)}
                          </strong>{' '}
                          + {groupSplitPreview.remainingCount}x de{' '}
                          <strong>
                            {formatCurrency(groupSplitPreview.remainingInstallmentCents)}
                          </strong>
                        </>
                      ) : (
                        <strong>
                          {groupTotalInstallments}x de{' '}
                          {formatCurrency(groupSplitPreview.firstInstallmentCents)}
                        </strong>
                      )}
                      <span className="ml-2 text-[var(--text-muted)]">
                        (Total: {formatCurrency(grpTotalAmountCents)})
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="Data da Compra"
                htmlFor="grp-date"
                required={!hasPaidStatement}
              >
                <Input
                  id="grp-date"
                  type="date"
                  value={grpPurchaseOn}
                  onChange={(e) => setGrpPurchaseOn(e.target.value)}
                  disabled={hasPaidStatement}
                  className="tabular-nums"
                  required={!hasPaidStatement}
                />
              </FormField>

              <FormField label="Status das Parcelas" htmlFor="grp-status">
                <Select
                  id="grp-status"
                  value={grpStatus}
                  onChange={(e) =>
                    setGrpStatus(e.target.value as 'CONFIRMED' | 'PENDING')
                  }
                >
                  <option value="CONFIRMED">Confirmadas</option>
                  <option value="PENDING">Pendentes (previstas)</option>
                </Select>
              </FormField>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="Cartão de Crédito"
                htmlFor="grp-card"
                required={!hasPaidStatement}
                hint={
                  linkedGrpCardAccount
                    ? `Conta vinculada ao cartão: ${linkedGrpCardAccount.name}${linkedGrpCardAccount.institution ? ` (${linkedGrpCardAccount.institution})` : ''} (herdada automaticamente)`
                    : undefined
                }
              >
                <Select
                  id="grp-card"
                  value={grpCreditCardId}
                  onChange={(e) => setGrpCreditCardId(e.target.value)}
                  disabled={hasPaidStatement}
                  required={!hasPaidStatement}
                >
                  {!grpCreditCardId && <option value="">Selecione um cartão...</option>}
                  {groupFallbackCard && (
                    <option value={groupFallbackCard.id}>
                      {groupFallbackCard.name}
                      {groupFallbackCard.lastFourDigits
                        ? ` •••• ${groupFallbackCard.lastFourDigits}`
                        : ''}{' '}
                      (arquivado)
                    </option>
                  )}
                  {cards.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.name}
                      {card.lastFourDigits ? ` •••• ${card.lastFourDigits}` : ''}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Categoria" htmlFor="grp-category" required>
                <Select
                  id="grp-category"
                  value={grpCategoryId}
                  onChange={(e) => setGrpCategoryId(e.target.value)}
                  required
                >
                  {groupFallbackCategory && (
                    <option value={groupFallbackCategory.id}>
                      {groupFallbackCategory.name}
                    </option>
                  )}
                  {expenseCategories.length === 0 && !groupFallbackCategory && (
                    <option value="">Carregando...</option>
                  )}
                  {expenseCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <FormField label="Observações (opcional)" htmlFor="grp-notes">
              <Textarea
                id="grp-notes"
                placeholder="Loja, garantia, observações..."
                value={grpNotes}
                onChange={(e) => setGrpNotes(e.target.value)}
                maxLength={2000}
              />
            </FormField>
          </form>
        )
      ) : showInstallmentCreateForm ? (
        /* === MODO 2: Criação de Compra Parcelada === */
        <form
          id="installment-form"
          onSubmit={handleSubmitInstallments}
          className="space-y-4"
        >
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
            <FormField
              label="Cartão de Crédito"
              htmlFor="inst-card"
              required
              hint={
                linkedInstCardAccount
                  ? `Conta vinculada ao cartão: ${linkedInstCardAccount.name}${linkedInstCardAccount.institution ? ` (${linkedInstCardAccount.institution})` : ''} (herdada automaticamente)`
                  : undefined
              }
            >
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
        /* === MODO 3: Lançamento Simples (Criação ou Edição Individual) === */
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
                      onClick={() => handleTypeChange(t)}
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
            <FormField
              label="Forma de Pagamento"
              htmlFor="tx-payment-method"
              required
              hint="Cartão de Crédito vincula a movimentação a um cartão e sua fatura."
            >
              <Select
                id="tx-payment-method"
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

            <FormField label="Categoria" htmlFor="tx-category" required>
              <Select
                id="tx-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
              >
                {simpleFallbackCategory && (
                  <option value={simpleFallbackCategory.id}>
                    {simpleFallbackCategory.name}
                  </option>
                )}
                {categories.length === 0 && !simpleFallbackCategory && (
                  <option value="">Carregando...</option>
                )}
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

          {/* Cartão de Crédito (quando CREDIT) OU Conta Bancária (demais formas) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {isCredit ? (
              <FormField
                label="Cartão de Crédito"
                htmlFor="tx-card"
                required
                className="sm:col-span-2"
                hint={
                  linkedSimpleCardAccount
                    ? `Conta vinculada ao cartão: ${linkedSimpleCardAccount.name}${linkedSimpleCardAccount.institution ? ` (${linkedSimpleCardAccount.institution})` : ''} (herdada automaticamente)`
                    : undefined
                }
              >
                {cards.length > 0 || simpleFallbackCard ? (
                  <Select
                    id="tx-card"
                    value={creditCardId}
                    onChange={(e) => setCreditCardId(e.target.value)}
                    required
                  >
                    <option value="">Selecione um cartão...</option>
                    {simpleFallbackCard && (
                      <option value={simpleFallbackCard.id}>
                        {simpleFallbackCard.name}
                        {simpleFallbackCard.lastFourDigits
                          ? ` •••• ${simpleFallbackCard.lastFourDigits}`
                          : ''}{' '}
                        (arquivado)
                      </option>
                    )}
                    {cards.map((card) => (
                      <option key={card.id} value={card.id}>
                        {card.name}
                        {card.lastFourDigits ? ` •••• ${card.lastFourDigits}` : ''} (fecha
                        dia {card.closingDay} / vence dia {card.dueDay})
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
            ) : (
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
            )}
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
      </div>
    </Dialog>
  );
}
