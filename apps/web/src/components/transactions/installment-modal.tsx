import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator, CreditCard } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Dialog } from '@/components/ui/dialog';
import { FormField, Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import {
  useCategories,
  useCreateInstallments,
  useCreditCards,
} from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import {
  calculateInstallmentSplit,
  formatCurrency,
  getTodayIsoDate,
} from '@/lib/format';
import type { CreateInstallmentsRequest } from '@/types/api';

interface InstallmentModalProps {
  open: boolean;
  onClose: () => void;
}

export function InstallmentModal({ open, onClose }: InstallmentModalProps) {
  const [description, setDescription] = useState('');
  const [totalAmountCents, setTotalAmountCents] = useState<number | null>(null);
  const [totalInstallments, setTotalInstallments] = useState<string>('3');
  const [purchaseOn, setPurchaseOn] = useState(getTodayIsoDate());
  const [creditCardId, setCreditCardId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<'CONFIRMED' | 'PENDING'>('CONFIRMED');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const idempotencyRef = useRef<{ key: string; payloadSignature: string | null }>({
    key: crypto.randomUUID(),
    payloadSignature: null,
  });

  const categoriesQuery = useCategories('EXPENSE');
  const cardsQuery = useCreditCards(false);
  const createInstallments = useCreateInstallments();

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const cards = useMemo(() => cardsQuery.data ?? [], [cardsQuery.data]);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setDescription('');
    setTotalAmountCents(null);
    setTotalInstallments('3');
    setPurchaseOn(getTodayIsoDate());
    setCreditCardId(cards[0]?.id ?? '');
    setCategoryId(categories[0]?.id ?? '');
    setStatus('CONFIRMED');
    setNotes('');
    idempotencyRef.current = {
      key: crypto.randomUUID(),
      payloadSignature: null,
    };
  }, [open, cards, categories]);

  const parsedInstallments = Number.parseInt(totalInstallments, 10);
  const splitPreview = useMemo(() => {
    if (!totalAmountCents || !Number.isInteger(parsedInstallments)) return null;
    if (parsedInstallments < 2 || parsedInstallments > 120) return null;
    return calculateInstallmentSplit(totalAmountCents, parsedInstallments);
  }, [totalAmountCents, parsedInstallments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setFormError('Informe a descrição da compra.');
      return;
    }
    if (!totalAmountCents || totalAmountCents <= 0) {
      setFormError('Informe o valor total da compra maior que zero.');
      return;
    }
    if (
      !Number.isInteger(parsedInstallments) ||
      parsedInstallments < 2 ||
      parsedInstallments > 120
    ) {
      setFormError('O número de parcelas deve estar entre 2 e 120.');
      return;
    }
    if (!creditCardId) {
      setFormError('Selecione o cartão de crédito.');
      return;
    }
    if (!categoryId) {
      setFormError('Selecione uma categoria.');
      return;
    }

    const payload: CreateInstallmentsRequest = {
      description: trimmedDesc,
      totalAmountCents,
      totalInstallments: parsedInstallments,
      purchaseOn,
      categoryId,
      creditCardId,
      status,
      notes: notes.trim() || null,
    };

    const signature = JSON.stringify(payload);
    if (
      idempotencyRef.current.payloadSignature &&
      idempotencyRef.current.payloadSignature !== signature
    ) {
      idempotencyRef.current.key = crypto.randomUUID();
    }
    idempotencyRef.current.payloadSignature = signature;

    try {
      await createInstallments.mutateAsync({
        payload,
        idempotencyKey: idempotencyRef.current.key,
      });
      toast.success(
        `Compra parcelada em ${parsedInstallments}x lançada nas faturas do cartão.`,
      );
      onClose();
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nova Compra Parcelada"
      description="Informe o valor total e o sistema dilui exatamente em centavos nas faturas correspondentes."
      size="lg"
      footer={
        <>
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={createInstallments.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="installment-form"
            isLoading={createInstallments.isPending}
            disabled={cards.length === 0}
          >
            Criar Parcelamento
          </Button>
        </>
      }
    >
      <form id="installment-form" onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]">
            {formError}
          </div>
        )}

        <FormField label="Descrição da Compra" htmlFor="inst-desc" required>
          <Input
            id="inst-desc"
            placeholder="Ex.: Monitor 4K, Notebook, Passagem aérea..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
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
              valueCents={totalAmountCents}
              onChangeCents={setTotalAmountCents}
            />
          </FormField>

          <FormField
            label="Parcelas (2 a 120)"
            htmlFor="inst-count"
            required
          >
            <Input
              id="inst-count"
              type="number"
              min={2}
              max={120}
              step={1}
              value={totalInstallments}
              onChange={(e) => setTotalInstallments(e.target.value)}
              className="tabular-nums"
              required
            />
          </FormField>
        </div>

        {/* Prévia em Tempo Real da Divisão Exata em Centavos */}
        {splitPreview && totalAmountCents !== null && (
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
                    <>
                      <strong>
                        {parsedInstallments}x de{' '}
                        {formatCurrency(splitPreview.firstInstallmentCents)}
                      </strong>
                    </>
                  )}
                  <span className="ml-2 text-[var(--text-muted)]">
                    (Total: {formatCurrency(totalAmountCents)})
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
              value={purchaseOn}
              onChange={(e) => setPurchaseOn(e.target.value)}
              className="tabular-nums"
              required
            />
          </FormField>

          <FormField label="Status das Parcelas" htmlFor="inst-status">
            <Select
              id="inst-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as 'CONFIRMED' | 'PENDING')}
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
                value={creditCardId}
                onChange={(e) => setCreditCardId(e.target.value)}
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
        </div>

        <FormField label="Observações (opcional)" htmlFor="inst-notes">
          <Textarea
            id="inst-notes"
            placeholder="Loja, garantia, observações..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
          />
        </FormField>
      </form>
    </Dialog>
  );
}
