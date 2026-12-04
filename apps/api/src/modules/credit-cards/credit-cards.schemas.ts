import { z } from 'zod';
import {
  booleanQuerySchema,
  positiveCentsSchema,
  uuidSchema,
} from '../../lib/zod.js';

const lastFourDigitsSchema = z
  .string()
  .regex(/^\d{4}$/, 'lastFourDigits deve conter exatamente 4 dígitos numéricos.');

const billingDaySchema = z
  .number()
  .int('Dia deve ser um número inteiro.')
  .min(1, 'Dia deve ser entre 1 e 31.')
  .max(31, 'Dia deve ser entre 1 e 31.');

export const listCreditCardsQuerySchema = z.object({
  includeArchived: booleanQuerySchema,
});

export const creditCardIdParamsSchema = z.object({
  id: uuidSchema,
});

export const listCardStatementsQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const createCreditCardBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome do cartão é obrigatório.')
      .max(80, 'Nome do cartão deve ter no máximo 80 caracteres.'),
    accountId: uuidSchema.nullable().optional(),
    lastFourDigits: lastFourDigitsSchema.nullable().optional(),
    creditLimitCents: positiveCentsSchema.nullable().optional(),
    closingDay: billingDaySchema,
    dueDay: billingDaySchema,
  })
  .strict();

export const updateCreditCardBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome do cartão é obrigatório.')
      .max(80, 'Nome do cartão deve ter no máximo 80 caracteres.')
      .optional(),
    accountId: uuidSchema.nullable().optional(),
    lastFourDigits: lastFourDigitsSchema.nullable().optional(),
    creditLimitCents: positiveCentsSchema.nullable().optional(),
    closingDay: billingDaySchema.optional(),
    dueDay: billingDaySchema.optional(),
    isArchived: z.boolean().optional(),
  })
  .strict();

export type CreateCreditCardBody = z.infer<typeof createCreditCardBodySchema>;
export type UpdateCreditCardBody = z.infer<typeof updateCreditCardBodySchema>;
