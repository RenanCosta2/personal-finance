import { describe, expect, it } from 'vitest';
import {
  calculateInstallmentStatementPeriods,
  calculateStatementPeriod,
  resolveEffectiveStatementStatus,
} from '../../src/domain/statements.js';

describe('calculateStatementPeriod', () => {
  it('aloca compra antes do fechamento na fatura do mês corrente (dueDay >= closingDay)', () => {
    const period = calculateStatementPeriod('2026-05-09', 10, 17);
    expect(period.closingOnIso).toBe('2026-05-10');
    expect(period.dueOnIso).toBe('2026-05-17');
    expect(period.referenceYear).toBe(2026);
    expect(period.referenceMonth).toBe(5);
  });

  it('aloca compra no dia do fechamento na fatura do mês seguinte', () => {
    const period = calculateStatementPeriod('2026-05-10', 10, 17);
    expect(period.closingOnIso).toBe('2026-06-10');
    expect(period.dueOnIso).toBe('2026-06-17');
    expect(period.referenceYear).toBe(2026);
    expect(period.referenceMonth).toBe(6);
  });

  it('aloca compra após o fechamento na fatura do mês seguinte', () => {
    const period = calculateStatementPeriod('2026-05-22', 10, 17);
    expect(period.closingOnIso).toBe('2026-06-10');
    expect(period.dueOnIso).toBe('2026-06-17');
    expect(period.referenceYear).toBe(2026);
    expect(period.referenceMonth).toBe(6);
  });

  it('trata corretamente dueDay < closingDay (vencimento no mês seguinte ao fechamento)', () => {
    const beforeClosing = calculateStatementPeriod('2026-04-20', 25, 5);
    expect(beforeClosing.closingOnIso).toBe('2026-04-25');
    expect(beforeClosing.dueOnIso).toBe('2026-05-05');
    expect(beforeClosing.referenceYear).toBe(2026);
    expect(beforeClosing.referenceMonth).toBe(5);

    const onClosing = calculateStatementPeriod('2026-04-25', 25, 5);
    expect(onClosing.closingOnIso).toBe('2026-05-25');
    expect(onClosing.dueOnIso).toBe('2026-06-05');
    expect(onClosing.referenceYear).toBe(2026);
    expect(onClosing.referenceMonth).toBe(6);
  });

  it('trata virada de ano (Dezembro -> Janeiro)', () => {
    const p1 = calculateStatementPeriod('2026-12-26', 25, 5);
    expect(p1.closingOnIso).toBe('2027-01-25');
    expect(p1.dueOnIso).toBe('2027-02-05');
    expect(p1.referenceYear).toBe(2027);
    expect(p1.referenceMonth).toBe(2);

    const p2 = calculateStatementPeriod('2026-12-10', 25, 5);
    expect(p2.closingOnIso).toBe('2026-12-25');
    expect(p2.dueOnIso).toBe('2027-01-05');
    expect(p2.referenceYear).toBe(2027);
    expect(p2.referenceMonth).toBe(1);
  });

  it('faz clamp de dia 31 em fevereiro normal (28) e bissexto (29) mantendo dueOn >= closingOn', () => {
    const nonLeap = calculateStatementPeriod('2026-02-10', 31, 31);
    expect(nonLeap.closingOnIso).toBe('2026-02-28');
    expect(nonLeap.dueOnIso).toBe('2026-02-28');
    expect(nonLeap.dueOn.getTime()).toBeGreaterThanOrEqual(
      nonLeap.closingOn.getTime(),
    );

    const leap = calculateStatementPeriod('2024-02-10', 31, 31);
    expect(leap.closingOnIso).toBe('2024-02-29');
    expect(leap.dueOnIso).toBe('2024-02-29');
    expect(leap.dueOn.getTime()).toBeGreaterThanOrEqual(
      leap.closingOn.getTime(),
    );
  });

  it('calcula faturas consecutivas para parcelamento atravessando fevereiro e virada de ano', () => {
    const periods = calculateInstallmentStatementPeriods(
      '2025-12-15',
      31,
      10,
      4,
    );
    expect(periods.map((p) => `${p.referenceYear}-${String(p.referenceMonth).padStart(2, '0')}`)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
    ]);
    expect(periods.map((p) => p.closingOnIso)).toEqual([
      '2025-12-31',
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
    expect(periods.map((p) => p.dueOnIso)).toEqual([
      '2026-01-10',
      '2026-02-10',
      '2026-03-10',
      '2026-04-10',
    ]);
  });
});

describe('resolveEffectiveStatementStatus', () => {
  it('mantém OPEN quando persistido OPEN e hoje é anterior a closingOn', () => {
    expect(
      resolveEffectiveStatementStatus('OPEN', '2026-06-10', '2026-06-09'),
    ).toBe('OPEN');
  });

  it('resolve automaticamente para CLOSED quando persistido OPEN e hoje é igual a closingOn', () => {
    expect(
      resolveEffectiveStatementStatus('OPEN', '2026-06-10', '2026-06-10'),
    ).toBe('CLOSED');
  });

  it('resolve automaticamente para CLOSED quando persistido OPEN e hoje é posterior a closingOn', () => {
    expect(
      resolveEffectiveStatementStatus('OPEN', '2026-06-10', '2026-06-11'),
    ).toBe('CLOSED');
  });

  it('preserva CLOSED manual mesmo antes da data de fechamento', () => {
    expect(
      resolveEffectiveStatementStatus('CLOSED', '2026-06-10', '2026-06-01'),
    ).toBe('CLOSED');
  });

  it('preserva PAID independentemente da data de fechamento', () => {
    expect(
      resolveEffectiveStatementStatus('PAID', '2026-06-10', '2026-06-01'),
    ).toBe('PAID');
    expect(
      resolveEffectiveStatementStatus('PAID', '2026-06-10', '2026-06-10'),
    ).toBe('PAID');
    expect(
      resolveEffectiveStatementStatus('PAID', '2026-06-10', '2026-06-20'),
    ).toBe('PAID');
  });
});
