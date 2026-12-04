import { GoalStatus, GoalType } from '@prisma/client';
import { z } from 'zod';
import {
  booleanQuerySchema,
  isoDateSchema,
  nonNegativeCentsSchema,
  positiveCentsSchema,
  signedCentsSchema,
  uuidSchema,
  yearMonthSchema,
} from '../../lib/zod.js';

export const goalIdParamsSchema = z.object({
  id: uuidSchema,
});

export const listGoalsQuerySchema = z.object({
  type: z.nativeEnum(GoalType).optional(),
  status: z.nativeEnum(GoalStatus).optional(),
  includeArchived: booleanQuerySchema,
});

export const goalsOverviewQuerySchema = z.object({
  month: yearMonthSchema.optional(),
});

export const createGoalBodySchema = z
  .object({
    type: z.nativeEnum(GoalType),
    name: z
      .string()
      .trim()
      .min(1, 'Nome da meta é obrigatório.')
      .max(120, 'Nome da meta deve ter no máximo 120 caracteres.'),
    targetAmountCents: positiveCentsSchema,
    currentAmountCents: nonNegativeCentsSchema.default(0),
    referenceYear: z.number().int().min(2000).max(2100).nullable().optional(),
    referenceMonth: z.number().int().min(1).max(12).nullable().optional(),
    targetOn: isoDateSchema.nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    replaceExisting: z.boolean().default(false),
  })
  .strict();

export const updateGoalBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome da meta é obrigatório.')
      .max(120, 'Nome da meta deve ter no máximo 120 caracteres.')
      .optional(),
    targetAmountCents: positiveCentsSchema.optional(),
    currentAmountCents: nonNegativeCentsSchema.optional(),
    targetOn: isoDateSchema.nullable().optional(),
    status: z.nativeEnum(GoalStatus).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const contributeGoalBodySchema = z
  .object({
    deltaCents: signedCentsSchema.refine(
      (v) => v !== 0,
      'deltaCents deve ser diferente de zero.',
    ),
  })
  .strict();

export type ListGoalsQuery = z.infer<typeof listGoalsQuerySchema>;
export type GoalsOverviewQuery = z.infer<typeof goalsOverviewQuerySchema>;
export type CreateGoalBody = z.infer<typeof createGoalBodySchema>;
export type UpdateGoalBody = z.infer<typeof updateGoalBodySchema>;
export type ContributeGoalBody = z.infer<typeof contributeGoalBodySchema>;
