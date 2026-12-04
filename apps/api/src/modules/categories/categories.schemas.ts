import { CategoryType } from '@prisma/client';
import { z } from 'zod';
import { hexColorSchema, uuidSchema } from '../../lib/zod.js';

export const categoryTypeSchema = z.nativeEnum(CategoryType);

export const listCategoriesQuerySchema = z.object({
  type: z.enum(['EXPENSE', 'INCOME']).optional(),
});

export const categoryIdParamsSchema = z.object({
  id: uuidSchema,
});

export const createCategoryBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome da categoria é obrigatório.')
      .max(60, 'Nome da categoria deve ter no máximo 60 caracteres.'),
    type: categoryTypeSchema,
    icon: z
      .string()
      .trim()
      .min(1)
      .max(40, 'Ícone deve ter no máximo 40 caracteres.')
      .nullable()
      .optional(),
    color: hexColorSchema.nullable().optional(),
  })
  .strict();

export const updateCategoryBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome da categoria é obrigatório.')
      .max(60, 'Nome da categoria deve ter no máximo 60 caracteres.')
      .optional(),
    type: categoryTypeSchema.optional(),
    icon: z
      .string()
      .trim()
      .min(1)
      .max(40, 'Ícone deve ter no máximo 40 caracteres.')
      .nullable()
      .optional(),
    color: hexColorSchema.nullable().optional(),
  })
  .strict();

export type CreateCategoryBody = z.infer<typeof createCategoryBodySchema>;
export type UpdateCategoryBody = z.infer<typeof updateCategoryBodySchema>;
