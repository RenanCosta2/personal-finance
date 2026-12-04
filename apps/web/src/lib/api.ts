import type {
  ApiErrorCode,
  ApiErrorDetail,
  ApiErrorEnvelope,
  AuthResponse,
} from '@/types/api';

const DEFAULT_API_URL = 'http://localhost:3333/api/v1';

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL?.trim() || DEFAULT_API_URL
).replace(/\/+$/, '');

// ============================================================================
// Armazenamento EXCLUSIVO em Memória para Access Token (Nunca localStorage!)
// ============================================================================

let accessTokenInMemory: string | null = null;
let inFlightRefreshPromise: Promise<AuthResponse | null> | null = null;
let bootstrapPromise: Promise<AuthResponse | null> | null = null;

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

export function getAccessToken(): string | null {
  return accessTokenInMemory;
}

export function setAccessToken(token: string | null): void {
  accessTokenInMemory = token;
}

export function clearSessionMemory(): void {
  accessTokenInMemory = null;
  bootstrapPromise = null;
}

export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  for (const listener of unauthorizedListeners) {
    listener();
  }
}

// ============================================================================
// Classe de Erro Padronizada do Envelope da API
// ============================================================================

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly details?: ApiErrorDetail[];

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details?: ApiErrorDetail[],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getFriendlyErrorMessage(error: unknown, fallback = 'Ocorreu um erro inesperado.'): string {
  if (error instanceof ApiError) {
    if (error.code === 'REGISTRATION_DISABLED') {
      return 'Novos cadastros estão desabilitados nesta instância.';
    }
    if (error.code === 'RATE_LIMITED') {
      return 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.';
    }
    if (error.details && error.details.length > 0) {
      return error.details[0]?.message || error.message;
    }
    return error.message || fallback;
  }
  if (error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as Partial<ApiErrorEnvelope>;
    if (body && body.error && typeof body.error.message === 'string') {
      return new ApiError(
        response.status,
        body.error.code ?? 'INTERNAL_ERROR',
        body.error.message,
        body.error.details,
      );
    }
  } catch {
    // Corpo não-JSON ou vazio
  }

  return new ApiError(
    response.status,
    response.status === 401 ? 'UNAUTHORIZED' : 'INTERNAL_ERROR',
    response.statusText || 'Erro ao comunicar com o servidor.',
  );
}

// ============================================================================
// Mutex / Fila Única de Refresh Token (CRÍTICO — Anti-Reuso de Família)
// ============================================================================

/**
 * Executa uma ÚNICA chamada `POST /auth/refresh` por vez.
 * Chamadas concorrentes compartilham a mesma Promise em andamento,
 * impedindo colisão de rotação do cookie HttpOnly `refresh_token`.
 */
export async function refreshSessionOnce(): Promise<AuthResponse | null> {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        setAccessToken(null);
        return null;
      }

      const data = (await response.json()) as AuthResponse;
      setAccessToken(data.accessToken);
      return data;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      inFlightRefreshPromise = null;
    }
  })();

  return inFlightRefreshPromise;
}

/**
 * Bootstrap inicial de sessão (seguro sob React 19 StrictMode):
 * garante que apenas uma tentativa inicial de POST /auth/refresh seja disparada
 * no carregamento da SPA.
 */
export function bootstrapSessionOnce(): Promise<AuthResponse | null> {
  if (!bootstrapPromise) {
    bootstrapPromise = refreshSessionOnce();
  }
  return bootstrapPromise;
}

// ============================================================================
// Cliente HTTP Centralizado
// ============================================================================

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  idempotencyKey?: string;
  skipAuth?: boolean;
  includeCredentials?: boolean;
  signal?: AbortSignal;
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | null | undefined>,
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${API_BASE_URL}${normalizedPath}`);

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, String(value));
    }
  }

  return url.toString();
}

async function executeFetch(
  url: string,
  options: ApiRequestOptions,
  token: string | null,
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (!options.skipAuth && token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const isAuthEndpoint = url.includes('/auth/');
  const credentials: RequestCredentials =
    options.includeCredentials || isAuthEndpoint ? 'include' : 'same-origin';

  return fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials,
    signal: options.signal,
  });
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const url = buildUrl(path, options.query);
  const currentToken = getAccessToken();

  let response: Response;
  try {
    response = await executeFetch(url, options, currentToken);
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Não foi possível conectar à API. Verifique sua conexão e tente novamente.',
    );
  }

  // Interceptor de 401 com mutex único de refresh (somente para rotas autenticadas)
  if (response.status === 401 && !options.skipAuth && !path.startsWith('/auth/')) {
    const refreshed = await refreshSessionOnce();
    if (refreshed?.accessToken) {
      try {
        response = await executeFetch(url, options, refreshed.accessToken);
      } catch {
        throw new ApiError(
          0,
          'NETWORK_ERROR',
          'Não foi possível conectar à API após renovar a sessão.',
        );
      }
    } else {
      clearSessionMemory();
      notifyUnauthorized();
      throw await parseErrorResponse(response);
    }

    if (response.status === 401) {
      clearSessionMemory();
      notifyUnauthorized();
      throw await parseErrorResponse(response);
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}
