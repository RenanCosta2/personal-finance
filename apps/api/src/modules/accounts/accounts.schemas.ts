import { AccountType } from '@prisma/client';
import { z } from 'zod';
import {
  booleanQuerySchema,
  hexColorSchema,
  uuidSchema,
} from '../../lib/zod.js';

export const accountTypeSchema = z.nativeEnum(AccountType);

export const listAccountsQuerySchema = z.object({
  includeArchived: booleanQuerySchema,
});

export const accountIdParamsSchema = z.object({
  id: uuidSchema,
});

export const createAccountBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome da conta é obrigatório.')
      .max(80, 'Nome da conta deve ter no máximo 80 caracteres.'),
    institution: z
      .string()
      .trim()
      .min(1)
      .max(80, 'Instituição deve ter no máximo 80 caracteres.')
      .nullable()
      .optional(),
    type: accountTypeSchema,
    color: hexColorSchema.nullable().optional(),
  })
  .strict();

export const updateAccountBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome da conta é obrigatório.')
      .max(80, 'Nome da conta deve ter no máximo 80 caracteres.')
      .optional(),
    institution: z
      .string()
      .trim()
      .min(1)
      .max(80, 'Instituição deve ter no máximo 80 caracteres.')
      .nullable()
      .optional(),
    type: accountTypeSchema.optional(),
    color: hexColorSchema.nullable().optional(),
    isArchived: z.boolean().optional(),
  })
  .strict();

export type CreateAccountBody = z.infer<typeof createAccountBodySchema>;
export type UpdateAccountBody = z.infer<typeof updateAccountBodySchema>;
