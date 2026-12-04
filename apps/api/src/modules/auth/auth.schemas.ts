import { z } from 'zod';
import { isoDateSchema, signedCentsSchema } from '../../lib/zod.js';

export const registerBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Nome deve ter no mínimo 2 caracteres.')
      .max(120, 'Nome deve ter no máximo 120 caracteres.'),
    email: z
      .string()
      .trim()
      .email('E-mail inválido.')
      .max(255, 'E-mail deve ter no máximo 255 caracteres.')
      .transform((v) => v.toLowerCase()),
    password: z
      .string()
      .min(8, 'Senha deve ter no mínimo 8 caracteres.')
      .max(128, 'Senha deve ter no máximo 128 caracteres.'),
  })
  .strict();

export const loginBodySchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('E-mail inválido.')
      .max(255)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(1, 'Senha é obrigatória.').max(128),
  })
  .strict();

export const updateMeBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Nome deve ter no mínimo 2 caracteres.')
      .max(120, 'Nome deve ter no máximo 120 caracteres.')
      .optional(),
    email: z
      .string()
      .trim()
      .email('E-mail inválido.')
      .max(255, 'E-mail deve ter no máximo 255 caracteres.')
      .transform((v) => v.toLowerCase())
      .optional(),
    currentPassword: z
      .string()
      .min(1, 'Senha atual inválida.')
      .max(128)
      .optional(),
  })
  .strict()
  .refine((data) => data.name !== undefined || data.email !== undefined, {
    message: 'Informe ao menos "name" ou "email" para atualizar.',
  });

export const changePasswordBodySchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Senha atual é obrigatória.')
      .max(128),
    newPassword: z
      .string()
      .min(8, 'Nova senha deve ter no mínimo 8 caracteres.')
      .max(128, 'Nova senha deve ter no máximo 128 caracteres.'),
  })
  .strict();

export const updateInitialBalanceBodySchema = z
  .object({
    initialBalanceCents: signedCentsSchema.nullable(),
    initialBalanceOn: isoDateSchema.nullable(),
  })
  .strict()
  .refine(
    (data) =>
      (data.initialBalanceCents === null && data.initialBalanceOn === null) ||
      (data.initialBalanceCents !== null && data.initialBalanceOn !== null),
    {
      message:
        'Informe ambos initialBalanceCents e initialBalanceOn, ou ambos como null para remover o saldo inicial.',
    },
  );

export const forgotPasswordBodySchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('E-mail inválido.')
      .max(255, 'E-mail deve ter no máximo 255 caracteres.')
      .transform((v) => v.toLowerCase()),
  })
  .strict();

export const resetPasswordBodySchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(32, 'Link de recuperação inválido ou expirado. Solicite um novo link.')
      .max(256, 'Link de recuperação inválido ou expirado. Solicite um novo link.'),
    newPassword: z
      .string()
      .min(8, 'Nova senha deve ter no mínimo 8 caracteres.')
      .max(128, 'Nova senha deve ter no máximo 128 caracteres.'),
  })
  .strict();

export type RegisterBody = z.infer<typeof registerBodySchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;
export type UpdateInitialBalanceBody = z.infer<
  typeof updateInitialBalanceBodySchema
>;
export type ForgotPasswordBody = z.infer<typeof forgotPasswordBodySchema>;
export type ResetPasswordBody = z.infer<typeof resetPasswordBodySchema>;
