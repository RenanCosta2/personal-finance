import { useCallback, useState, type CSSProperties } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  CalendarDays,
  CreditCard,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Moon,
  Plus,
  Repeat,
  Settings,
  Sparkles,
  Sun,
  Tags,
  Target,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { TransactionModal } from '@/components/transactions/transaction-modal';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/empty-state';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import {
  accountsQueryOptions,
  categoriesQueryOptions,
  creditCardsQueryOptions,
} from '@/hooks/use-finance-queries';
import { prefetchRoute } from '@/lib/route-prefetch';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Movimentações', icon: ArrowLeftRight, end: false },
  { to: '/calendar', label: 'Calendário', icon: CalendarDays, end: false },
  { to: '/cards', label: 'Cartões & Faturas', icon: CreditCard, end: false },
  { to: '/goals', label: 'Metas', icon: Target, end: false },
  { to: '/wishlist', label: 'Lista de Desejos', icon: Sparkles, end: false },
  { to: '/accounts', label: 'Contas', icon: Landmark, end: false },
  { to: '/recurrences', label: 'Recorrências', icon: Repeat, end: false },
  { to: '/categories', label: 'Categorias', icon: Tags, end: false },
  { to: '/settings', label: 'Configurações', icon: Settings, end: false },
] as const;

const MORE_SHEET_ITEMS = [
  {
    to: '/cards',
    label: 'Cartões & Faturas',
    icon: CreditCard,
    iconBg: 'bg-[var(--primary-soft)] text-[var(--primary)]',
  },
  {
    to: '/goals',
    label: 'Metas',
    icon: Target,
    iconBg: 'bg-[var(--income-soft)] text-[var(--income)]',
  },
  {
    to: '/wishlist',
    label: 'Lista de Desejos',
    icon: Sparkles,
    iconBg: 'bg-[var(--pending-soft)] text-[var(--pending)]',
  },
  {
    to: '/accounts',
    label: 'Contas',
    icon: Landmark,
    iconBg: 'bg-[var(--info-soft)] text-[var(--info)]',
  },
  {
    to: '/recurrences',
    label: 'Recorrências',
    icon: Repeat,
    iconBg: 'bg-[var(--expense-soft)] text-[var(--expense)]',
  },
  {
    to: '/categories',
    label: 'Categorias',
    icon: Tags,
    iconBg: 'bg-[var(--primary-soft)] text-[var(--primary)]',
  },
  {
    to: '/settings',
    label: 'Configurações',
    icon: Settings,
    iconBg: 'bg-[var(--surface-elevated)] text-[var(--text-secondary)]',
  },
] as const;

const MORE_PATHS = new Set<string>(MORE_SHEET_ITEMS.map((i) => i.to));

function getMobilePageTitle(pathname: string): string {
  const match = NAV_ITEMS.find((item) =>
    item.end ? pathname === item.to : pathname.startsWith(item.to),
  );
  return match?.label ?? 'Finanças';
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const closeMoreSheet = useCallback(() => setMoreSheetOpen(false), []);
  const closeQuickModal = useCallback(() => setQuickModalOpen(false), []);
  const closeLogoutConfirm = useCallback(() => setLogoutConfirmOpen(false), []);
  const handlePrefetch = useCallback(
    (to: string) => prefetchRoute(to, queryClient),
    [queryClient],
  );
  const handlePrefetchQuickModal = useCallback(() => {
    void queryClient.prefetchQuery(categoriesQueryOptions('EXPENSE'));
    void queryClient.prefetchQuery(accountsQueryOptions(false));
    void queryClient.prefetchQuery(creditCardsQueryOptions(false));
  }, [queryClient]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      setLogoutConfirmOpen(false);
      toast.success('Sessão encerrada.');
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  const userInitials = user?.name
    ? user.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('')
    : 'U';

  const isMoreActive =
    moreSheetOpen ||
    Array.from(MORE_PATHS).some((p) => location.pathname.startsWith(p));

  const mobileTitle = getMobilePageTitle(location.pathname);

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Fixed Sidebar (100% preservada em lg+) */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col border-r border-[var(--border)] bg-[var(--surface)]">
        <div className="flex h-full flex-col">
          {/* Brand */}
          <div className="flex h-16 items-center justify-between border-b border-[var(--border)] px-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs">
                <Wallet className="h-4 w-4" />
              </div>
              <div className="leading-tight">
                <span className="block text-sm font-semibold tracking-tight text-[var(--text)]">
                  Finanças
                </span>
                <span className="block text-[11px] text-[var(--text-muted)]">
                  Controle Pessoal
                </span>
              </div>
            </div>
          </div>

          {/* Primary Action */}
          <div className="px-4 pt-4 pb-2">
            <Button
              className="w-full justify-center"
              onClick={() => setQuickModalOpen(true)}
              onMouseEnter={handlePrefetchQuickModal}
              onFocus={handlePrefetchQuickModal}
            >
              <Plus className="h-4 w-4" />
              Nova Movimentação
            </Button>
          </div>

          {/* Navigation */}
          <nav
            aria-label="Navegação principal"
            className="flex-1 space-y-1 overflow-y-auto px-3 py-3"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onMouseEnter={() => handlePrefetch(item.to)}
                  onFocus={() => handlePrefetch(item.to)}
                  onTouchStart={() => handlePrefetch(item.to)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150',
                      isActive
                        ? 'bg-[var(--primary-soft)] text-[var(--primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]',
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Footer: Theme toggle + User info + Logout */}
          <div className="border-t border-[var(--border)] p-3 space-y-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-all duration-150 hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
              aria-label="Alternar tema claro e escuro"
            >
              <span className="flex items-center gap-2">
                {theme === 'dark' ? (
                  <Moon className="h-3.5 w-3.5 text-[var(--primary)]" />
                ) : (
                  <Sun className="h-3.5 w-3.5 text-[var(--pending)]" />
                )}
                <span>Tema {theme === 'dark' ? 'Escuro' : 'Claro'}</span>
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">Alternar</span>
            </button>

            <div className="flex items-center gap-1.5 rounded-lg bg-[var(--surface-elevated)]/60 p-1.5">
              <Link
                to="/settings"
                title="Abrir configurações da conta"
                onMouseEnter={() => handlePrefetch('/settings')}
                onFocus={() => handlePrefetch('/settings')}
                onTouchStart={() => handlePrefetch('/settings')}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 transition-colors hover:bg-[var(--surface-hover)]/70"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-xs font-semibold text-[var(--primary)]">
                  {userInitials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[var(--text)]">
                    {user?.name}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                    {user?.email}
                  </p>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                disabled={isLoggingOut}
                title="Sair"
                aria-label="Sair da conta"
                className="rounded-lg p-1.5 text-[var(--text-muted)] transition-all duration-150 hover:bg-[var(--expense-soft)] hover:text-[var(--expense)] cursor-pointer disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Compact Mobile Header (App-Like — sem hambúrguer nem botão Nova competindo) */}
        <header className="sticky top-0 z-20 flex h-13 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/92 px-3.5 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/"
              aria-label="Ir para o início"
              onMouseEnter={() => handlePrefetch('/')}
              onFocus={() => handlePrefetch('/')}
              onTouchStart={() => handlePrefetch('/')}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs"
            >
              <Wallet className="h-3.5 w-3.5" />
            </Link>
            <span className="truncate text-sm font-semibold tracking-tight text-[var(--text)]">
              {mobileTitle}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Alternar tema claro e escuro"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] transition-all duration-150 active:scale-95 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <Link
              to="/settings"
              aria-label="Configurações da conta"
              onMouseEnter={() => handlePrefetch('/settings')}
              onFocus={() => handlePrefetch('/settings')}
              onTouchStart={() => handlePrefetch('/settings')}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--primary-soft)] text-xs font-semibold text-[var(--primary)] border border-[var(--primary)]/20 transition-all duration-150 active:scale-95"
            >
              {userInitials}
            </Link>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 pt-4 pb-24 sm:px-6 lg:px-8 lg:pt-6 lg:pb-12">
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Zona do Polegar — 5 posições) */}
      <nav
        aria-label="Navegação inferior"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-1">
          {/* 1. Início */}
          <NavLink
            to="/"
            end
            onMouseEnter={() => handlePrefetch('/')}
            onFocus={() => handlePrefetch('/')}
            onTouchStart={() => handlePrefetch('/')}
            className={({ isActive }) =>
              cn(
                'relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-medium transition-all duration-200 active:scale-[0.92]',
                isActive
                  ? 'text-[var(--primary)]'
                  : 'text-[var(--text-muted)] active:text-[var(--text)]',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute top-0.5 h-1 w-5 rounded-full bg-[var(--primary)] transition-all duration-200',
                    isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-50',
                  )}
                />
                <LayoutDashboard
                  className={cn(
                    'h-5 w-5 transition-transform duration-200',
                    isActive && 'scale-105',
                  )}
                />
                <span>Início</span>
              </>
            )}
          </NavLink>

          {/* 2. Extrato */}
          <NavLink
            to="/transactions"
            onMouseEnter={() => handlePrefetch('/transactions')}
            onFocus={() => handlePrefetch('/transactions')}
            onTouchStart={() => handlePrefetch('/transactions')}
            className={({ isActive }) =>
              cn(
                'relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-medium transition-all duration-200 active:scale-[0.92]',
                isActive
                  ? 'text-[var(--primary)]'
                  : 'text-[var(--text-muted)] active:text-[var(--text)]',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute top-0.5 h-1 w-5 rounded-full bg-[var(--primary)] transition-all duration-200',
                    isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-50',
                  )}
                />
                <ArrowLeftRight
                  className={cn(
                    'h-5 w-5 transition-transform duration-200',
                    isActive && 'scale-105',
                  )}
                />
                <span>Extrato</span>
              </>
            )}
          </NavLink>

          {/* 3. Botão Central + (Destaque com Spring + Rotação 45° quando aberto) */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setQuickModalOpen(true)}
              onMouseEnter={handlePrefetchQuickModal}
              onFocus={handlePrefetchQuickModal}
              onTouchStart={handlePrefetchQuickModal}
              aria-label="Nova movimentação"
              aria-expanded={quickModalOpen}
              className={cn(
                'flex h-12 w-12 -mt-4 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-md)] ring-4 ring-[var(--bg)] transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-90 cursor-pointer',
                quickModalOpen &&
                  '-translate-y-0.5 scale-105 shadow-[0_8px_24px_var(--ring)]',
              )}
            >
              <Plus
                className={cn(
                  'h-6 w-6 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
                  quickModalOpen && 'rotate-45',
                )}
                strokeWidth={2.5}
              />
            </button>
          </div>

          {/* 4. Calendário */}
          <NavLink
            to="/calendar"
            onMouseEnter={() => handlePrefetch('/calendar')}
            onFocus={() => handlePrefetch('/calendar')}
            onTouchStart={() => handlePrefetch('/calendar')}
            className={({ isActive }) =>
              cn(
                'relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-medium transition-all duration-200 active:scale-[0.92]',
                isActive
                  ? 'text-[var(--primary)]'
                  : 'text-[var(--text-muted)] active:text-[var(--text)]',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute top-0.5 h-1 w-5 rounded-full bg-[var(--primary)] transition-all duration-200',
                    isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-50',
                  )}
                />
                <CalendarDays
                  className={cn(
                    'h-5 w-5 transition-transform duration-200',
                    isActive && 'scale-105',
                  )}
                />
                <span>Calendário</span>
              </>
            )}
          </NavLink>

          {/* 5. Mais */}
          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            aria-label="Mais opções"
            aria-expanded={moreSheetOpen}
            className={cn(
              'relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-medium transition-all duration-200 active:scale-[0.92] cursor-pointer',
              isMoreActive
                ? 'text-[var(--primary)]'
                : 'text-[var(--text-muted)] active:text-[var(--text)]',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-0.5 h-1 w-5 rounded-full bg-[var(--primary)] transition-all duration-200',
                isMoreActive ? 'opacity-100 scale-100' : 'opacity-0 scale-50',
              )}
            />
            <LayoutGrid
              className={cn(
                'h-5 w-5 transition-transform duration-200',
                isMoreActive && 'scale-105',
              )}
            />
            <span>Mais</span>
          </button>
        </div>
      </nav>

      {/* Bottom Sheet "Mais" (Mobile) */}
      <Dialog
        open={moreSheetOpen}
        onClose={closeMoreSheet}
        title="Mais opções"
        description="Acesse cadastros, planejamento e configurações"
        size="sm"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            {MORE_SHEET_ITEMS.map((item, index) => {
              const Icon = item.icon;
              const active = location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={closeMoreSheet}
                  onMouseEnter={() => handlePrefetch(item.to)}
                  onFocus={() => handlePrefetch(item.to)}
                  onTouchStart={() => handlePrefetch(item.to)}
                  style={{ '--stagger-index': Math.min(index, 7) } as CSSProperties}
                  className={cn(
                    'stagger-item flex items-center gap-2.5 rounded-xl border p-3 transition-all duration-150 active:scale-[0.96]',
                    active
                      ? 'border-[var(--primary)]/50 bg-[var(--primary-soft)]/50 text-[var(--primary)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:bg-[var(--surface-elevated)]',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                      item.iconBg,
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-xs font-medium leading-tight">
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Resumo do usuário + Logout */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]/50 p-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-xs font-semibold text-[var(--primary)]">
                {userInitials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[var(--text)]">
                  {user?.name}
                </p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  {user?.email}
                </p>
              </div>
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setMoreSheetOpen(false);
                setLogoutConfirmOpen(true);
              }}
              className="shrink-0 text-[var(--expense)] border-[var(--expense)]/30 hover:bg-[var(--expense-soft)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Global Unified Transaction Modal (Simples + Compra Parcelada) */}
      <TransactionModal
        open={quickModalOpen}
        onClose={closeQuickModal}
      />

      {/* Confirmação de Logout */}
      <ConfirmDialog
        open={logoutConfirmOpen}
        onClose={closeLogoutConfirm}
        onConfirm={() => void handleLogout()}
        title="Sair da conta"
        description="Deseja realmente sair da sua conta?"
        confirmLabel="Sair"
        cancelLabel="Cancelar"
        variant="danger"
        isLoading={isLoggingOut}
      />
    </div>
  );
}
