import { z } from 'zod';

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

export type RegisterBody = z.infer<typeof registerBodySchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
