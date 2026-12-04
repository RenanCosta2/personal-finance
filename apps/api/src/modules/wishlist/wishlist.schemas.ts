import { WishlistPriority, WishlistStatus } from '@prisma/client';
import { z } from 'zod';
import {
  positiveCentsSchema,
  uuidSchema,
  yearMonthSchema,
} from '../../lib/zod.js';

const wishlistTargetMonthSchema = z
  .string()
  .regex(/^2\d{3}-(0[1-9]|1[0-2])$/, 'targetMonth deve estar no formato YYYY-MM (2000-2999).');

const wishlistUrlSchema = z
  .string()
  .trim()
  .url('URL inválida.')
  .max(2048, 'URL deve ter no máximo 2048 caracteres.');

export const wishlistIdParamsSchema = z.object({
  id: uuidSchema,
});

export const listWishlistQuerySchema = z.object({
  month: yearMonthSchema.optional(),
  status: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.nativeEnum(WishlistStatus).optional(),
  ),
  priority: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.nativeEnum(WishlistPriority).optional(),
  ),
});

export const createWishlistBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome do item é obrigatório.')
      .max(160, 'Nome do item deve ter no máximo 160 caracteres.'),
    priceCents: positiveCentsSchema,
    plannedInstallments: z
      .number()
      .int('Parcelas planejadas deve ser um inteiro.')
      .min(1, 'Parcelas planejadas deve ser entre 1 e 120.')
      .max(120, 'Parcelas planejadas deve ser entre 1 e 120.')
      .default(1),
    priority: z.nativeEnum(WishlistPriority).default('MEDIUM'),
    targetMonth: wishlistTargetMonthSchema.nullable().optional(),
    url: wishlistUrlSchema.nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const updateWishlistBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome do item é obrigatório.')
      .max(160, 'Nome do item deve ter no máximo 160 caracteres.')
      .optional(),
    priceCents: positiveCentsSchema.optional(),
    plannedInstallments: z
      .number()
      .int('Parcelas planejadas deve ser um inteiro.')
      .min(1, 'Parcelas planejadas deve ser entre 1 e 120.')
      .max(120, 'Parcelas planejadas deve ser entre 1 e 120.')
      .optional(),
    priority: z.nativeEnum(WishlistPriority).optional(),
    status: z.nativeEnum(WishlistStatus).optional(),
    targetMonth: wishlistTargetMonthSchema.nullable().optional(),
    url: wishlistUrlSchema.nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const purchaseWishlistBodySchema = z
  .object({
    purchasedTransactionId: uuidSchema.nullable().optional(),
  })
  .strict()
  .optional()
  .default({});

export type ListWishlistQuery = z.infer<typeof listWishlistQuerySchema>;
export type CreateWishlistBody = z.infer<typeof createWishlistBodySchema>;
export type UpdateWishlistBody = z.infer<typeof updateWishlistBodySchema>;
export type PurchaseWishlistBody = z.infer<typeof purchaseWishlistBodySchema>;
