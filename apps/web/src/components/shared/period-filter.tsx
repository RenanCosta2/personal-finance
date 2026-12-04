import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { MonthSelector } from '@/components/shared/month-selector';
import { Input } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import {
  formatYearMonthShort,
  getCurrentYearMonth,
  getEndOfYearMonth,
} from '@/lib/format';
import { cn } from '@/lib/utils';

export type PeriodMode = 'single' | 'multiple' | 'range';

export interface PeriodFilterValue {
  mode: PeriodMode;
  month: string;
  months: string[];
  from: string;
  to: string;
}

interface PeriodFilterProps {
  value: PeriodFilterValue;
  onChange: (next: PeriodFilterValue) => void;
  className?: string;
}

const MODE_OPTIONS = [
  { value: 'single' as const, label: 'Mês único' },
  { value: 'multiple' as const, label: 'Múltiplos meses' },
  { value: 'range' as const, label: 'Intervalo' },
];

const MONTHS_GRID = [
  { num: '01', label: 'Jan' },
  { num: '02', label: 'Fev' },
  { num: '03', label: 'Mar' },
  { num: '04', label: 'Abr' },
  { num: '05', label: 'Mai' },
  { num: '06', label: 'Jun' },
  { num: '07', label: 'Jul' },
  { num: '08', label: 'Ago' },
  { num: '09', label: 'Set' },
  { num: '10', label: 'Out' },
  { num: '11', label: 'Nov' },
  { num: '12', label: 'Dez' },
] as const;

const MAX_MULTI_MONTHS = 24;

export function PeriodFilter({ value, onChange, className }: PeriodFilterProps) {
  const [multiOpen, setMultiOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState<number>(() => {
    const yearStr = value.month.split('-')[0];
    const parsed = Number.parseInt(yearStr ?? '', 10);
    return Number.isFinite(parsed) ? parsed : new Date().getFullYear();
  });

  const multiRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!multiOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (multiRef.current && !multiRef.current.contains(event.target as Node)) {
        setMultiOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMultiOpen(false);
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [multiOpen]);

  const sortedMonths = useMemo(() => [...value.months].sort(), [value.months]);
  const selectedMonthsSet = useMemo(() => new Set(sortedMonths), [sortedMonths]);

  const handleModeChange = (nextMode: PeriodMode) => {
    if (nextMode === value.mode) return;
    setMultiOpen(false);

    if (nextMode === 'multiple') {
      const initialMonths =
        value.months.length > 0 ? value.months : [value.month || getCurrentYearMonth()];
      onChange({ ...value, mode: 'multiple', months: initialMonths });
      return;
    }

    if (nextMode === 'range') {
      const baseMonth = value.month || getCurrentYearMonth();
      onChange({
        ...value,
        mode: 'range',
        from: value.from || `${baseMonth}-01`,
        to: value.to || getEndOfYearMonth(baseMonth),
      });
      return;
    }

    onChange({ ...value, mode: 'single' });
  };

  const toggleMonth = (ym: string) => {
    if (selectedMonthsSet.has(ym)) {
      onChange({
        ...value,
        months: value.months.filter((m) => m !== ym),
      });
    } else {
      if (value.months.length >= MAX_MULTI_MONTHS) return;
      onChange({
        ...value,
        months: [...value.months, ym].sort(),
      });
    }
  };

  const rangeInvalid = Boolean(value.from && value.to && value.from > value.to);

  return (
    <div className={cn('space-y-2.5', className)}>
      <div className="flex flex-wrap items-center gap-2.5">
        <Tabs<PeriodMode>
          options={MODE_OPTIONS}
          value={value.mode}
          onChange={handleModeChange}
        />

        {/* Mode 1: Single Month */}
        {value.mode === 'single' && (
          <MonthSelector
            month={value.month}
            onChange={(nextMonth) => onChange({ ...value, month: nextMonth })}
          />
        )}

        {/* Mode 2: Multiple Months */}
        {value.mode === 'multiple' && (
          <div ref={multiRef} className="relative">
            <button
              type="button"
              aria-expanded={multiOpen}
              onClick={() => setMultiOpen((o) => !o)}
              className={cn(
                'flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-all duration-150 cursor-pointer',
                sortedMonths.length > 0
                  ? 'border-[var(--primary)]/50 bg-[var(--primary-soft)]/50 text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]',
              )}
            >
              <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span className="tabular-nums">
                {sortedMonths.length === 0
                  ? 'Selecionar meses...'
                  : sortedMonths.length === 1
                    ? formatYearMonthShort(sortedMonths[0] ?? '')
                    : `${sortedMonths.length} meses selecionados`}
              </span>
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150',
                  multiOpen && 'rotate-180',
                )}
              />
            </button>

            {multiOpen && (
              <div className="dialog-enter absolute left-0 top-full z-40 mt-1.5 w-72 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-md)]">
                {/* Year Switcher */}
                <div className="mb-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setPickerYear((y) => Math.max(2000, y - 1))}
                    aria-label="Ano anterior"
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-xs font-semibold text-[var(--text)] tabular-nums">
                    {pickerYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPickerYear((y) => Math.min(2100, y + 1))}
                    aria-label="Próximo ano"
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {/* 12-Month Grid */}
                <div className="grid grid-cols-4 gap-1.5">
                  {MONTHS_GRID.map((m) => {
                    const ym = `${pickerYear}-${m.num}`;
                    const active = selectedMonthsSet.has(ym);
                    const disabled =
                      !active && sortedMonths.length >= MAX_MULTI_MONTHS;

                    return (
                      <button
                        key={ym}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleMonth(ym)}
                        className={cn(
                          'h-8 rounded-lg border text-xs font-medium transition-all duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                          active
                            ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]',
                        )}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2 text-[11px]">
                  <span className="text-[var(--text-muted)] tabular-nums">
                    {sortedMonths.length}/{MAX_MULTI_MONTHS} meses
                  </span>
                  <button
                    type="button"
                    onClick={() => onChange({ ...value, months: [] })}
                    disabled={sortedMonths.length === 0}
                    className="font-medium text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40 cursor-pointer"
                  >
                    Limpar meses
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mode 3: Date Range */}
        {value.mode === 'range' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-[var(--text-muted)]">De</span>
              <Input
                type="date"
                aria-label="Data inicial"
                value={value.from}
                hasError={rangeInvalid}
                onChange={(e) => onChange({ ...value, from: e.target.value })}
                className="w-36 tabular-nums"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-[var(--text-muted)]">Até</span>
              <Input
                type="date"
                aria-label="Data final"
                value={value.to}
                hasError={rangeInvalid}
                onChange={(e) => onChange({ ...value, to: e.target.value })}
                className="w-36 tabular-nums"
              />
            </div>
          </div>
        )}
      </div>

      {/* Selected month chips when in multiple mode */}
      {value.mode === 'multiple' && sortedMonths.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {sortedMonths.map((ym) => (
            <span
              key={ym}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--primary)] tabular-nums"
            >
              {formatYearMonthShort(ym)}
              <button
                type="button"
                onClick={() => toggleMonth(ym)}
                aria-label={`Remover mês ${formatYearMonthShort(ym)}`}
                className="rounded-full p-0.5 hover:bg-[var(--primary)]/20 cursor-pointer"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Range validation warning */}
      {value.mode === 'range' && rangeInvalid && (
        <p className="flex items-center gap-1.5 text-xs text-[var(--expense)]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          A data inicial deve ser menor ou igual à data final.
        </p>
      )}
    </div>
  );
}
