import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Toaster } from 'sonner';
import { AppLayout } from '@/components/layout/app-layout';
import {
  ProtectedRoute,
  PublicOnlyRoute,
} from '@/components/layout/protected-route';
import { Skeleton } from '@/components/ui/skeleton';
import { AuthProvider } from '@/contexts/auth-context';
import { ThemeProvider, useTheme } from '@/contexts/theme-context';
import { routeLoaders } from '@/lib/route-prefetch';

// Lazy-loaded pages (code-splitting por rota preservando named exports)
const DashboardPage = lazy(() =>
  routeLoaders.dashboard().then((m) => ({ default: m.DashboardPage })),
);
const TransactionsPage = lazy(() =>
  routeLoaders.transactions().then((m) => ({ default: m.TransactionsPage })),
);
const CalendarPage = lazy(() =>
  routeLoaders.calendar().then((m) => ({ default: m.CalendarPage })),
);
const CardsPage = lazy(() =>
  routeLoaders.cards().then((m) => ({ default: m.CardsPage })),
);
const GoalsPage = lazy(() =>
  routeLoaders.goals().then((m) => ({ default: m.GoalsPage })),
);
const WishlistPage = lazy(() =>
  routeLoaders.wishlist().then((m) => ({ default: m.WishlistPage })),
);
const AccountsPage = lazy(() =>
  routeLoaders.accounts().then((m) => ({ default: m.AccountsPage })),
);
const RecurrencesPage = lazy(() =>
  routeLoaders.recurrences().then((m) => ({ default: m.RecurrencesPage })),
);
const CategoriesPage = lazy(() =>
  routeLoaders.categories().then((m) => ({ default: m.CategoriesPage })),
);
const SettingsPage = lazy(() =>
  routeLoaders.settings().then((m) => ({ default: m.SettingsPage })),
);
const LoginPage = lazy(() =>
  routeLoaders.login().then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  routeLoaders.register().then((m) => ({ default: m.RegisterPage })),
);
const ForgotPasswordPage = lazy(() =>
  routeLoaders.forgotPassword().then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  routeLoaders.resetPassword().then((m) => ({ default: m.ResetPasswordPage })),
);

function PublicRouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--text-muted)]">
      <div className="flex items-center gap-2.5 text-xs font-medium">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" />
        <span>Carregando...</span>
      </div>
    </div>
  );
}

function ProtectedRouteFallback() {
  return (
    <div className="space-y-4 py-2">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-7 w-44 rounded-lg" />
        <Skeleton className="h-9 w-36 rounded-lg" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Skeleton key={idx} className="h-24 w-full rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-56 w-full rounded-xl" />
    </div>
  );
}

function ThemedToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{
        style: {
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          color: 'var(--text)',
        },
      }}
    />
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PublicRouteFallback />}>
            <Routes>
              {/* Public Routes (redirects authenticated users to /) */}
              <Route element={<PublicOnlyRoute />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              </Route>

              {/* Free Public Route (accessible even with an existing browser session) */}
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              {/* Protected Application Routes */}
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route
                    path="/"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <DashboardPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/transactions"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <TransactionsPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/calendar"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <CalendarPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/cards"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <CardsPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/goals"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <GoalsPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/wishlist"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <WishlistPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/accounts"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <AccountsPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/recurrences"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <RecurrencesPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/categories"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <CategoriesPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <Suspense fallback={<ProtectedRouteFallback />}>
                        <SettingsPage />
                      </Suspense>
                    }
                  />
                </Route>
              </Route>

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        <ThemedToaster />
      </AuthProvider>
    </ThemeProvider>
  );
}
