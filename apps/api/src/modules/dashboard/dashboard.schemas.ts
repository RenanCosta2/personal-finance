import { PaymentMethod, TransactionType } from '@prisma/client';
import { z } from 'zod';
import {
  csvOrArraySchema,
  uuidSchema,
  yearMonthSchema,
} from '../../lib/zod.js';

export const dashboardDateModeSchema = z
  .enum(['settlement', 'occurred'])
  .default('settlement');

export const dashboardStatusSchema = z.enum(['PENDING', 'CONFIRMED']);

const dashboardFilterFields = {
  types: csvOrArraySchema(z.nativeEnum(TransactionType)),
  statuses: csvOrArraySchema(dashboardStatusSchema),
  categoryIds: csvOrArraySchema(uuidSchema),
  accountIds: csvOrArraySchema(uuidSchema),
  creditCardIds: csvOrArraySchema(uuidSchema),
  paymentMethods: csvOrArraySchema(z.nativeEnum(PaymentMethod)),
};

export const dashboardSummaryQuerySchema = z.object({
  month: yearMonthSchema.optional(),
  dateMode: dashboardDateModeSchema,
  ...dashboardFilterFields,
});

export const dashboardCashflowQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(24).default(6),
  endMonth: yearMonthSchema.optional(),
  dateMode: dashboardDateModeSchema,
  ...dashboardFilterFields,
});

export type DashboardDateMode = z.infer<typeof dashboardDateModeSchema>;
export type DashboardStatus = z.infer<typeof dashboardStatusSchema>;
export type DashboardSummaryQuery = z.infer<typeof dashboardSummaryQuerySchema>;
export type DashboardCashflowQuery = z.infer<
  typeof dashboardCashflowQuerySchema
>;
