import { CategoryType, type Category } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { createAuditLog, type AuditContext } from '../../lib/audit.js';
import { conflict, forbidden, notFound } from '../../lib/errors.js';
import type {
  CreateCategoryBody,
  UpdateCategoryBody,
} from './categories.schemas.js';

export interface CategoryDto {
  id: string;
  name: string;
  type: CategoryType;
  icon: string | null;
  color: string | null;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toCategoryDto(category: Category): CategoryDto {
  return {
    id: category.id,
    name: category.name,
    type: category.type,
    icon: category.icon,
    color: category.color,
    isSystem: category.isSystem,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

export async function listCategories(
  userId: string,
  type?: 'EXPENSE' | 'INCOME',
): Promise<CategoryDto[]> {
  const categories = await prisma.category.findMany({
    where: {
      deletedAt: null,
      OR: [
        { isSystem: true, userId: null },
        { isSystem: false, userId },
      ],
      ...(type ? { type: { in: [type, CategoryType.BOTH] } } : {}),
    },
    orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
  });

  return categories.map(toCategoryDto);
}

export async function createCategory(
  userId: string,
  input: CreateCategoryBody,
  context: AuditContext,
): Promise<CategoryDto> {
  const existingDuplicate = await prisma.category.findFirst({
    where: {
      userId,
      isSystem: false,
      deletedAt: null,
      name: {
        equals: input.name,
        mode: 'insensitive',
      },
    },
    select: { id: true },
  });

  if (existingDuplicate) {
    throw conflict('Já existe uma categoria customizada com este nome.');
  }

  const category = await prisma.$transaction(async (tx) => {
    const created = await tx.category.create({
      data: {
        userId,
        isSystem: false,
        name: input.name,
        type: input.type,
        icon: input.icon ?? null,
        color: input.color ?? null,
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'CATEGORY',
      entityId: created.id,
      action: 'CREATE',
      newValues: toCategoryDto(created),
      context,
    });

    return created;
  });

  return toCategoryDto(category);
}

export async function updateCategory(
  userId: string,
  categoryId: string,
  input: UpdateCategoryBody,
  context: AuditContext,
): Promise<CategoryDto> {
  const existing = await prisma.category.findFirst({
    where: {
      id: categoryId,
      deletedAt: null,
    },
  });

  if (!existing) {
    throw notFound('Categoria não encontrada.');
  }

  if (existing.isSystem) {
    throw forbidden('Categorias padrão do sistema não podem ser editadas.');
  }

  if (existing.userId !== userId) {
    throw notFound('Categoria não encontrada.');
  }

  if (input.name !== undefined) {
    const duplicate = await prisma.category.findFirst({
      where: {
        userId,
        isSystem: false,
        deletedAt: null,
        id: { not: existing.id },
        name: {
          equals: input.name,
          mode: 'insensitive',
        },
      },
      select: { id: true },
    });

    if (duplicate) {
      throw conflict('Já existe uma categoria customizada com este nome.');
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.category.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
      },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'CATEGORY',
      entityId: record.id,
      action: 'UPDATE',
      oldValues: toCategoryDto(existing),
      newValues: toCategoryDto(record),
      context,
    });

    return record;
  });

  return toCategoryDto(updated);
}

export async function deleteCategory(
  userId: string,
  categoryId: string,
  context: AuditContext,
): Promise<void> {
  const existing = await prisma.category.findFirst({
    where: {
      id: categoryId,
      deletedAt: null,
    },
  });

  if (!existing) {
    throw notFound('Categoria não encontrada.');
  }

  if (existing.isSystem) {
    throw forbidden('Categorias padrão do sistema não podem ser removidas.');
  }

  if (existing.userId !== userId) {
    throw notFound('Categoria não encontrada.');
  }

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.category.update({
      where: { id: existing.id },
      data: { deletedAt: now },
    });

    await createAuditLog(tx, {
      userId,
      entityType: 'CATEGORY',
      entityId: existing.id,
      action: 'DELETE',
      oldValues: toCategoryDto(existing),
      newValues: { deletedAt: now.toISOString() },
      context,
    });
  });
}
