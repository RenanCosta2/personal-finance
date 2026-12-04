import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Dialog } from '@/components/ui/dialog';
import { FormField, Input } from '@/components/ui/input';
import { useConfirmTransaction } from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import { formatCurrency, getTodayIsoDate } from '@/lib/format';
import type { ConfirmTransactionRequest, TransactionType } from '@/types/api';

export interface ConfirmableTransaction {
  id: string;
  description: string;
  type: TransactionType;
  amountCents: number | null;
  settlementOn: string;
}

interface ConfirmTransactionModalProps {
  transaction: ConfirmableTransaction | null;
  onClose: () => void;
}

export function ConfirmTransactionModal({
  transaction,
  onClose,
}: ConfirmTransactionModalProps) {
  const [amountCents, setAmountCents] = useState<number | null>(null);
  const [settlementOn, setSettlementOn] = useState(getTodayIsoDate());
  const [error, setError] = useState<string | null>(null);

  const confirmMutation = useConfirmTransaction();
  const requiresAmount = transaction?.amountCents === null;

  useEffect(() => {
    if (!transaction) return;
    setError(null);
    setAmountCents(transaction.amountCents);
    setSettlementOn(transaction.settlementOn || getTodayIsoDate());
  }, [transaction]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transaction) return;
    setError(null);

    if (requiresAmount && (!amountCents || amountCents <= 0)) {
      setError('Este lançamento está sem valor definido. Informe um valor maior que zero.');
      return;
    }

    if (amountCents !== null && amountCents <= 0) {
      setError('O valor deve ser maior que zero.');
      return;
    }

    const payload: ConfirmTransactionRequest = {};
    if (amountCents !== null) {
      payload.amountCents = amountCents;
    }
    if (settlementOn) {
      payload.settlementOn = settlementOn;
    }

    try {
      await confirmMutation.mutateAsync({ id: transaction.id, payload });
      toast.success('Lançamento confirmado com sucesso.');
      onClose();
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  };

  return (
    <Dialog
      open={Boolean(transaction)}
      onClose={onClose}
      title="Confirmar Lançamento"
      description={
        transaction
          ? `${transaction.description} (${transaction.type === 'INCOME' ? 'Receita' : 'Despesa'})`
          : undefined
      }
      size="sm"
      footer={
        <>
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={confirmMutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="confirm-tx-form"
            isLoading={confirmMutation.isPending}
          >
            <CheckCircle2 className="h-4 w-4" />
            Confirmar
          </Button>
        </>
      }
    >
      <form id="confirm-tx-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3 py-2 text-xs text-[var(--expense)]">
            {error}
          </div>
        )}

        {requiresAmount && (
          <div className="rounded-lg border border-[var(--pending)]/30 bg-[var(--pending-soft)] px-3 py-2.5 text-xs text-[var(--pending)]">
            Este lançamento previsto estava com valor <strong>A definir</strong>. Informe o
            valor final para efetivá-lo.
          </div>
        )}

        <FormField
          label={requiresAmount ? 'Valor Final' : 'Valor (opcional alterar)'}
          htmlFor="confirm-amount"
          required={requiresAmount}
          hint={
            !requiresAmount && transaction?.amountCents
              ? `Valor previsto atual: ${formatCurrency(transaction.amountCents)}`
              : undefined
          }
        >
          <CurrencyInput
            id="confirm-amount"
            valueCents={amountCents}
            onChangeCents={setAmountCents}
            autoFocus={requiresAmount}
          />
        </FormField>

        <FormField label="Data de Liquidação (Caixa)" htmlFor="confirm-date">
          <Input
            id="confirm-date"
            type="date"
            value={settlementOn}
            onChange={(e) => setSettlementOn(e.target.value)}
            className="tabular-nums"
          />
        </FormField>
      </form>
    </Dialog>
  );
}
