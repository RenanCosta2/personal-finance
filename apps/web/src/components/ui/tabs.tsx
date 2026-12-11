import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface TabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface TabsProps<T extends string> {
  options: readonly TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

interface PillGeometry {
  left: number;
  width: number;
  ready: boolean;
  animated: boolean;
}

export function Tabs<T extends string>({
  options,
  value,
  onChange,
  className,
}: TabsProps<T>) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Map<T, HTMLButtonElement | null>>(new Map());
  const readyRef = useRef(false);

  const [pillStyle, setPillStyle] = useState<PillGeometry>({
    left: 0,
    width: 0,
    ready: false,
    animated: false,
  });

  const measureActivePill = useCallback(() => {
    const activeBtn = buttonRefs.current.get(value);
    if (!activeBtn) return;

    const nextWidth = activeBtn.offsetWidth;
    const nextLeft = activeBtn.offsetLeft;
    if (nextWidth <= 0) return;

    const wasReady = readyRef.current;
    readyRef.current = true;

    setPillStyle((prev) => {
      if (
        prev.ready &&
        prev.left === nextLeft &&
        prev.width === nextWidth &&
        prev.animated === wasReady
      ) {
        return prev;
      }
      return {
        left: nextLeft,
        width: nextWidth,
        ready: true,
        animated: wasReady,
      };
    });
  }, [value]);

  useLayoutEffect(() => {
    measureActivePill();
  }, [measureActivePill, options]);

  // Ativa animação apenas após o primeiro frame posicionado (evita deslize vindo do 0 no mount)
  useEffect(() => {
    if (!pillStyle.ready || pillStyle.animated) return;
    const rafId = window.requestAnimationFrame(() => {
      setPillStyle((prev) => (prev.ready && !prev.animated ? { ...prev, animated: true } : prev));
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pillStyle.ready, pillStyle.animated]);

  useEffect(() => {
    const listEl = listRef.current;
    if (!listEl) return;

    const handleResize = () => measureActivePill();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    observer?.observe(listEl);
    window.addEventListener('resize', handleResize);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, [measureActivePill]);

  return (
    <div
      ref={listRef}
      role="tablist"
      className={cn(
        'relative inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-0.5',
        className,
      )}
    >
      {pillStyle.ready && (
        <span
          aria-hidden="true"
          style={{
            transform: `translateX(${pillStyle.left}px)`,
            width: `${pillStyle.width}px`,
          }}
          className={cn(
            'tabs-sliding-pill pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-md bg-[var(--surface)] shadow-xs',
            pillStyle.animated &&
              'transition-[transform,width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform',
          )}
        />
      )}

      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonRefs.current.set(option.value, el);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative z-10 inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium text-center transition-colors duration-150 cursor-pointer whitespace-nowrap',
              active
                ? cn('text-[var(--text)]', !pillStyle.ready && 'bg-[var(--surface)] shadow-xs')
                : 'text-[var(--text-muted)] hover:text-[var(--text)]',
            )}
          >
            <span className="truncate">{option.label}</span>
            {option.count !== undefined && (
              <span
                className={cn(
                  'inline-flex shrink-0 items-center justify-center rounded-full px-1.5 py-0.2 text-[10px] tabular-nums transition-colors duration-150',
                  active
                    ? 'bg-[var(--primary-soft)] text-[var(--primary)]'
                    : 'bg-[var(--border)]/60 text-[var(--text-muted)]',
                )}
              >
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
