import type {
  AccountType,
  CategoryType,
  GoalStatus,
  GoalType,
  PaymentMethod,
  RecurrenceFrequency,
  RecurrenceIntervalUnit,
  StatementStatus,
  TransactionStatus,
  TransactionType,
  WishlistPriority,
  WishlistStatus,
  WishlistTrafficLight,
} from '@/types/api';

// ============================================================================
// Formatação Monetária (Inteiros em Centavos — Sem Ponto Flutuante)
// ============================================================================

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const brlCompactFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

const brlInputNumberFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrency(cents: number): string {
  return brlFormatter.format(cents / 100);
}

export function formatCurrencyCompact(cents: number): string {
  return brlCompactFormatter.format(cents / 100);
}

export function formatCentsForInput(cents: number | null | undefined): string {
  if (cents == null || !Number.isFinite(cents)) return '';
  return brlInputNumberFormatter.format(cents / 100);
}

/**
 * Converte texto digitado em BRL ("1.250,50", "150,75", "150.75", "150")
 * para centavos inteiros positivos sem imprecisão de ponto flutuante.
 * Retorna `null` se vazio ou inválido.
 */
export function parseCurrencyToCents(raw: string): number | null {
  const cleaned = raw.replace(/[R$\s]/g, '').trim();
  if (!cleaned) return null;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  let integerPart = '';
  let decimalPart = '';

  if (hasComma) {
    // Formato pt-BR: pontos são separadores de milhar, vírgula é decimal
    const parts = cleaned.split(',');
    if (parts.length > 2) return null;
    integerPart = (parts[0] ?? '').replace(/\./g, '');
    decimalPart = (parts[1] ?? '').slice(0, 2);
  } else if (hasDot) {
    const parts = cleaned.split('.');
    // Se tiver mais de um ponto ou exatamente 3 dígitos após o ponto, trata como milhar
    if (parts.length > 2 || (parts[1]?.length === 3 && (parts[0]?.length ?? 0) >= 1)) {
      integerPart = cleaned.replace(/\./g, '');
      decimalPart = '';
    } else {
      integerPart = parts[0] ?? '';
      decimalPart = (parts[1] ?? '').slice(0, 2);
    }
  } else {
    integerPart = cleaned;
    decimalPart = '';
  }

  if (!/^\d*$/.test(integerPart) || !/^\d*$/.test(decimalPart)) {
    return null;
  }

  if (!integerPart && !decimalPart) return null;

  const normalizedInt = integerPart ? Number.parseInt(integerPart, 10) : 0;
  const normalizedDec = decimalPart
    ? Number.parseInt(decimalPart.padEnd(2, '0'), 10)
    : 0;

  if (!Number.isSafeInteger(normalizedInt) || !Number.isSafeInteger(normalizedDec)) {
    return null;
  }

  const totalCents = normalizedInt * 100 + normalizedDec;
  return Number.isSafeInteger(totalCents) ? totalCents : null;
}

/**
 * Calcula a divisão exata em centavos para compras parceladas (Regra 4.2 do Contrato Mestre):
 * 1ª parcela recebe `base + remainder`; demais parcelas recebem `base`.
 */
export function calculateInstallmentSplit(totalAmountCents: number, totalInstallments: number) {
  if (totalAmountCents <= 0 || totalInstallments < 2) {
    return null;
  }
  const baseCents = Math.floor(totalAmountCents / totalInstallments);
  const remainderCents = totalAmountCents % totalInstallments;
  const firstInstallmentCents = baseCents + remainderCents;

  return {
    firstInstallmentCents,
    remainingInstallmentCents: baseCents,
    remainingCount: totalInstallments - 1,
    hasRemainder: remainderCents > 0,
  };
}

// ============================================================================
// Formatação de Datas Financeiras ("YYYY-MM-DD" — 100% UTC-Safe)
// ============================================================================

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

/**
 * Formata "YYYY-MM-DD" para "dd/mm/aaaa" via split('-'), evitando
 * qualquer deslocamento de fuso horário local.
 */
export function formatIsoDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

export function formatIsoDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [, month, day] = iso.split('-');
  if (!month || !day) return iso;
  const mIndex = Number.parseInt(month, 10) - 1;
  const shortMonth = MONTH_SHORT_PT[mIndex] ?? month;
  return `${day} ${shortMonth}`;
}

export function formatYearMonth(yearMonth: string): string {
  const [yearStr, monthStr] = yearMonth.split('-');
  const monthIdx = Number.parseInt(monthStr ?? '', 10) - 1;
  const monthName = MONTH_NAMES_PT[monthIdx];
  if (!yearStr || !monthName) return yearMonth;
  return `${monthName} ${yearStr}`;
}

export function formatYearMonthShort(yearMonth: string): string {
  const [yearStr, monthStr] = yearMonth.split('-');
  const monthIdx = Number.parseInt(monthStr ?? '', 10) - 1;
  const monthShort = MONTH_SHORT_PT[monthIdx];
  if (!yearStr || !monthShort) return yearMonth;
  return `${monthShort}/${yearStr.slice(-2)}`;
}

export function formatTimestampLocal(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return '—';
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

/**
 * Retorna a data de hoje no formato "YYYY-MM-DD" (usando calendário local do usuário
 * para preenchimento de formulários, serializada diretamente sem conversão UTC).
 */
export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number.parseInt(yStr ?? '', 10);
  const m = Number.parseInt(mStr ?? '', 10);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return getCurrentYearMonth();

  const totalMonths = y * 12 + (m - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12 + 12) % 12 + 1;
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`;
}

export function getEndOfYearMonth(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number.parseInt(yStr ?? '', 10);
  const m = Number.parseInt(mStr ?? '', 10);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return getTodayIsoDate();
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

// ============================================================================
// Labels em Português para Enums da API
// ============================================================================

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  CHECKING: 'Conta Corrente',
  SAVINGS: 'Poupança',
  DIGITAL_WALLET: 'Carteira Digital',
  CASH: 'Dinheiro',
  INVESTMENT: 'Investimento',
  OTHER: 'Outro',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  PIX: 'Pix',
  DEBIT: 'Débito',
  CREDIT: 'Crédito',
  CASH: 'Dinheiro',
  BOLETO: 'Boleto',
  BANK_TRANSFER: 'Transferência',
  OTHER: 'Outro',
};

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  INCOME: 'Receita',
  EXPENSE: 'Despesa',
};

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  PENDING: 'Pendente',
  CONFIRMED: 'Confirmada',
  CANCELLED: 'Cancelada',
};

export const STATEMENT_STATUS_LABELS: Record<StatementStatus, string> = {
  OPEN: 'Aberta',
  CLOSED: 'Fechada',
  PAID: 'Paga',
};

export const CATEGORY_TYPE_LABELS: Record<CategoryType, string> = {
  EXPENSE: 'Despesa',
  INCOME: 'Receita',
  BOTH: 'Ambos',
};

export const RECURRENCE_FREQUENCY_LABELS: Record<RecurrenceFrequency, string> = {
  DAILY: 'Diária',
  WEEKLY: 'Semanal',
  MONTHLY: 'Mensal',
  YEARLY: 'Anual',
  CUSTOM: 'Personalizada',
};

export const RECURRENCE_INTERVAL_UNIT_LABELS: Record<RecurrenceIntervalUnit, string> = {
  DAY: 'Dia(s)',
  WEEK: 'Semana(s)',
  MONTH: 'Mês(es)',
  YEAR: 'Ano(s)',
};

export const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  MONTHLY_SAVINGS: 'Meta de Economia Mensal',
  MONTHLY_SPENDING_CAP: 'Teto de Gastos Mensal',
  LONG_TERM_SAVINGS: 'Meta Futura (Longo Prazo)',
};

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  ACTIVE: 'Ativa',
  COMPLETED: 'Concluída',
  ARCHIVED: 'Arquivada',
};

export const WISHLIST_PRIORITY_LABELS: Record<WishlistPriority, string> = {
  HIGH: 'Alta',
  MEDIUM: 'Média',
  LOW: 'Baixa',
};

export const WISHLIST_STATUS_LABELS: Record<WishlistStatus, string> = {
  WANTING: 'Desejando',
  PURCHASED: 'Comprado',
  DISCARDED: 'Descartado',
};

export const WISHLIST_TRAFFIC_LIGHT_LABELS: Record<WishlistTrafficLight, string> = {
  GREEN: 'Cabe com folga',
  YELLOW: 'Margem apertada',
  RED: 'Estoura a meta',
};
