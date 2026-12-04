import { describe, expect, it } from 'vitest';
import {
  addUtcMonths,
  formatUtcDateToIso,
  getMonthRangeUtc,
  isValidIsoDate,
  parseIsoDateToUtc,
} from '../../src/lib/date.js';
import {
  toBigIntCents,
  toNullableSafeNumberCents,
  toSafeNumberCents,
} from '../../src/lib/money.js';

describe('date helpers (UTC-safe)', () => {
  it('converte YYYY-MM-DD para Date UTC e volta sem desvio de fuso horário', () => {
    const d = parseIsoDateToUtc('2026-01-01');
    expect(d.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(formatUtcDateToIso(d)).toBe('2026-01-01');
  });

  it('valida datas reais de calendário incluindo anos bissextos', () => {
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-04-31')).toBe(false);
    expect(() => parseIsoDateToUtc('2026-02-30')).toThrow();
  });

  it('soma e subtrai meses corretamente na virada de ano', () => {
    expect(addUtcMonths(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(addUtcMonths(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(getMonthRangeUtc('2024-02').toIso).toBe('2024-02-29');
    expect(getMonthRangeUtc('2026-02').toIso).toBe('2026-02-28');
  });
});

describe('money helpers (BigInt <-> number)', () => {
  it('converte inteiros seguros entre number e BigInt', () => {
    expect(toBigIntCents(15075)).toBe(15075n);
    expect(toSafeNumberCents(15075n)).toBe(15075);
    expect(toNullableSafeNumberCents(null)).toBeNull();
    expect(toNullableSafeNumberCents(500n)).toBe(500);
  });

  it('rejeita floats na entrada e overflow acima de MAX_SAFE_INTEGER na saída', () => {
    expect(() => toBigIntCents(10.5)).toThrow();
    expect(() =>
      toSafeNumberCents(BigInt(Number.MAX_SAFE_INTEGER) + 1n),
    ).toThrow();
  });
});
