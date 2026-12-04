import { useMemo, useState } from 'react';
import { Lock, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ConfirmDialog, EmptyState } from '@/components/ui/empty-state';
import { FormField, Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import {
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from '@/hooks/use-finance-queries';
import { getFriendlyErrorMessage } from '@/lib/api';
import { CATEGORY_TYPE_LABELS } from '@/lib/format';
import {
  CATEGORY_ICON_OPTIONS,
  COLOR_PALETTE,
  DynamicCategoryIcon,
} from '@/lib/icons';
import { cn } from '@/lib/utils';
import type { CategoryDto, CategoryType } from '@/types/api';

type FilterTab = 'ALL' | CategoryType;

export function CategoriesPage() {
  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CategoryDto | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<CategoryType>('EXPENSE');
  const [icon, setIcon] = useState('tag');
  const [color, setColor] = useState<string>(COLOR_PALETTE[0]);
  const [formError, setFormError] = useState<string | null>(null);

  const categoriesQuery = useCategories();
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const grouped = useMemo(() => {
    const expenses = categories.filter((c) => c.type === 'EXPENSE');
    const incomes = categories.filter((c) => c.type === 'INCOME');
    const both = categories.filter((c) => c.type === 'BOTH');
    return { expenses, incomes, both };
  }, [categories]);

  const sections = useMemo(() => {
    const all = [
      { key: 'EXPENSE' as const, title: 'Despesas', items: grouped.expenses },
      { key: 'INCOME' as const, title: 'Receitas', items: grouped.incomes },
      { key: 'BOTH' as const, title: 'Compartilhadas (Despesas e Receitas)', items: grouped.both },
    ];
    if (filterTab === 'ALL') return all;
    return all.filter((s) => s.key === filterTab);
  }, [filterTab, grouped]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setType(filterTab === 'ALL' ? 'EXPENSE' : filterTab);
    setIcon('tag');
    setColor(COLOR_PALETTE[4]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (cat: CategoryDto) => {
    if (cat.isSystem) return;
    setEditing(cat);
    setName(cat.name);
    setType(cat.type);
    setIcon(cat.icon || 'tag');
    setColor(cat.color || COLOR_PALETTE[0]);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Informe o nome da categoria.');
      return;
    }

    const payload = {
      name: trimmedName,
      type,
      icon: icon || null,
      color: color || null,
    };

    try {
      if (editing) {
        await updateCategory.mutateAsync({ id: editing.id, payload });
        toast.success('Categoria atualizada com sucesso.');
      } else {
        await createCategory.mutateAsync(payload);
        toast.success('Categoria criada com sucesso.');
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteCategory.mutateAsync(deleteTarget.id);
      toast.success('Categoria excluída.');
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
            Categorias
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Categorias padrão do sistema são protegidas; crie categorias personalizadas conforme sua rotina.
          </p>
        </div>

        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Nova Categoria
        </Button>
      </div>

      {/* Filter Tabs */}
      <Tabs<FilterTab>
        value={filterTab}
        onChange={setFilterTab}
        options={[
          { value: 'ALL', label: 'Todas', count: categories.length },
          { value: 'EXPENSE', label: 'Despesas', count: grouped.expenses.length },
          { value: 'INCOME', label: 'Receitas', count: grouped.incomes.length },
          { value: 'BOTH', label: 'Ambos', count: grouped.both.length },
        ]}
      />

      {/* Sections */}
      {categoriesQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-20 w-full" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {sections.map((section) => (
            <section key={section.key} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {section.title} ({section.items.length})
                </h2>
              </div>

              {section.items.length === 0 ? (
                <EmptyState
                  icon={<Tags className="h-5 w-5" />}
                  title="Nenhuma categoria neste grupo"
                  description="Crie uma categoria personalizada clicando em Nova Categoria."
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {section.items.map((cat) => (
                    <Card
                      key={cat.id}
                      className="transition-colors hover:border-[var(--border-strong)]"
                    >
                      <CardContent className="p-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                            style={{ backgroundColor: cat.color || '#6366F1' }}
                          >
                            <DynamicCategoryIcon
                              name={cat.icon}
                              className="h-5 w-5"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[var(--text)]">
                              {cat.name}
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span className="text-[11px] text-[var(--text-muted)]">
                                {CATEGORY_TYPE_LABELS[cat.type]}
                              </span>
                              {cat.isSystem && (
                                <Badge variant="muted" className="py-0 px-1.5 text-[10px]">
                                  <Lock className="h-2.5 w-2.5" />
                                  Padrão
                                </Badge>
                              )}
                            </div>
                          </div>
                        </div>

                        {!cat.isSystem && (
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              title="Editar categoria"
                              onClick={() => openEditModal(cat)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-[var(--expense)] hover:bg-[var(--expense-soft)] hover:text-[var(--expense)]"
                              title="Excluir categoria"
                              onClick={() => setDeleteTarget(cat)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Categoria' : 'Nova Categoria Personalizada'}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="category-form"
              isLoading={createCategory.isPending || updateCategory.isPending}
            >
              {editing ? 'Salvar Alterações' : 'Criar Categoria'}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[var(--expense)]/30 bg-[var(--expense-soft)] px-3 py-2 text-xs text-[var(--expense)]">
              {formError}
            </div>
          )}

          {/* Live Preview */}
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-3.5">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
              style={{ backgroundColor: color }}
            >
              <DynamicCategoryIcon name={icon} className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--text)]">
                {name.trim() || 'Prévia da Categoria'}
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                {CATEGORY_TYPE_LABELS[type]}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Nome" htmlFor="cat-name" required>
              <Input
                id="cat-name"
                placeholder="Ex.: Pets, Academia, Viagens..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                required
              />
            </FormField>

            <FormField label="Tipo" htmlFor="cat-type" required>
              <Select
                id="cat-type"
                value={type}
                onChange={(e) => setType(e.target.value as CategoryType)}
              >
                <option value="EXPENSE">Despesa</option>
                <option value="INCOME">Receita</option>
                <option value="BOTH">Ambos (Despesa e Receita)</option>
              </Select>
            </FormField>
          </div>

          {/* Color Palette */}
          <FormField label="Cor" htmlFor="cat-color">
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Cor ${hex}`}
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
                  id="cat-color"
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value.toUpperCase())}
                  className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                />
                <span className="font-mono text-[11px]">{color}</span>
              </label>
            </div>
          </FormField>

          {/* Icon Visual Picker */}
          <FormField label="Ícone">
            <div className="grid max-h-48 grid-cols-6 gap-1.5 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2 sm:grid-cols-9">
              {CATEGORY_ICON_OPTIONS.map((opt) => {
                const selected = icon === opt.name;
                return (
                  <button
                    key={opt.name}
                    type="button"
                    title={opt.label}
                    aria-label={opt.label}
                    onClick={() => setIcon(opt.name)}
                    className={cn(
                      'flex h-9 w-full items-center justify-center rounded-lg border transition-colors cursor-pointer',
                      selected
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                        : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]',
                    )}
                  >
                    <DynamicCategoryIcon name={opt.name} className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </FormField>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="Excluir Categoria"
        description={`Tem certeza que deseja excluir a categoria "${deleteTarget?.name ?? ''}"?`}
        confirmLabel="Excluir"
        isLoading={deleteCategory.isPending}
      />
    </div>
  );
}
