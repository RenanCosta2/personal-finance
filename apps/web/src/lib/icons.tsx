import type { LucideIcon } from 'lucide-react';
import {
  Baby,
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  Car,
  Coffee,
  CreditCard,
  Dumbbell,
  Film,
  Flame,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  Heart,
  HeartPulse,
  Home,
  Laptop,
  Landmark,
  Lightbulb,
  Music,
  PawPrint,
  Phone,
  PiggyBank,
  Plane,
  Receipt,
  Repeat,
  RotateCcw,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  utensils: Utensils,
  home: Home,
  car: Car,
  'heart-pulse': HeartPulse,
  'graduation-cap': GraduationCap,
  'gamepad-2': Gamepad2,
  repeat: Repeat,
  'shopping-bag': ShoppingBag,
  receipt: Receipt,
  briefcase: Briefcase,
  laptop: Laptop,
  'trending-up': TrendingUp,
  'rotate-ccw': RotateCcw,
  tag: Tag,
  'paw-print': PawPrint,
  coffee: Coffee,
  'shopping-cart': ShoppingCart,
  plane: Plane,
  gift: Gift,
  dumbbell: Dumbbell,
  music: Music,
  film: Film,
  smartphone: Smartphone,
  wifi: Wifi,
  zap: Zap,
  flame: Flame,
  wrench: Wrench,
  shield: Shield,
  'piggy-bank': PiggyBank,
  wallet: Wallet,
  banknote: Banknote,
  'credit-card': CreditCard,
  landmark: Landmark,
  'building-2': Building2,
  bus: Bus,
  fuel: Fuel,
  shirt: Shirt,
  'book-open': BookOpen,
  heart: Heart,
  baby: Baby,
  phone: Phone,
  lightbulb: Lightbulb,
  sparkles: Sparkles,
};

export interface IconOption {
  name: string;
  label: string;
}

export const CATEGORY_ICON_OPTIONS: readonly IconOption[] = [
  { name: 'utensils', label: 'Alimentação' },
  { name: 'shopping-cart', label: 'Mercado' },
  { name: 'coffee', label: 'Café' },
  { name: 'home', label: 'Casa' },
  { name: 'zap', label: 'Energia' },
  { name: 'wifi', label: 'Internet' },
  { name: 'car', label: 'Carro' },
  { name: 'bus', label: 'Transporte' },
  { name: 'fuel', label: 'Combustível' },
  { name: 'heart-pulse', label: 'Saúde' },
  { name: 'dumbbell', label: 'Academia' },
  { name: 'graduation-cap', label: 'Educação' },
  { name: 'book-open', label: 'Livros' },
  { name: 'gamepad-2', label: 'Games' },
  { name: 'film', label: 'Entretenimento' },
  { name: 'music', label: 'Música' },
  { name: 'plane', label: 'Viagem' },
  { name: 'shopping-bag', label: 'Compras' },
  { name: 'shirt', label: 'Vestuário' },
  { name: 'paw-print', label: 'Pets' },
  { name: 'gift', label: 'Presentes' },
  { name: 'baby', label: 'Família' },
  { name: 'repeat', label: 'Assinaturas' },
  { name: 'receipt', label: 'Contas' },
  { name: 'wrench', label: 'Manutenção' },
  { name: 'shield', label: 'Seguro' },
  { name: 'smartphone', label: 'Celular' },
  { name: 'briefcase', label: 'Trabalho' },
  { name: 'laptop', label: 'Freelance' },
  { name: 'trending-up', label: 'Investimentos' },
  { name: 'piggy-bank', label: 'Economias' },
  { name: 'banknote', label: 'Dinheiro' },
  { name: 'wallet', label: 'Carteira' },
  { name: 'rotate-ccw', label: 'Reembolso' },
  { name: 'sparkles', label: 'Extras' },
  { name: 'tag', label: 'Outros' },
];

export const COLOR_PALETTE = [
  '#6366F1',
  '#8B5CF6',
  '#3B82F6',
  '#06B6D4',
  '#10B981',
  '#22C55E',
  '#84CC16',
  '#F59E0B',
  '#F97316',
  '#EF4444',
  '#EC4899',
  '#64748B',
] as const;

export function getCategoryIcon(iconName: string | null | undefined): LucideIcon {
  if (!iconName) return Tag;
  const normalized = iconName.trim().toLowerCase();
  return CATEGORY_ICON_MAP[normalized] ?? Tag;
}

interface DynamicCategoryIconProps {
  name?: string | null;
  className?: string;
}

export function DynamicCategoryIcon({ name, className }: DynamicCategoryIconProps) {
  const Icon = getCategoryIcon(name);
  return <Icon className={className} aria-hidden="true" />;
}
