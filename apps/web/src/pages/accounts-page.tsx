import { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Landmark,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ConfirmDialog, EmptyState } from '@/components/ui/empty-state';
import { FormField, Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  useAccounts,
  useCreateAccount,
  useDeleteAccount,
  useUpdateAccount,
} from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import { ACCOUNT_TYPE_LABELS } from '@/lib/format';
import { COLOR_PALETTE } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type { AccountDto, AccountType } from '@/types/api';

const ACCOUNT_TYPES: AccountType[] = [
  'CHECKING',
  'SAVINGS',
  'DIGITAL_WALLET',
  'CASH',
  'INVESTMENT',
  'OTHER',
];

export function AccountsPage() {
  const [includeArchived, setIncludeArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AccountDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AccountDto | null>(null);

  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [type, setType] = useState<AccountType>('CHECKING');
  const [color, setColor] = useState<string>(COLOR_PALETTE[0]);
  const [formError, setFormError] = useState<string | null>(null);

  const accountsQuery = useAccounts(includeArchived);
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const deleteAccount = useDeleteAccount();

  const accounts = accountsQuery.data ?? [];

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setInstitution('');
    setType('CHECKING');
    setColor(COLOR_PALETTE[0]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (acc: AccountDto) => {
    setEditing(acc);
    setName(acc.name);
    setInstitution(acc.institution ?? '');
    setType(acc.type);
    setColor(acc.color ?? COLOR_PALETTE[0]);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Informe o nome da conta.');
      return;
    }

    const payload = {
      name: trimmedName,
      institution: institution.trim() || null,
      type,
      color: color || null,
    };

    try {
      if (editing) {
        await updateAccount.mutateAsync({ id: editing.id, payload });
        toast.success('Conta atualizada com sucesso.');
      } else {
        await createAccount.mutateAsync(payload);
        toast.success('Conta criada com sucesso.');
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    }
  };

  const handleToggleArchive = async (acc: AccountDto) => {
    try {
      await updateAccount.mutateAsync({
        id: acc.id,
        payload: { isArchived: !acc.isArchived },
      });
      toast.success(acc.isArchived ? 'Conta desarquivada.' : 'Conta arquivada.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteAccount.mutateAsync(deleteTarget.id);
      toast.success('Conta excluída.');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
            Contas Bancárias
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Cadastre contas correntes, carteiras digitais, poupança e investimentos para rastreio.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <Switch
              checked={includeArchived}
              onCheckedChange={setIncludeArchived}
              label="Mostrar arquivadas"
            />
            <span>Mostrar arquivadas</span>
          </label>
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Nova Conta
          </Button>
        </div>
      </div>

      {/* Grid */}
      {accountsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-32 w-full" />
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <EmptyState
          icon={<Landmark className="h-5 w-5" />}
          title="Nenhuma conta cadastrada"
          description="Adicione suas contas bancárias ou carteiras para organizar a origem das suas movimentações."
          action={
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Cadastrar Primeira Conta
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => (
            <Card
              key={acc.id}
              className={cn(
                'overflow-hidden transition-colors hover:border-[var(--border-strong)]',
                acc.isArchived && 'opacity-70',
              )}
            >
              <div
                className="h-1.5 w-full"
                style={{ backgroundColor: acc.color || '#6366F1' }}
              />
              <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: acc.color || '#6366F1' }}
                    >
                      <Landmark className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-semibold text-[var(--text)]">
                        {acc.name}
                      </h2>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {acc.institution || 'Instituição não informada'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline">{ACCOUNT_TYPE_LABELS[acc.type]}</Badge>
                    {acc.isArchived && <Badge variant="muted">Arquivada</Badge>}
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      title="Editar conta"
                      onClick={() => openEditModal(acc)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      title={acc.isArchived ? 'Desarquivar' : 'Arquivar'}
                      onClick={() => void handleToggleArchive(acc)}
                    >
                      {acc.isArchived ? (
                        <ArchiveRestore className="h-3.5 w-3.5" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                      title="Excluir conta"
                      onClick={() => setDeleteTarget(acc)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Conta' : 'Nova Conta Bancária'}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="account-form"
              isLoading={createAccount.isPending || updateAccount.isPending}
            >
              {editing ? 'Salvar Alterações' : 'Criar Conta'}
            </Button>
          </>
        }
      >
        <form id="account-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3 py-2 text-xs text-[var(--expense)]">
              {formError}
            </div>
          )}

          <FormField label="Nome da Conta" htmlFor="acc-name" required>
            <Input
              id="acc-name"
              placeholder="Ex.: Conta Principal, Reserva de Emergência..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Instituição (opcional)" htmlFor="acc-inst">
              <Input
                id="acc-inst"
                placeholder="Ex.: Nubank, Itaú, Inter..."
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                maxLength={80}
              />
            </FormField>

            <FormField label="Tipo de Conta" htmlFor="acc-type" required>
              <Select
                id="acc-type"
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ACCOUNT_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <FormField label="Cor de Identificação" htmlFor="acc-color">
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Selecionar cor ${hex}`}
                  className={cn(
                    'h-7 w-7 rounded-full border-2 transition-transform cursor-pointer',
                    color.toUpperCase() === hex.toUpperCase()
                      ? 'scale-110 border-[var(--text)]'
                      : 'border-transparent hover:scale-105',
                  )}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <label className="ml-1 flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text-muted)] cursor-pointer">
                <input
                  id="acc-color"
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value.toUpperCase())}
                  className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                />
                <span className="tabular-nums font-mono text-[11px]">{color}</span>
              </label>
            </div>
          </FormField>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="Excluir Conta"
        description={`Tem certeza que deseja excluir a conta "${deleteTarget?.name ?? ''}"? Caso queira preservar o histórico, prefira arquivá-la.`}
        confirmLabel="Excluir"
        isLoading={deleteAccount.isPending}
      />
    </div>
  );
}
