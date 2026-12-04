import { z } from 'zod';
import { yearMonthSchema } from '../../lib/zod.js';

export const dashboardDateModeSchema = z
  .enum(['settlement', 'occurred'])
  .default('settlement');

export const dashboardSummaryQuerySchema = z.object({
  month: yearMonthSchema.optional(),
  dateMode: dashboardDateModeSchema,
});

export const dashboardCashflowQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(24).default(6),
  endMonth: yearMonthSchema.optional(),
  dateMode: dashboardDateModeSchema,
});

export type DashboardDateMode = z.infer<typeof dashboardDateModeSchema>;
export type DashboardSummaryQuery = z.infer<typeof dashboardSummaryQuerySchema>;
export type DashboardCashflowQuery = z.infer<
  typeof dashboardCashflowQuerySchema
>;
