import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatYearMonth, shiftYearMonth } from '@/lib/format';
import { cn } from '@/lib/utils';

interface MonthSelectorProps {
  month: string;
  onChange: (nextMonth: string) => void;
  onPrefetchMonth?: (targetMonth: string) => void;
  className?: string;
}

export function MonthSelector({
  month,
  onChange,
  onPrefetchMonth,
  className,
}: MonthSelectorProps) {
  const prevMonth = shiftYearMonth(month, -1);
  const nextMonth = shiftYearMonth(month, 1);

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 shadow-[var(--shadow-sm)]',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onChange(prevMonth)}
        onMouseEnter={() => onPrefetchMonth?.(prevMonth)}
        onFocus={() => onPrefetchMonth?.(prevMonth)}
        aria-label="Mês anterior"
        className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <div className="flex min-w-[144px] items-center justify-center gap-1.5 px-2.5 text-sm font-medium text-[var(--text)] tabular-nums select-none">
        <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)]" />
        <span>{formatYearMonth(month)}</span>
      </div>

      <button
        type="button"
        onClick={() => onChange(nextMonth)}
        onMouseEnter={() => onPrefetchMonth?.(nextMonth)}
        onFocus={() => onPrefetchMonth?.(nextMonth)}
        aria-label="Próximo mês"
        className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
