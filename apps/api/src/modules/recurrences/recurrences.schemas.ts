import {
  PaymentMethod,
  RecurrenceFrequency,
  RecurrenceIntervalUnit,
  TransactionType,
} from '@prisma/client';
import { z } from 'zod';
import {
  booleanQuerySchema,
  isoDateSchema,
  positiveCentsSchema,
  uuidSchema,
} from '../../lib/zod.js';

export const listRecurrencesQuerySchema = z.object({
  includeInactive: booleanQuerySchema,
});

export const recurrenceIdParamsSchema = z.object({
  id: uuidSchema,
});

export const deleteRecurrenceTransactionsModeSchema = z.enum([
  'PENDING_ONLY',
  'ALL',
  'NONE',
]);

export const deleteRecurrenceQuerySchema = z.object({
  deleteTransactions:
    deleteRecurrenceTransactionsModeSchema.default('PENDING_ONLY'),
});

export const createRecurrenceBodySchema = z
  .object({
    type: z.nativeEnum(TransactionType),
    description: z
      .string()
      .trim()
      .min(1, 'Descrição é obrigatória.')
      .max(255, 'Descrição deve ter no máximo 255 caracteres.'),
    defaultAmountCents: positiveCentsSchema.nullable().optional(),
    isAmountUndefined: z.boolean().default(false),
    categoryId: uuidSchema,
    accountId: uuidSchema.nullable().optional(),
    creditCardId: uuidSchema.nullable().optional(),
    paymentMethod: z.nativeEnum(PaymentMethod),
    frequency: z.nativeEnum(RecurrenceFrequency),
    intervalValue: z.number().int().min(1).max(365).default(1),
    intervalUnit: z.nativeEnum(RecurrenceIntervalUnit).nullable().optional(),
    startOn: isoDateSchema,
    endOn: isoDateSchema.nullable().optional(),
    dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateRecurrenceBodySchema = z
  .object({
    type: z.nativeEnum(TransactionType).optional(),
    description: z
      .string()
      .trim()
      .min(1, 'Descrição é obrigatória.')
      .max(255, 'Descrição deve ter no máximo 255 caracteres.')
      .optional(),
    defaultAmountCents: positiveCentsSchema.nullable().optional(),
    isAmountUndefined: z.boolean().optional(),
    categoryId: uuidSchema.optional(),
    accountId: uuidSchema.nullable().optional(),
    creditCardId: uuidSchema.nullable().optional(),
    paymentMethod: z.nativeEnum(PaymentMethod).optional(),
    frequency: z.nativeEnum(RecurrenceFrequency).optional(),
    intervalValue: z.number().int().min(1).max(365).optional(),
    intervalUnit: z.nativeEnum(RecurrenceIntervalUnit).nullable().optional(),
    startOn: isoDateSchema.optional(),
    endOn: isoDateSchema.nullable().optional(),
    dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
    isActive: z.boolean().optional(),
    syncPending: z.boolean().default(true),
  })
  .strict();

export const materializeRecurrencesBodySchema = z
  .object({
    until: isoDateSchema.optional(),
  })
  .strict()
  .optional()
  .default({});

export type DeleteRecurrenceTransactionsMode = z.infer<
  typeof deleteRecurrenceTransactionsModeSchema
>;
export type DeleteRecurrenceQuery = z.infer<typeof deleteRecurrenceQuerySchema>;
export type CreateRecurrenceBody = z.infer<typeof createRecurrenceBodySchema>;
export type UpdateRecurrenceBody = z.infer<typeof updateRecurrenceBodySchema>;
export type MaterializeRecurrencesBody = z.infer<
  typeof materializeRecurrencesBodySchema
>;
