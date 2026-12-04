import { z } from 'zod';
import { isValidIsoDate, ISO_DATE_REGEX, YEAR_MONTH_REGEX } from './date.js';

export const uuidSchema = z.string().uuid('Identificador UUID inválido.');

export const isoDateSchema = z
  .string()
  .regex(ISO_DATE_REGEX, 'Data deve estar no formato YYYY-MM-DD.')
  .refine(isValidIsoDate, 'Data de calendário inválida.');

export const yearMonthSchema = z
  .string()
  .regex(YEAR_MONTH_REGEX, 'Mês deve estar no formato YYYY-MM.');

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Cor deve estar no formato hexadecimal #RRGGBB.');

export const positiveCentsSchema = z
  .number()
  .int('Valor em centavos deve ser inteiro.')
  .positive('Valor em centavos deve ser maior que zero.')
  .max(Number.MAX_SAFE_INTEGER, 'Valor em centavos excede o limite máximo.');

export const nonNegativeCentsSchema = z
  .number()
  .int('Valor em centavos deve ser inteiro.')
  .min(0, 'Valor em centavos não pode ser negativo.')
  .max(Number.MAX_SAFE_INTEGER, 'Valor em centavos excede o limite máximo.');

export const signedCentsSchema = z
  .number()
  .int('Valor em centavos deve ser inteiro.')
  .min(
    Number.MIN_SAFE_INTEGER,
    'Valor em centavos excede o limite mínimo seguro.',
  )
  .max(
    Number.MAX_SAFE_INTEGER,
    'Valor em centavos excede o limite máximo seguro.',
  );

export const booleanQuerySchema = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .optional()
  .default(false)
  .transform((v) => v === true || v === 'true');

export function csvOrArraySchema<S extends z.ZodTypeAny>(
  itemSchema: S,
  maxItems = 50,
) {
  return z.preprocess(
    (raw) => {
      if (raw === undefined || raw === null) {
        return undefined;
      }

      const items = (Array.isArray(raw) ? raw : [raw])
        .flatMap((entry) =>
          typeof entry === 'string' ? entry.split(',') : [entry],
        )
        .map((entry) => (typeof entry === 'string' ? entry.trim() : entry))
        .filter((entry) => entry !== '');

      if (items.length === 0) {
        return undefined;
      }

      const seen = new Set<unknown>();
      const unique: unknown[] = [];
      for (const item of items) {
        if (!seen.has(item)) {
          seen.add(item);
          unique.push(item);
        }
      }

      return unique;
    },
    z
      .array(itemSchema)
      .max(maxItems, `Máximo de ${maxItems} itens permitidos neste filtro.`)
      .optional(),
  );
}

export function parseWithZod<S extends z.ZodTypeAny>(
  schema: S,
  data: unknown,
): z.output<S> {
  return schema.parse(data);
}
