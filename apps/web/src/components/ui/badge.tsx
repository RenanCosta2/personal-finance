import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type BadgeVariant =
  | 'default'
  | 'income'
  | 'expense'
  | 'pending'
  | 'info'
  | 'muted'
  | 'outline';

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-[var(--primary-soft)] text-[var(--primary)] border border-transparent',
  income: 'bg-[var(--income-soft)] text-[var(--income)] border border-transparent',
  expense: 'bg-[var(--expense-soft)] text-[var(--expense)] border border-transparent',
  pending: 'bg-[var(--pending-soft)] text-[var(--pending)] border border-transparent',
  info: 'bg-[var(--info-soft)] text-[var(--info)] border border-transparent',
  muted: 'bg-[var(--surface-elevated)] text-[var(--text-muted)] border border-[var(--border)]',
  outline: 'bg-transparent text-[var(--text-secondary)] border border-[var(--border)]',
};

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap',
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
