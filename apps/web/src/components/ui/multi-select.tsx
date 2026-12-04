import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { DynamicCategoryIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';

export interface MultiSelectOption {
  value: string;
  label: string;
  color?: string | null;
  icon?: string | null;
  description?: string;
}

interface MultiSelectProps {
  label: string;
  options: readonly MultiSelectOption[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  align?: 'left' | 'right';
}

export function MultiSelect({
  label,
  options,
  selected,
  onChange,
  searchable = false,
  searchPlaceholder = 'Buscar...',
  emptyText = 'Nenhuma opção encontrada.',
  className,
  align = 'left',
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setSearch('');
      return;
    }

    const handleMouseDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);

    if (searchable) {
      window.setTimeout(() => searchInputRef.current?.focus(), 10);
    }

    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, searchable]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(query));
  }, [options, search]);

  const toggleValue = (value: string) => {
    if (selectedSet.has(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const handleSelectAll = () => {
    const allValues = filteredOptions.map((o) => o.value);
    const merged = Array.from(new Set([...selected, ...allValues]));
    onChange(merged);
  };

  const handleClear = () => {
    onChange([]);
  };

  const selectedCount = selected.length;
  const hasSelection = selectedCount > 0;

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 text-xs font-medium transition-all duration-150 cursor-pointer select-none',
          hasSelection
            ? 'border-[var(--primary)]/50 bg-[var(--primary-soft)]/50 text-[var(--text)]'
            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]',
        )}
      >
        <span className="flex items-center gap-1.5 truncate">
          <span className="truncate">{label}</span>
          {hasSelection && (
            <span className="inline-flex h-4 min-w-[18px] items-center justify-center rounded-full bg-[var(--primary)] px-1.5 text-[10px] font-semibold text-[var(--primary-foreground)] tabular-nums">
              {selectedCount}
            </span>
          )}
        </span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-150',
            open && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className={cn(
            'dialog-enter absolute top-full z-40 mt-1.5 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-md)]',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {/* Optional internal search */}
          {searchable && (
            <div className="border-b border-[var(--border)] p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pl-8 pr-7 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:border-[var(--primary)]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Limpar busca"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Quick Actions */}
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)]/40 px-3 py-1.5 text-[11px]">
            <button
              type="button"
              onClick={handleSelectAll}
              disabled={filteredOptions.length === 0}
              className="font-medium text-[var(--primary)] hover:underline disabled:opacity-40 cursor-pointer"
            >
              Todos
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={!hasSelection}
              className="font-medium text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40 cursor-pointer"
            >
              Limpar
            </button>
          </div>

          {/* Options list */}
          <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
            {filteredOptions.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-[var(--text-muted)]">
                {emptyText}
              </p>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selectedSet.has(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={checked}
                    onClick={() => toggleValue(opt.value)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                      checked
                        ? 'bg-[var(--primary-soft)]/60 text-[var(--text)] font-medium'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                        checked
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg)]',
                      )}
                    >
                      {checked && <Check className="h-3 w-3" strokeWidth={2.5} />}
                    </span>

                    {opt.icon ? (
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-white"
                        style={{ backgroundColor: opt.color || '#6366F1' }}
                      >
                        <DynamicCategoryIcon name={opt.icon} className="h-3 w-3" />
                      </span>
                    ) : opt.color ? (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: opt.color }}
                      />
                    ) : null}

                    <span className="truncate flex-1">{opt.label}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
