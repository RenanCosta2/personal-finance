import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const envFilePath = resolve(process.cwd(), '.env');

if (existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath);
}

const booleanFromStringSchema = z
  .enum(['true', 'false'])
  .default('true')
  .transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3333),

  DATABASE_URL: z.string().url('DATABASE_URL deve ser uma URL PostgreSQL valida'),
  DIRECT_URL: z.string().url('DIRECT_URL deve ser uma URL PostgreSQL valida'),

  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET deve possuir no minimo 32 caracteres'),
  JWT_ACCESS_TTL: z.string().min(1).default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  COOKIE_SECRET: z
    .string()
    .min(32, 'COOKIE_SECRET deve possuir no minimo 32 caracteres'),

  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  ALLOW_PUBLIC_REGISTRATION: booleanFromStringSchema,
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  const formattedErrors = parsedEnv.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');

  throw new Error(
    `Falha na validacao das variaveis de ambiente da API:\n${formattedErrors}`,
  );
}

export const env = parsedEnv.data;

export type Env = typeof env;
