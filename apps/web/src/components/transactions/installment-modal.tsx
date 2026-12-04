import { TransactionModal } from '@/components/transactions/transaction-modal';

interface InstallmentModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Wrapper de compatibilidade que abre o modal unificado diretamente na aba "Compra Parcelada".
 */
export function InstallmentModal({ open, onClose }: InstallmentModalProps) {
  return (
    <TransactionModal
      open={open}
      onClose={onClose}
      initialTab="installment"
    />
  );
}
