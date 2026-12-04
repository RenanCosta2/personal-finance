import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  MailCheck,
  Moon,
  Sun,
  Wallet,
} from 'lucide-react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormField, Input } from '@/components/ui/input';
import { useTheme } from '@/contexts/theme-context';
import { apiRequest, getFriendlyErrorMessage } from '@/lib/api';
import type { ForgotPasswordRequest, MessageResponse } from '@/types/api';

const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Informe um e-mail válido.')
    .max(255, 'E-mail deve ter no máximo 255 caracteres.')
    .transform((v) => v.toLowerCase()),
});

export function ForgotPasswordPage() {
  const { theme, toggleTheme } = useTheme();

  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [apiError, setApiError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setFieldError(undefined);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Informe um e-mail válido.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: ForgotPasswordRequest = { email: parsed.data.email };
      const response = await apiRequest<MessageResponse>('/auth/forgot-password', {
        method: 'POST',
        body: payload,
        skipAuth: true,
      });
      setSubmittedMessage(
        response.message ||
          'Se o e-mail estiver cadastrado, enviaremos um link para redefinição de senha.',
      );
    } catch (error) {
      setApiError(
        getFriendlyErrorMessage(
          error,
          'Não foi possível processar a solicitação. Tente novamente.',
        ),
      );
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
            Recuperar senha
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Informe seu e-mail para receber um link seguro de redefinição.
          </p>
        </div>

        <Card>
          <CardContent className="pt-6">
            {submittedMessage ? (
              <div className="page-enter space-y-4 text-center py-1">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--income-soft)] text-[var(--income)]">
                  <MailCheck className="h-5 w-5" />
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    Verifique seu e-mail
                  </h2>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {submittedMessage}
                  </p>
                  <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    Caso não encontre na caixa de entrada, verifique a pasta de spam ou
                    lixo eletrônico. O link tem validade de 30 minutos.
                  </p>
                </div>

                <div className="space-y-2 pt-2">
                  <Link to="/login" className="block">
                    <Button className="w-full">
                      <ArrowLeft className="h-4 w-4" />
                      Voltar para o login
                    </Button>
                  </Link>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    onClick={() => {
                      setSubmittedMessage(null);
                      setEmail('');
                      setApiError(null);
                      setFieldError(undefined);
                    }}
                  >
                    Enviar para outro e-mail
                  </Button>
                </div>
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

                <FormField
                  label="E-mail cadastrado"
                  htmlFor="forgot-email"
                  error={fieldError}
                  required
                >
                  <Input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="voce@exemplo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    hasError={Boolean(fieldError)}
                    autoFocus
                  />
                </FormField>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={isSubmitting}
                >
                  Enviar link de recuperação
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        {!submittedMessage && (
          <p className="text-center text-xs text-[var(--text-muted)]">
            Lembrou sua senha?{' '}
            <Link
              to="/login"
              className="font-medium text-[var(--primary)] hover:underline"
            >
              Voltar para o login
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
