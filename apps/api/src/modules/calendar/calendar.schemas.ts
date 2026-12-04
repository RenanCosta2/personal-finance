import { z } from 'zod';
import { yearMonthSchema } from '../../lib/zod.js';

export const calendarQuerySchema = z.object({
  month: yearMonthSchema.optional(),
});

export type CalendarQuery = z.infer<typeof calendarQuerySchema>;
