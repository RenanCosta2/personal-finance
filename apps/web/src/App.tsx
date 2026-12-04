import { useQuery } from '@tanstack/react-query';
import { Activity, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { z } from 'zod';

const healthResponseSchema = z.object({
  status: z.enum(['ok', 'error']),
  database: z.enum(['up', 'down']),
  timestamp: z.string(),
});

type HealthResponse = z.infer<typeof healthResponseSchema>;

const API_BASE_URL =
  import.meta.env.VITE_API_URL?.trim() || 'http://localhost:3333/api/v1';

const HEALTH_URL = new URL('/health', API_BASE_URL).toString();

async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(HEALTH_URL, {
    credentials: 'include',
  });

  const payload: unknown = await response.json();
  const parsed = healthResponseSchema.parse(payload);

  if (!response.ok) {
    throw new Error(`API retornou status ${response.status} (database: ${parsed.database})`);
  }

  return parsed;
}

export function App() {
  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['api-health'],
    queryFn: fetchHealth,
  });

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-lg">
        <header className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-emerald-400" />
            <h1 className="text-lg font-semibold text-slate-100">
              Finanças Pessoais — Infraestrutura
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Testar
          </button>
        </header>

        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2">
            <span className="text-slate-400">API Base</span>
            <code className="text-xs text-slate-200">{API_BASE_URL}</code>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2">
            <span className="text-slate-400">Healthcheck</span>
            <code className="text-xs text-slate-200">{HEALTH_URL}</code>
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-slate-800 bg-slate-950/70 p-4 text-sm">
          {isLoading && <p className="text-slate-400">Consultando GET /health...</p>}

          {!isLoading && data && (
            <div className="flex items-start gap-2.5 text-emerald-400">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium">
                  API operacional ({data.status}) · PostgreSQL ({data.database})
                </p>
                <p className="text-xs text-slate-400">Timestamp: {data.timestamp}</p>
              </div>
            </div>
          )}

          {!isLoading && error && (
            <div className="flex items-start gap-2.5 text-rose-400">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium">Falha ao conectar com a API</p>
                <p className="text-xs text-slate-400">
                  {error instanceof Error ? error.message : 'Erro desconhecido'}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
