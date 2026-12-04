import { CategoryType, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface SystemCategorySeed {
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}

/**
 * Categorias padrão do sistema (is_system = true, user_id = null).
 *
 * Nota de modelagem:
 * Como o índice único parcial `uq_categories_system_name_active` garante unicidade
 * case-insensitive por `LOWER(name)` entre categorias de sistema, a categoria
 * "Outros" utiliza `CategoryType.BOTH` para atender tanto Despesas quanto Receitas
 * sem duplicidade ambígua nos seletores da interface.
 */
const SYSTEM_CATEGORIES: readonly SystemCategorySeed[] = [
  // Despesas (EXPENSE)
  { name: 'Alimentação', type: CategoryType.EXPENSE, icon: 'utensils', color: '#F97316' },
  { name: 'Moradia', type: CategoryType.EXPENSE, icon: 'home', color: '#6366F1' },
  { name: 'Transporte', type: CategoryType.EXPENSE, icon: 'car', color: '#3B82F6' },
  { name: 'Saúde', type: CategoryType.EXPENSE, icon: 'heart-pulse', color: '#EF4444' },
  { name: 'Educação', type: CategoryType.EXPENSE, icon: 'graduation-cap', color: '#8B5CF6' },
  { name: 'Lazer', type: CategoryType.EXPENSE, icon: 'gamepad-2', color: '#EC4899' },
  { name: 'Assinaturas', type: CategoryType.EXPENSE, icon: 'repeat', color: '#06B6D4' },
  { name: 'Compras', type: CategoryType.EXPENSE, icon: 'shopping-bag', color: '#F59E0B' },
  { name: 'Contas Fixas', type: CategoryType.EXPENSE, icon: 'receipt', color: '#64748B' },

  // Receitas (INCOME)
  { name: 'Salário', type: CategoryType.INCOME, icon: 'briefcase', color: '#10B981' },
  { name: 'Freelance', type: CategoryType.INCOME, icon: 'laptop', color: '#14B8A6' },
  { name: 'Investimentos', type: CategoryType.INCOME, icon: 'trending-up', color: '#22C55E' },
  { name: 'Reembolso', type: CategoryType.INCOME, icon: 'rotate-ccw', color: '#84CC16' },

  // Compartilhada (BOTH — Despesas e Receitas)
  { name: 'Outros', type: CategoryType.BOTH, icon: 'tag', color: '#94A3B8' },
];

async function seedSystemCategories(): Promise<void> {
  let createdCount = 0;
  let updatedCount = 0;

  await prisma.$transaction(async (tx) => {
    for (const category of SYSTEM_CATEGORIES) {
      const existing = await tx.category.findFirst({
        where: {
          isSystem: true,
          userId: null,
          deletedAt: null,
          name: {
            equals: category.name,
            mode: 'insensitive',
          },
        },
        select: { id: true },
      });

      if (existing) {
        await tx.category.update({
          where: { id: existing.id },
          data: {
            name: category.name,
            type: category.type,
            icon: category.icon,
            color: category.color,
          },
        });
        updatedCount += 1;
      } else {
        await tx.category.create({
          data: {
            userId: null,
            isSystem: true,
            name: category.name,
            type: category.type,
            icon: category.icon,
            color: category.color,
          },
        });
        createdCount += 1;
      }
    }
  });

  console.info(
    `[seed] Categorias do sistema sincronizadas: ${createdCount} criadas, ${updatedCount} atualizadas (total: ${SYSTEM_CATEGORIES.length}).`,
  );
}

async function main(): Promise<void> {
  await seedSystemCategories();
}

main()
  .catch((error: unknown) => {
    console.error('[seed] Erro ao executar seed do banco de dados:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
