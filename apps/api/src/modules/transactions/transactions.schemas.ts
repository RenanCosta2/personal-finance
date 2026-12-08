import {
  PaymentMethod,
  TransactionStatus,
  TransactionType,
} from '@prisma/client';
import { z } from 'zod';
import { paginationQuerySchema } from '../../lib/pagination.js';
import {
  csvOrArraySchema,
  isoDateSchema,
  positiveCentsSchema,
  uuidSchema,
  yearMonthSchema,
} from '../../lib/zod.js';

export const dateModeSchema = z
  .enum(['settlement', 'occurred'])
  .default('settlement');

export const transactionIdParamsSchema = z.object({
  id: uuidSchema,
});

export const installmentGroupIdParamsSchema = z.object({
  id: uuidSchema,
});

export const listTransactionsQuerySchema = paginationQuerySchema.extend({
  months: csvOrArraySchema(yearMonthSchema, 24),
  month: yearMonthSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  dateMode: dateModeSchema,
  type: z.nativeEnum(TransactionType).optional(),
  types: csvOrArraySchema(z.nativeEnum(TransactionType)),
  status: z.nativeEnum(TransactionStatus).optional(),
  statuses: csvOrArraySchema(z.nativeEnum(TransactionStatus)),
  categoryId: uuidSchema.optional(),
  categoryIds: csvOrArraySchema(uuidSchema),
  accountId: uuidSchema.optional(),
  accountIds: csvOrArraySchema(uuidSchema),
  creditCardId: uuidSchema.optional(),
  creditCardIds: csvOrArraySchema(uuidSchema),
  statementId: uuidSchema.optional(),
  paymentMethod: z.nativeEnum(PaymentMethod).optional(),
  paymentMethods: csvOrArraySchema(z.nativeEnum(PaymentMethod)),
  search: z.string().trim().min(1).max(120).optional(),
});

export const createTransactionBodySchema = z
  .object({
    type: z.nativeEnum(TransactionType),
    status: z.nativeEnum(TransactionStatus).default('CONFIRMED'),
    amountCents: positiveCentsSchema.nullable().optional(),
    description: z
      .string()
      .trim()
      .min(1, 'Descrição é obrigatória.')
      .max(255, 'Descrição deve ter no máximo 255 caracteres.'),
    notes: z.string().trim().max(2000).nullable().optional(),
    occurredOn: isoDateSchema,
    settlementOn: isoDateSchema.nullable().optional(),
    paymentMethod: z.nativeEnum(PaymentMethod),
    categoryId: uuidSchema,
    accountId: uuidSchema.nullable().optional(),
    creditCardId: uuidSchema.nullable().optional(),
  })
  .strict();

export const createInstallmentsBodySchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(1, 'Descrição é obrigatória.')
      .max(255, 'Descrição deve ter no máximo 255 caracteres.'),
    totalAmountCents: positiveCentsSchema,
    totalInstallments: z
      .number()
      .int('Número de parcelas deve ser um inteiro.')
      .min(2, 'Parcelamento exige no mínimo 2 parcelas.')
      .max(120, 'Parcelamento permite no máximo 120 parcelas.'),
    purchaseOn: isoDateSchema,
    categoryId: uuidSchema,
    creditCardId: uuidSchema,
    notes: z.string().trim().max(2000).nullable().optional(),
    status: z.enum(['CONFIRMED', 'PENDING']).default('CONFIRMED'),
  })
  .strict();

export const updateTransactionBodySchema = z
  .object({
    type: z.nativeEnum(TransactionType).optional(),
    status: z.nativeEnum(TransactionStatus).optional(),
    amountCents: positiveCentsSchema.nullable().optional(),
    description: z
      .string()
      .trim()
      .min(1, 'Descrição é obrigatória.')
      .max(255, 'Descrição deve ter no máximo 255 caracteres.')
      .optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    occurredOn: isoDateSchema.optional(),
    settlementOn: isoDateSchema.optional(),
    paymentMethod: z.nativeEnum(PaymentMethod).optional(),
    categoryId: uuidSchema.optional(),
    accountId: uuidSchema.nullable().optional(),
    creditCardId: uuidSchema.nullable().optional(),
  })
  .strict();

export const confirmTransactionBodySchema = z
  .object({
    amountCents: positiveCentsSchema.optional(),
    settlementOn: isoDateSchema.optional(),
  })
  .strict()
  .optional()
  .default({});

export const updateInstallmentGroupBodySchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(1, 'Descrição é obrigatória.')
      .max(255, 'Descrição deve ter no máximo 255 caracteres.')
      .optional(),
    categoryId: uuidSchema.optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    purchaseOn: isoDateSchema.optional(),
    creditCardId: uuidSchema.optional(),
    totalAmountCents: positiveCentsSchema.optional(),
    status: z.enum(['CONFIRMED', 'PENDING']).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.description !== undefined ||
      data.categoryId !== undefined ||
      data.notes !== undefined ||
      data.purchaseOn !== undefined ||
      data.creditCardId !== undefined ||
      data.totalAmountCents !== undefined ||
      data.status !== undefined,
    {
      message: 'Informe pelo menos um campo para atualizar o parcelamento.',
    },
  );

export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
export type CreateTransactionBody = z.infer<typeof createTransactionBodySchema>;
export type CreateInstallmentsBody = z.infer<
  typeof createInstallmentsBodySchema
>;
export type UpdateTransactionBody = z.infer<typeof updateTransactionBodySchema>;
export type ConfirmTransactionBody = z.infer<
  typeof confirmTransactionBodySchema
>;
export type UpdateInstallmentGroupBody = z.infer<
  typeof updateInstallmentGroupBodySchema
>;
