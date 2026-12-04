import { useEffect, useState } from 'react';
import { formatCentsForInput, parseCurrencyToCents } from '@/lib/format';
import { cn } from '@/lib/utils';

interface CurrencyInputProps {
  id?: string;
  valueCents: number | null;
  onChangeCents: (cents: number | null) => void;
  placeholder?: string;
  disabled?: boolean;
  hasError?: boolean;
  className?: string;
  autoFocus?: boolean;
}

/**
 * Input monetário em BRL (pt-BR) que emite exclusivamente centavos inteiros
 * (`number | null`), sem imprecisão de ponto flutuante.
 */
export function CurrencyInput({
  id,
  valueCents,
  onChangeCents,
  placeholder = '0,00',
  disabled = false,
  hasError = false,
  className,
  autoFocus = false,
}: CurrencyInputProps) {
  const [rawValue, setRawValue] = useState<string>(() => formatCentsForInput(valueCents));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setRawValue(formatCentsForInput(valueCents));
    }
  }, [valueCents, isFocused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    // Permite apenas dígitos, ponto e vírgula
    if (!/^[\d.,\s]*$/.test(next)) return;
    setRawValue(next);
    const parsed = parseCurrencyToCents(next);
    onChangeCents(parsed);
  };

  const handleBlur = () => {
    setIsFocused(false);
    const parsed = parseCurrencyToCents(rawValue);
    onChangeCents(parsed);
    setRawValue(formatCentsForInput(parsed));
  };

  return (
    <div className="relative flex items-center">
      <span
        className="pointer-events-none absolute left-3 text-xs font-medium text-[var(--text-muted)] select-none"
        aria-hidden="true"
      >
        R$
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        value={rawValue}
        placeholder={placeholder}
        onFocus={() => setIsFocused(true)}
        onChange={handleChange}
        onBlur={handleBlur}
        className={cn(
          'flex h-9 w-full rounded-lg border bg-[var(--bg)] pl-9 pr-3 py-1.5 text-sm text-[var(--text)] tabular-nums placeholder:text-[var(--text-muted)] transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:border-[var(--primary)]',
          'disabled:cursor-not-allowed disabled:opacity-50',
          hasError ? 'border-[var(--expense)]' : 'border-[var(--border)]',
          className,
        )}
      />
    </div>
  );
}
