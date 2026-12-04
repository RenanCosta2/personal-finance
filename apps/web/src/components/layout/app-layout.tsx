import { useCallback, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  CalendarDays,
  CreditCard,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Repeat,
  Settings,
  Sparkles,
  Sun,
  Tags,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { TransactionModal } from '@/components/transactions/transaction-modal';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/empty-state';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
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

export function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const closeQuickModal = useCallback(() => setQuickModalOpen(false), []);
  const closeLogoutConfirm = useCallback(() => setLogoutConfirmOpen(false), []);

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

  const renderSidebarContent = (isMobile = false) => (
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
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition-all duration-150 hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Primary Action */}
      <div className="px-4 pt-4 pb-2">
        <Button
          className="w-full justify-center"
          onClick={() => {
            setMobileMenuOpen(false);
            setQuickModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Nova Movimentação
        </Button>
      </div>

      {/* Navigation */}
      <nav aria-label="Navegação principal" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileMenuOpen(false)}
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
            onClick={() => setMobileMenuOpen(false)}
            title="Abrir configurações da conta"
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
            onClick={() => {
              setMobileMenuOpen(false);
              setLogoutConfirmOpen(true);
            }}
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
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col border-r border-[var(--border)] bg-[var(--surface)]">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="dialog-backdrop-enter fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-md)]">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Mobile Header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/90 px-4 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] transition-all duration-150 hover:bg-[var(--surface-elevated)] cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)]">
                <Wallet className="h-3.5 w-3.5" />
              </div>
              <span className="text-sm font-semibold tracking-tight">Finanças</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Alternar tema"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] transition-all duration-150 hover:bg-[var(--surface-elevated)] cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <Button size="sm" onClick={() => setQuickModalOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Nova
            </Button>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-12 sm:px-6 lg:px-8">
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>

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
