import type { QueryClient } from '@tanstack/react-query';
import {
  accountsQueryOptions,
  calendarQueryOptions,
  categoriesQueryOptions,
  creditCardsQueryOptions,
  dashboardCashflowQueryOptions,
  dashboardSummaryQueryOptions,
  goalsOverviewQueryOptions,
  recurrencesQueryOptions,
  transactionsListQueryOptions,
  wishlistQueryOptions,
} from '@/hooks/use-finance-queries';
import { getCurrentYearMonth, shiftYearMonth } from '@/lib/format';

/**
 * Loaders dinâmicos centralizados por rota — reutilizados pelo `React.lazy` em `App.tsx`
 * e pelo pré-carregamento em hover/focus/touch no `AppLayout`.
 */
export const routeLoaders = {
  dashboard: () => import('@/pages/dashboard-page'),
  transactions: () => import('@/pages/transactions-page'),
  calendar: () => import('@/pages/calendar-page'),
  cards: () => import('@/pages/cards-page'),
  goals: () => import('@/pages/goals-page'),
  wishlist: () => import('@/pages/wishlist-page'),
  accounts: () => import('@/pages/accounts-page'),
  recurrences: () => import('@/pages/recurrences-page'),
  categories: () => import('@/pages/categories-page'),
  settings: () => import('@/pages/settings-page'),
  login: () => import('@/pages/login-page'),
  register: () => import('@/pages/register-page'),
  forgotPassword: () => import('@/pages/forgot-password-page'),
  resetPassword: () => import('@/pages/reset-password-page'),
} as const;

const PATH_TO_LOADER: Record<string, () => Promise<unknown>> = {
  '/': routeLoaders.dashboard,
  '/transactions': routeLoaders.transactions,
  '/calendar': routeLoaders.calendar,
  '/cards': routeLoaders.cards,
  '/goals': routeLoaders.goals,
  '/wishlist': routeLoaders.wishlist,
  '/accounts': routeLoaders.accounts,
  '/recurrences': routeLoaders.recurrences,
  '/categories': routeLoaders.categories,
  '/settings': routeLoaders.settings,
  '/login': routeLoaders.login,
  '/register': routeLoaders.register,
  '/forgot-password': routeLoaders.forgotPassword,
  '/reset-password': routeLoaders.resetPassword,
};

const preloadedChunks = new Set<string>();

function normalizePath(path: string): string {
  const withoutQuery = path.split('?')[0]?.split('#')[0] ?? '/';
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery || '/';
}

/**
 * Pré-carrega o chunk JS da rota (uma única vez) e aquece o cache do TanStack Query
 * com os dados principais da tela alvo (respeitando `staleTime` — sem refetches redundantes).
 */
export function prefetchRoute(path: string, queryClient: QueryClient): void {
  const normalized = normalizePath(path);

  // 1. Preload do chunk JS
  const loader = PATH_TO_LOADER[normalized];
  if (loader && !preloadedChunks.has(normalized)) {
    preloadedChunks.add(normalized);
    void loader().catch(() => {
      preloadedChunks.delete(normalized);
    });
  }

  // 2. Prefetch dos dados principais da rota alvo
  const currentMonth = getCurrentYearMonth();

  switch (normalized) {
    case '/': {
      void queryClient.prefetchQuery(
        dashboardSummaryQueryOptions(currentMonth, 'settlement'),
      );
      void queryClient.prefetchQuery(
        dashboardCashflowQueryOptions(
          7,
          shiftYearMonth(currentMonth, 3),
          'settlement',
        ),
      );
      break;
    }
    case '/transactions': {
      void queryClient.prefetchQuery(
        transactionsListQueryOptions({
          month: currentMonth,
          dateMode: 'settlement',
          page: 1,
          pageSize: 20,
        }),
      );
      break;
    }
    case '/calendar': {
      void queryClient.prefetchQuery(calendarQueryOptions(currentMonth));
      break;
    }
    case '/cards': {
      void queryClient.prefetchQuery(creditCardsQueryOptions(false));
      void queryClient.prefetchQuery(accountsQueryOptions(false));
      break;
    }
    case '/goals': {
      void queryClient.prefetchQuery(goalsOverviewQueryOptions(currentMonth));
      break;
    }
    case '/wishlist': {
      void queryClient.prefetchQuery(
        wishlistQueryOptions(currentMonth, { status: 'WANTING' }),
      );
      break;
    }
    case '/accounts': {
      void queryClient.prefetchQuery(accountsQueryOptions(false));
      break;
    }
    case '/recurrences': {
      void queryClient.prefetchQuery(recurrencesQueryOptions(true));
      break;
    }
    case '/categories': {
      void queryClient.prefetchQuery(categoriesQueryOptions());
      break;
    }
    default:
      break;
  }
}
