import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Moon, Sun, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormField, Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { ApiError, getFriendlyErrorMessage } from '@/lib/api';

const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'O nome deve ter no mínimo 2 caracteres.')
    .max(120, 'O nome deve ter no máximo 120 caracteres.'),
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z
    .string()
    .min(8, 'A senha deve ter no mínimo 8 caracteres.')
    .max(128, 'A senha deve ter no máximo 128 caracteres.'),
});

export function RegisterPage() {
  const { register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
  }>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [registrationDisabled, setRegistrationDisabled] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setRegistrationDisabled(false);
    setFieldErrors({});

    const parsed = registerSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      const nextErrors: { name?: string; email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'name' && !nextErrors.name) nextErrors.name = issue.message;
        if (key === 'email' && !nextErrors.email) nextErrors.email = issue.message;
        if (key === 'password' && !nextErrors.password) nextErrors.password = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await register({
        name: parsed.data.name,
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
      });
      toast.success('Conta criada com sucesso!');
      navigate('/', { replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'REGISTRATION_DISABLED') {
        setRegistrationDisabled(true);
      } else {
        setApiError(getFriendlyErrorMessage(error, 'Não foi possível criar a conta.'));
      }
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
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-md)]">
            <Wallet className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
            Criar sua conta
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Organize suas finanças com clareza e precisão.
          </p>
        </div>

        <Card>
          <CardContent className="pt-6">
            {registrationDisabled ? (
              <div className="space-y-4 text-center py-2">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--pending-soft)] text-[var(--pending)]">
                  <Lock className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    Cadastros públicos desabilitados
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Novos cadastros estão desabilitados nesta instância privada. Caso já
                    tenha acesso autorizado, entre com suas credenciais.
                  </p>
                </div>
                <Link to="/login" className="block">
                  <Button variant="secondary" className="w-full">
                    Voltar para o Login
                  </Button>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {apiError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]"
                  >
                    {apiError}
                  </div>
                )}

                <FormField label="Nome" htmlFor="reg-name" error={fieldErrors.name} required>
                  <Input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Seu nome completo"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    hasError={Boolean(fieldErrors.name)}
                    autoFocus
                  />
                </FormField>

                <FormField
                  label="E-mail"
                  htmlFor="reg-email"
                  error={fieldErrors.email}
                  required
                >
                  <Input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    placeholder="voce@exemplo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    hasError={Boolean(fieldErrors.email)}
                  />
                </FormField>

                <FormField
                  label="Senha"
                  htmlFor="reg-password"
                  error={fieldErrors.password}
                  hint="Mínimo de 8 caracteres."
                  required
                >
                  <Input
                    id="reg-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Crie uma senha forte"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    hasError={Boolean(fieldErrors.password)}
                  />
                </FormField>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={isSubmitting}
                >
                  Criar Conta
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <p className="text-center text-xs text-[var(--text-muted)]">
          Já possui uma conta?{' '}
          <Link
            to="/login"
            className="font-medium text-[var(--primary)] hover:underline"
          >
            Entrar
          </Link>
        </p>
      </div>
    </div>
  );
}
