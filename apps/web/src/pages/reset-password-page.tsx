import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  KeyRound,
  Moon,
  Sun,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormField, Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import {
  apiRequest,
  clearSessionMemory,
  getFriendlyErrorMessage,
} from '@/lib/api';
import type { MessageResponse, ResetPasswordRequest } from '@/types/api';

const resetPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'A nova senha deve ter no mínimo 8 caracteres.')
      .max(128, 'A nova senha deve ter no máximo 128 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirme a nova senha.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'A confirmação de senha não confere com a nova senha.',
  });

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { clearLocalSession } = useAuth();

  const rawToken = (searchParams.get('token') ?? '').trim();
  const isTokenMalformed = rawToken.length < 32;

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setFieldErrors({});

    const parsed = resetPasswordSchema.safeParse({ newPassword, confirmPassword });
    if (!parsed.success) {
      const nextErrors: { newPassword?: string; confirmPassword?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'newPassword' && !nextErrors.newPassword) {
          nextErrors.newPassword = issue.message;
        }
        if (key === 'confirmPassword' && !nextErrors.confirmPassword) {
          nextErrors.confirmPassword = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: ResetPasswordRequest = {
        token: rawToken,
        newPassword: parsed.data.newPassword,
      };
      const response = await apiRequest<MessageResponse>('/auth/reset-password', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        includeCredentials: true,
      });

      clearSessionMemory();
      clearLocalSession();
      toast.success(
        response.message ||
          'Senha redefinida com sucesso. Faça login com sua nova senha.',
      );
      navigate('/login', { replace: true });
    } catch (error) {
      setApiError(
        getFriendlyErrorMessage(
          error,
          'Link de recuperação inválido ou expirado. Solicite um novo link.',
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
            Redefinir senha
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {isTokenMalformed
              ? 'Não foi possível validar o link informado.'
              : 'Crie uma nova senha forte para acessar sua conta.'}
          </p>
        </div>

        <Card>
          <CardContent className="pt-6">
            {isTokenMalformed ? (
              <div className="space-y-4 text-center py-1">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--pending-soft)] text-[var(--pending)]">
                  <AlertTriangle className="h-5 w-5" />
                </div>

                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    Link inválido ou incompleto
                  </h2>
                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                    O link de redefinição de senha está ausente ou incompleto. Solicite
                    um novo link para continuar com segurança.
                  </p>
                </div>

                <div className="space-y-2 pt-2">
                  <Link to="/forgot-password" className="block">
                    <Button className="w-full">Solicitar novo link</Button>
                  </Link>
                  <Link to="/login" className="block">
                    <Button variant="ghost" className="w-full">
                      <ArrowLeft className="h-4 w-4" />
                      Voltar para o login
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {apiError && (
                  <div
                    role="alert"
                    className="space-y-2.5 rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] p-3.5 text-xs text-[var(--expense)]"
                  >
                    <p className="leading-relaxed">{apiError}</p>
                    <Link to="/forgot-password" className="block">
                      <Button variant="outline" size="sm" className="w-full">
                        Solicitar novo link
                      </Button>
                    </Link>
                  </div>
                )}

                <FormField
                  label="Nova senha"
                  htmlFor="reset-new-password"
                  error={fieldErrors.newPassword}
                  hint="Mínimo de 8 caracteres."
                  required
                >
                  <Input
                    id="reset-new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Crie uma nova senha forte"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    hasError={Boolean(fieldErrors.newPassword)}
                    autoFocus
                  />
                </FormField>

                <FormField
                  label="Confirmar nova senha"
                  htmlFor="reset-confirm-password"
                  error={fieldErrors.confirmPassword}
                  required
                >
                  <Input
                    id="reset-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Repita a nova senha"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    hasError={Boolean(fieldErrors.confirmPassword)}
                  />
                </FormField>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={isSubmitting}
                >
                  <KeyRound className="h-4 w-4" />
                  Redefinir senha
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        {!isTokenMalformed && (
          <p className="text-center text-xs text-[var(--text-muted)]">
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
