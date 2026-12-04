import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  csvOrArraySchema,
  uuidSchema,
  yearMonthSchema,
} from '../../src/lib/zod.js';

describe('csvOrArraySchema', () => {
  it('aceita string CSV, remove espaços/vazios e elimina duplicatas', () => {
    const schema = csvOrArraySchema(yearMonthSchema, 24);
    expect(schema.parse('2026-01, 2026-05 , , 2026-01')).toEqual([
      '2026-01',
      '2026-05',
    ]);
  });

  it('aceita array de parâmetros repetidos e mistura com CSV', () => {
    const schema = csvOrArraySchema(z.enum(['INCOME', 'EXPENSE']));
    expect(schema.parse(['INCOME', 'EXPENSE'])).toEqual(['INCOME', 'EXPENSE']);
    expect(schema.parse(['INCOME,EXPENSE', ' INCOME '])).toEqual([
      'INCOME',
      'EXPENSE',
    ]);
  });

  it('aceita valor único e retorna undefined para vazio/undefined', () => {
    const schema = csvOrArraySchema(z.enum(['PENDING', 'CONFIRMED']));
    expect(schema.parse('PENDING')).toEqual(['PENDING']);
    expect(schema.parse(undefined)).toBeUndefined();
    expect(schema.parse('')).toBeUndefined();
    expect(schema.parse(' , , ')).toBeUndefined();
  });

  it('rejeita item inválido ou quantidade acima de maxItems', () => {
    const uuidList = csvOrArraySchema(uuidSchema, 2);
    expect(() => uuidList.parse('not-a-uuid')).toThrow();
    expect(() =>
      uuidList.parse(
        '550e8400-e29b-41d4-a716-446655440000,550e8400-e29b-41d4-a716-446655440001,550e8400-e29b-41d4-a716-446655440002',
      ),
    ).toThrow();
  });
});
