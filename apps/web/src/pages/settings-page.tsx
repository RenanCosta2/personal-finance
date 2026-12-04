import { useEffect, useState } from 'react';
import {
  KeyRound,
  Landmark,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import { ConfirmDialog } from '@/components/ui/empty-state';
import { FormField, Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/auth-context';
import { getFriendlyErrorMessage } from '@/lib/api';
import {
  formatCurrency,
  formatIsoDate,
  formatTimestampLocal,
  getTodayIsoDate,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { UpdateProfileRequest } from '@/types/api';

const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'O nome deve ter no mínimo 2 caracteres.')
    .max(120, 'O nome deve ter no máximo 120 caracteres.'),
  email: z
    .string()
    .trim()
    .email('Informe um e-mail válido.')
    .max(255, 'E-mail deve ter no máximo 255 caracteres.')
    .transform((v) => v.toLowerCase()),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Informe sua senha atual.').max(128),
    newPassword: z
      .string()
      .min(8, 'A nova senha deve ter no mínimo 8 caracteres.')
      .max(128, 'A nova senha deve ter no máximo 128 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirme a nova senha.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'A confirmação de senha não confere com a nova senha.',
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ['newPassword'],
    message: 'A nova senha deve ser diferente da senha atual.',
  });

export function SettingsPage() {
  const { user, updateProfile, changePassword, updateInitialBalance } = useAuth();

  // --- Card 0: Patrimônio & Saldo Inicial ---
  const [balanceSign, setBalanceSign] = useState<'positive' | 'negative'>(() =>
    (user?.initialBalanceCents ?? 0) < 0 ? 'negative' : 'positive',
  );
  const [balanceAbsCents, setBalanceAbsCents] = useState<number | null>(() =>
    user?.initialBalanceCents !== null && user?.initialBalanceCents !== undefined
      ? Math.abs(user.initialBalanceCents)
      : null,
  );
  const [balanceOn, setBalanceOn] = useState<string>(
    () => user?.initialBalanceOn ?? getTodayIsoDate(),
  );
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [isSavingBalance, setIsSavingBalance] = useState(false);
  const [confirmRemoveBalanceOpen, setConfirmRemoveBalanceOpen] = useState(false);

  // --- Card 1: Dados da Conta ---
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [emailConfirmPassword, setEmailConfirmPassword] = useState('');
  const [profileErrors, setProfileErrors] = useState<{
    name?: string;
    email?: string;
    currentPassword?: string;
  }>({});
  const [profileApiError, setProfileApiError] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // --- Card 2: Alterar Senha ---
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordErrors, setPasswordErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [passwordApiError, setPasswordApiError] = useState<string | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setEmail(user.email);
      if (user.initialBalanceCents !== null && user.initialBalanceOn !== null) {
        setBalanceSign(user.initialBalanceCents < 0 ? 'negative' : 'positive');
        setBalanceAbsCents(Math.abs(user.initialBalanceCents));
        setBalanceOn(user.initialBalanceOn);
      } else {
        setBalanceSign('positive');
        setBalanceAbsCents(null);
        setBalanceOn(getTodayIsoDate());
      }
    }
  }, [user]);

  const hasInitialBalanceConfigured =
    user?.initialBalanceCents !== null &&
    user?.initialBalanceCents !== undefined &&
    Boolean(user?.initialBalanceOn);

  const computedSignedCents =
    balanceAbsCents === null
      ? null
      : balanceSign === 'negative' && balanceAbsCents > 0
        ? -balanceAbsCents
        : balanceAbsCents;

  const handleSaveInitialBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    setBalanceError(null);

    if (computedSignedCents === null || !Number.isSafeInteger(computedSignedCents)) {
      setBalanceError('Informe um valor válido em reais (pode ser 0, positivo ou negativo).');
      return;
    }
    if (!balanceOn || !/^\d{4}-\d{2}-\d{2}$/.test(balanceOn)) {
      setBalanceError('Informe uma data de referência válida.');
      return;
    }

    setIsSavingBalance(true);
    try {
      await updateInitialBalance({
        initialBalanceCents: computedSignedCents,
        initialBalanceOn: balanceOn,
      });
      toast.success('Saldo inicial salvo! Seu patrimônio acumulado já está atualizado.');
    } catch (error) {
      setBalanceError(
        getFriendlyErrorMessage(error, 'Não foi possível salvar o saldo inicial.'),
      );
    } finally {
      setIsSavingBalance(false);
    }
  };

  const handleRemoveInitialBalance = async () => {
    setIsSavingBalance(true);
    setBalanceError(null);
    try {
      await updateInitialBalance({
        initialBalanceCents: null,
        initialBalanceOn: null,
      });
      setConfirmRemoveBalanceOpen(false);
      toast.success('Saldo inicial removido.');
    } catch (error) {
      toast.error(
        getFriendlyErrorMessage(error, 'Não foi possível remover o saldo inicial.'),
      );
    } finally {
      setIsSavingBalance(false);
    }
  };

  const normalizedCurrentEmail = (user?.email ?? '').trim().toLowerCase();
  const normalizedTypedEmail = email.trim().toLowerCase();
  const nameChanged = name.trim() !== (user?.name ?? '');
  const emailChanged = normalizedTypedEmail !== normalizedCurrentEmail;
  const hasProfileChanges = nameChanged || emailChanged;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileApiError(null);
    setProfileErrors({});

    if (!hasProfileChanges) return;

    const parsed = profileSchema.safeParse({ name, email });
    if (!parsed.success) {
      const nextErrors: { name?: string; email?: string; currentPassword?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'name' && !nextErrors.name) nextErrors.name = issue.message;
        if (key === 'email' && !nextErrors.email) nextErrors.email = issue.message;
      }
      setProfileErrors(nextErrors);
      return;
    }

    if (emailChanged && !emailConfirmPassword) {
      setProfileErrors({
        currentPassword: 'Informe sua senha atual para confirmar a alteração de e-mail.',
      });
      return;
    }

    const payload: UpdateProfileRequest = {};
    if (nameChanged) payload.name = parsed.data.name;
    if (emailChanged) {
      payload.email = parsed.data.email;
      payload.currentPassword = emailConfirmPassword;
    }

    setIsSavingProfile(true);
    try {
      await updateProfile(payload);
      setEmailConfirmPassword('');
      toast.success('Dados da conta atualizados com sucesso.');
    } catch (error) {
      setProfileApiError(
        getFriendlyErrorMessage(error, 'Não foi possível atualizar os dados da conta.'),
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordApiError(null);
    setPasswordErrors({});

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      const nextErrors: {
        currentPassword?: string;
        newPassword?: string;
        confirmPassword?: string;
      } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'currentPassword' && !nextErrors.currentPassword) {
          nextErrors.currentPassword = issue.message;
        }
        if (key === 'newPassword' && !nextErrors.newPassword) {
          nextErrors.newPassword = issue.message;
        }
        if (key === 'confirmPassword' && !nextErrors.confirmPassword) {
          nextErrors.confirmPassword = issue.message;
        }
      }
      setPasswordErrors(nextErrors);
      return;
    }

    setIsChangingPassword(true);
    try {
      await changePassword({
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success(
        'Senha alterada com sucesso. Sessões em outros dispositivos foram encerradas.',
      );
    } catch (error) {
      setPasswordApiError(
        getFriendlyErrorMessage(error, 'Não foi possível alterar a senha.'),
      );
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
          Configurações
        </h1>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Gerencie seu patrimônio inicial, dados cadastrais e segurança de acesso da conta.
        </p>
      </div>

      {/* Card Patrimônio & Saldo Inicial */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--income-soft)] text-[var(--income)]">
                <Landmark className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Patrimônio & Saldo Inicial</CardTitle>
                <CardDescription>
                  Base para o cálculo automático do seu patrimônio acumulado no Dashboard.
                </CardDescription>
              </div>
            </div>

            {hasInitialBalanceConfigured &&
              user?.initialBalanceCents !== null &&
              user?.initialBalanceOn && (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)]/60 px-3 py-1.5 text-xs tabular-nums">
                  <span className="text-[var(--text-muted)]">Base atual: </span>
                  <strong
                    className={cn(
                      user.initialBalanceCents >= 0
                        ? 'text-[var(--income)]'
                        : 'text-[var(--expense)]',
                    )}
                  >
                    {formatCurrency(user.initialBalanceCents)}
                  </strong>
                  <span className="text-[var(--text-muted)]">
                    {' '}
                    em {formatIsoDate(user.initialBalanceOn)}
                  </span>
                </div>
              )}
          </div>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSaveInitialBalance} noValidate className="space-y-4">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Informe quanto dinheiro você tinha disponível na data de referência. O sistema
              calculará automaticamente seu patrimônio acumulado somando receitas e despesas
              confirmadas a partir dessa data.
            </p>

            {balanceError && (
              <div
                role="alert"
                className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]"
              >
                {balanceError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 items-end">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Natureza do saldo
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBalanceSign('positive')}
                    className={cn(
                      'flex h-9 items-center justify-center rounded-lg border text-xs font-medium transition-all duration-150 cursor-pointer',
                      balanceSign === 'positive'
                        ? 'border-[var(--income)] bg-[var(--income-soft)] text-[var(--income)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]',
                    )}
                  >
                    Positivo / 0
                  </button>
                  <button
                    type="button"
                    onClick={() => setBalanceSign('negative')}
                    className={cn(
                      'flex h-9 items-center justify-center rounded-lg border text-xs font-medium transition-all duration-150 cursor-pointer',
                      balanceSign === 'negative'
                        ? 'border-[var(--expense)] bg-[var(--expense-soft)] text-[var(--expense)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]',
                    )}
                  >
                    Negativo (-)
                  </button>
                </div>
              </div>

              <FormField
                label="Valor na data de referência"
                htmlFor="settings-initial-balance"
                required
              >
                <CurrencyInput
                  id="settings-initial-balance"
                  valueCents={balanceAbsCents}
                  onChangeCents={setBalanceAbsCents}
                  placeholder="0,00"
                />
              </FormField>

              <FormField
                label="Data de Referência"
                htmlFor="settings-initial-date"
                required
              >
                <Input
                  id="settings-initial-date"
                  type="date"
                  value={balanceOn}
                  onChange={(e) => setBalanceOn(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </FormField>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
              <div className="text-xs text-[var(--text-muted)] tabular-nums">
                {computedSignedCents !== null ? (
                  <>
                    Saldo a salvar:{' '}
                    <strong
                      className={cn(
                        computedSignedCents >= 0
                          ? 'text-[var(--income)]'
                          : 'text-[var(--expense)]',
                      )}
                    >
                      {formatCurrency(computedSignedCents)}
                    </strong>
                  </>
                ) : (
                  'Digite um valor (ex.: 1.500,00 ou 0,00)'
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasInitialBalanceConfigured && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSavingBalance}
                    onClick={() => setConfirmRemoveBalanceOpen(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--expense)]" />
                    Remover saldo inicial
                  </Button>
                )}
                <Button
                  type="submit"
                  disabled={computedSignedCents === null || isSavingBalance}
                  isLoading={isSavingBalance}
                >
                  Salvar saldo inicial
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
        {/* Card 1 — Dados da Conta */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                <User className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Dados da Conta</CardTitle>
                <CardDescription>
                  Atualize seu nome de exibição e e-mail de login.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
              {profileApiError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]"
                >
                  {profileApiError}
                </div>
              )}

              <FormField
                label="Nome"
                htmlFor="settings-name"
                error={profileErrors.name}
                required
              >
                <Input
                  id="settings-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  hasError={Boolean(profileErrors.name)}
                  maxLength={120}
                />
              </FormField>

              <FormField
                label="E-mail"
                htmlFor="settings-email"
                error={profileErrors.email}
                required
              >
                <Input
                  id="settings-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (e.target.value.trim().toLowerCase() === normalizedCurrentEmail) {
                      setEmailConfirmPassword('');
                      setProfileErrors((prev) => ({ ...prev, currentPassword: undefined }));
                    }
                  }}
                  hasError={Boolean(profileErrors.email)}
                  maxLength={255}
                />
              </FormField>

              {/* Revelado suavemente quando o e-mail diferir do atual */}
              {emailChanged && (
                <div className="page-enter space-y-3 rounded-xl border border-[var(--pending)]/35 bg-[var(--pending-soft)]/70 p-3.5">
                  <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pending)]" />
                    <p className="leading-relaxed">
                      Por segurança, informe sua senha atual para confirmar a alteração de
                      e-mail.
                    </p>
                  </div>

                  <FormField
                    label="Senha atual"
                    htmlFor="settings-email-password"
                    error={profileErrors.currentPassword}
                    required
                  >
                    <Input
                      id="settings-email-password"
                      type="password"
                      autoComplete="current-password"
                      placeholder="Digite sua senha atual"
                      value={emailConfirmPassword}
                      onChange={(e) => setEmailConfirmPassword(e.target.value)}
                      hasError={Boolean(profileErrors.currentPassword)}
                    />
                  </FormField>
                </div>
              )}

              {user?.createdAt && (
                <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  Conta criada em {formatTimestampLocal(user.createdAt)}
                </p>
              )}

              <div className="flex justify-end pt-1">
                <Button
                  type="submit"
                  disabled={!hasProfileChanges || isSavingProfile}
                  isLoading={isSavingProfile}
                >
                  Salvar Dados
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Card 2 — Alterar Senha */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface-elevated)] text-[var(--text-secondary)]">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Alterar Senha</CardTitle>
                <CardDescription>
                  Mantenha sua conta protegida com uma senha forte e exclusiva.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleChangePassword} noValidate className="space-y-4">
              {passwordApiError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3.5 py-2.5 text-xs text-[var(--expense)]"
                >
                  {passwordApiError}
                </div>
              )}

              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]/50 p-3 text-xs text-[var(--text-secondary)]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <p className="leading-relaxed">
                  Alterar a senha encerra automaticamente sessões ativas em outros
                  dispositivos, mantendo esta sessão conectada com segurança.
                </p>
              </div>

              <FormField
                label="Senha atual"
                htmlFor="settings-current-password"
                error={passwordErrors.currentPassword}
                required
              >
                <Input
                  id="settings-current-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Digite sua senha atual"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  hasError={Boolean(passwordErrors.currentPassword)}
                />
              </FormField>

              <FormField
                label="Nova senha"
                htmlFor="settings-new-password"
                error={passwordErrors.newPassword}
                hint="Mínimo de 8 caracteres."
                required
              >
                <Input
                  id="settings-new-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Crie uma nova senha forte"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  hasError={Boolean(passwordErrors.newPassword)}
                />
              </FormField>

              <FormField
                label="Confirmar nova senha"
                htmlFor="settings-confirm-password"
                error={passwordErrors.confirmPassword}
                required
              >
                <Input
                  id="settings-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Repita a nova senha"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  hasError={Boolean(passwordErrors.confirmPassword)}
                />
              </FormField>

              <div className="flex justify-end pt-1">
                <Button
                  type="submit"
                  isLoading={isChangingPassword}
                  disabled={
                    !currentPassword || !newPassword || !confirmPassword || isChangingPassword
                  }
                >
                  Alterar Senha
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmRemoveBalanceOpen}
        onClose={() => setConfirmRemoveBalanceOpen(false)}
        onConfirm={() => void handleRemoveInitialBalance()}
        title="Remover saldo inicial"
        description="Deseja remover seu saldo inicial? O card de patrimônio acumulado deixará de ser exibido no Dashboard até que você configure novamente."
        confirmLabel="Remover"
        isLoading={isSavingBalance}
      />
    </div>
  );
}
