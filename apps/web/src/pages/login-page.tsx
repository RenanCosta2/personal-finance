import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Moon, Sun, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormField, Input, Label } from '@/components/ui/input';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { getFriendlyErrorMessage } from '@/lib/api';

const loginSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(8, 'A senha deve ter no mínimo 8 caracteres.'),
});

export function LoginPage() {
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setFieldErrors({});

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'email' && !nextErrors.email) nextErrors.email = issue.message;
        if (key === 'password' && !nextErrors.password) nextErrors.password = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await login({
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
      });
      toast.success('Bem-vindo de volta!');
      navigate(from, { replace: true });
    } catch (error) {
      setApiError(getFriendlyErrorMessage(error, 'Credenciais inválidas.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-4 py-12">
      {/* Theme Toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Alternar tema claro e escuro"
        className="fixed right-5 top-5 flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text)] cursor-pointer"
      >
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="w-full max-w-sm space-y-6">
        {/* Header */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-md)]">
            <Wallet className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
            Entrar no Finanças
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Acesse seu fluxo de caixa, faturas e previsões mensais.
          </p>
        </div>

        <Card>
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {apiError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]"
                >
                  {apiError}
                </div>
              )}

              <FormField label="E-mail" htmlFor="login-email" error={fieldErrors.email} required>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="voce@exemplo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  hasError={Boolean(fieldErrors.email)}
                  autoFocus
                />
              </FormField>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="login-password" className="mb-0">
                    Senha<span className="ml-0.5 text-[var(--expense)]">*</span>
                  </Label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-[var(--primary)] hover:underline"
                  >
                    Esqueci minha senha
                  </Link>
                </div>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Mínimo 8 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  hasError={Boolean(fieldErrors.password)}
                />
                {fieldErrors.password && (
                  <p className="text-xs text-[var(--expense)]">{fieldErrors.password}</p>
                )}
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={isSubmitting}
              >
                Entrar
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-[var(--text-muted)]">
          Ainda não tem uma conta?{' '}
          <Link
            to="/register"
            className="font-medium text-[var(--primary)] hover:underline"
          >
            Criar conta
          </Link>
        </p>
      </div>
    </div>
  );
}
