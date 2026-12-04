import { describe, expect, it } from 'vitest';
import { generateOccurrenceDates } from '../../src/domain/recurrences.js';

describe('generateOccurrenceDates', () => {
  it('gera ocorrências DAILY corretamente', () => {
    const dates = generateOccurrenceDates(
      {
        frequency: 'DAILY',
        intervalValue: 1,
        startOn: '2026-05-01',
      },
      '2026-05-04',
    );
    expect(dates).toEqual([
      '2026-05-01',
      '2026-05-02',
      '2026-05-03',
      '2026-05-04',
    ]);
  });

  it('gera ocorrências WEEKLY corretamente', () => {
    const dates = generateOccurrenceDates(
      {
        frequency: 'WEEKLY',
        intervalValue: 1,
        startOn: '2026-05-01',
      },
      '2026-05-22',
    );
    expect(dates).toEqual([
      '2026-05-01',
      '2026-05-08',
      '2026-05-15',
      '2026-05-22',
    ]);
  });

  it('gera ocorrências MONTHLY com clamp de dia 31 em meses curtos e bissexto', () => {
    const nonLeap = generateOccurrenceDates(
      {
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-01-31',
        dayOfMonth: 31,
      },
      '2026-04-30',
    );
    expect(nonLeap).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);

    const leap = generateOccurrenceDates(
      {
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2024-01-31',
        dayOfMonth: 31,
      },
      '2024-03-31',
    );
    expect(leap).toEqual(['2024-01-31', '2024-02-29', '2024-03-31']);
  });

  it('avança para o próximo mês quando dayOfMonth é anterior ao dia de startOn', () => {
    const dates = generateOccurrenceDates(
      {
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-01-15',
        dayOfMonth: 10,
      },
      '2026-03-31',
    );
    expect(dates).toEqual(['2026-02-10', '2026-03-10']);
  });

  it('gera ocorrências YEARLY com clamp em 29 de fevereiro', () => {
    const dates = generateOccurrenceDates(
      {
        frequency: 'YEARLY',
        intervalValue: 1,
        startOn: '2024-02-29',
      },
      '2026-12-31',
    );
    expect(dates).toEqual(['2024-02-29', '2025-02-28', '2026-02-28']);
  });

  it('gera ocorrências CUSTOM (ex.: quinzenal) e respeita endOn', () => {
    const dates = generateOccurrenceDates(
      {
        frequency: 'CUSTOM',
        intervalValue: 2,
        intervalUnit: 'WEEK',
        startOn: '2026-01-01',
        endOn: '2026-01-20',
      },
      '2026-03-31',
    );
    expect(dates).toEqual(['2026-01-01', '2026-01-15']);
  });

  it('retorna lista vazia se until for anterior a startOn', () => {
    const dates = generateOccurrenceDates(
      {
        frequency: 'MONTHLY',
        intervalValue: 1,
        startOn: '2026-06-01',
      },
      '2026-05-31',
    );
    expect(dates).toEqual([]);
  });
});
