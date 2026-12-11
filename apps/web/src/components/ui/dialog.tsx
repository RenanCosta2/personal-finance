import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

// Contador global de modais abertos para evitar travamento definitivo do scroll
let openDialogCount = 0;
let savedBodyOverflow: string | null = null;

function lockBodyScroll(): void {
  if (openDialogCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  openDialogCount += 1;
}

function unlockBodyScroll(): void {
  openDialogCount = Math.max(0, openDialogCount - 1);
  if (openDialogCount === 0) {
    document.body.style.overflow = savedBodyOverflow ?? '';
    savedBodyOverflow = null;
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

type DialogPhase = 'entering' | 'open' | 'exiting';
type DragAxis = 'pending' | 'vertical' | 'ignored';

const ENTER_DURATION_MS = 320;
const EXIT_DURATION_MS = 220;
const MOBILE_BREAKPOINT_PX = 640;
const SWIPE_DISTANCE_THRESHOLD = 90;
const SWIPE_VELOCITY_THRESHOLD = 0.45;
const SWIPE_VELOCITY_MIN_DISTANCE = 35;

const sizeMap = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-3xl',
};

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: DialogProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [isRendered, setIsRendered] = useState(open);
  const [phase, setPhase] = useState<DialogPhase>(open ? 'open' : 'entering');
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dismissedBySwipe, setDismissedBySwipe] = useState(false);

  const touchStartRef = useRef<{
    startY: number;
    startX: number;
    startTime: number;
    axis: DragAxis;
    active: boolean;
  }>({
    startY: 0,
    startX: 0,
    startTime: 0,
    axis: 'pending',
    active: false,
  });

  // Scroll lock e ESC 100% pareados ao estado lógico `open` (nunca vaza overflow: hidden)
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };

    lockBodyScroll();
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      unlockBodyScroll();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Controle de montagem para animar entrada e saída suavemente
  useEffect(() => {
    const reduced = prefersReducedMotion();

    if (open) {
      setDragY(0);
      setIsDragging(false);
      setDismissedBySwipe(false);
      setIsRendered(true);

      if (reduced) {
        setPhase('open');
        return;
      }

      setPhase('entering');
      const timer = window.setTimeout(() => {
        setPhase('open');
      }, ENTER_DURATION_MS);

      return () => window.clearTimeout(timer);
    }

    if (!isRendered) return;

    if (reduced) {
      setDragY(0);
      setIsDragging(false);
      setDismissedBySwipe(false);
      setIsRendered(false);
      return;
    }

    setPhase('exiting');
    const timer = window.setTimeout(() => {
      setIsRendered(false);
      setDragY(0);
      setIsDragging(false);
      setDismissedBySwipe(false);
    }, EXIT_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [open, isRendered]);

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (!open || window.innerWidth >= MOBILE_BREAKPOINT_PX) return;
    if (event.touches.length !== 1) return;

    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea')) return;

    const touch = event.touches[0];
    if (!touch) return;

    touchStartRef.current = {
      startY: touch.clientY,
      startX: touch.clientX,
      startTime: performance.now(),
      axis: 'pending',
      active: true,
    };
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const state = touchStartRef.current;
    if (!state.active || event.touches.length !== 1) return;

    const touch = event.touches[0];
    if (!touch) return;

    const deltaY = touch.clientY - state.startY;
    const deltaX = touch.clientX - state.startX;

    if (state.axis === 'pending') {
      if (Math.abs(deltaY) < 6 && Math.abs(deltaX) < 6) return;
      if (deltaY > 6 && Math.abs(deltaY) > Math.abs(deltaX)) {
        state.axis = 'vertical';
      } else {
        state.axis = 'ignored';
        state.active = false;
        return;
      }
    }

    if (state.axis === 'vertical') {
      setIsDragging(true);
      setDragY(Math.max(0, deltaY));
    }
  };

  const finishTouchDrag = (cancelled: boolean) => {
    const state = touchStartRef.current;
    if (!state.active) return;

    const wasVertical = state.axis === 'vertical';
    const currentDragY = dragY;
    const elapsed = Math.max(1, performance.now() - state.startTime);
    const velocity = currentDragY / elapsed;

    state.active = false;
    state.axis = 'pending';
    setIsDragging(false);

    if (!wasVertical) return;

    const shouldDismiss =
      !cancelled &&
      (currentDragY >= SWIPE_DISTANCE_THRESHOLD ||
        (velocity > SWIPE_VELOCITY_THRESHOLD &&
          currentDragY >= SWIPE_VELOCITY_MIN_DISTANCE));

    if (shouldDismiss) {
      setDismissedBySwipe(true);
      onCloseRef.current();
    } else {
      setDragY(0);
    }
  };

  if (!isRendered) return null;

  const isExiting = phase === 'exiting';
  const isSwipeDismissing = isExiting && dismissedBySwipe;

  const backdropStyle: React.CSSProperties | undefined = isDragging
    ? {
        opacity: Math.max(0.2, 1 - dragY / 360),
        transition: 'none',
      }
    : undefined;

  const panelStyle: React.CSSProperties | undefined = isDragging
    ? {
        transform: `translateY(${dragY}px)`,
        transition: 'none',
      }
    : isSwipeDismissing
      ? {
          transform: 'translateY(100%)',
          opacity: 0.7,
          transition:
            'transform 220ms cubic-bezier(0.32, 0, 0.67, 0), opacity 220ms ease-in',
        }
      : dragY > 0
        ? {
            transform: 'translateY(0)',
            transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
          }
        : undefined;

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4',
        isExiting && 'pointer-events-none',
      )}
      role="dialog"
      aria-modal="true"
      aria-labelledby="dialog-title"
    >
      {/* Backdrop */}
      <div
        className={cn(
          'fixed inset-0 bg-black/65 backdrop-blur-[2px]',
          phase === 'entering' && 'dialog-backdrop-enter',
          isExiting && 'dialog-backdrop-exit',
        )}
        style={backdropStyle}
        onClick={() => {
          if (open) onCloseRef.current();
        }}
        aria-hidden="true"
      />

      {/* Panel — Bottom Sheet em mobile (<640px) e Modal centralizado em sm+ */}
      <div
        style={panelStyle}
        className={cn(
          'relative z-10 flex max-h-[92dvh] sm:max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border-t sm:border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-md)]',
          phase === 'entering' && 'dialog-panel-enter',
          isExiting && !isSwipeDismissing && 'dialog-panel-exit',
          !isDragging && !isSwipeDismissing && phase === 'open' && 'transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          sizeMap[size],
        )}
      >
        {/* Área de arraste (puxador + cabeçalho em mobile) — scroll interno do conteúdo permanece 100% livre */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={() => finishTouchDrag(false)}
          onTouchCancel={() => finishTouchDrag(true)}
          className="shrink-0 touch-none sm:touch-auto select-none sm:select-auto"
        >
          {/* Drag handle visual em mobile */}
          <div className="flex justify-center pt-2.5 pb-0.5 sm:hidden" aria-hidden="true">
            <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
          </div>

          <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
            <div className="min-w-0">
              <h2
                id="dialog-title"
                className="text-base font-semibold tracking-tight text-[var(--text)]"
              >
                {title}
              </h2>
              {description && (
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">{description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onCloseRef.current()}
              aria-label="Fechar janela"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-all duration-150 hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] active:scale-90 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          className={cn(
            'overflow-y-auto px-4 py-4 sm:px-6 sm:py-5',
            !footer && 'pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5',
          )}
        >
          {children}
        </div>

        {footer && (
          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border)] bg-[var(--surface-elevated)]/40 px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
