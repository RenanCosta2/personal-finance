import { Tabs } from '@/components/ui/tabs';
import type { DateMode } from '@/types/api';

interface DateModeToggleProps {
  value: DateMode;
  onChange: (mode: DateMode) => void;
  className?: string;
}

const DATE_MODE_OPTIONS = [
  { value: 'settlement' as const, label: 'Regime de Caixa' },
  { value: 'occurred' as const, label: 'Regime de Competência' },
];

export function DateModeToggle({ value, onChange, className }: DateModeToggleProps) {
  return (
    <Tabs
      options={DATE_MODE_OPTIONS}
      value={value}
      onChange={onChange}
      className={className}
    />
  );
}
