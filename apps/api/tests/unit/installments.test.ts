import { describe, expect, it } from 'vitest';
import { splitInstallments } from '../../src/domain/installments.js';

describe('splitInstallments', () => {
  it('aloca o resto da divisão inteira na primeira parcela (10000 / 3)', () => {
    const parts = splitInstallments(10000n, 3);
    expect(parts).toEqual([3334n, 3333n, 3333n]);
    expect(parts.reduce((acc, v) => acc + v, 0n)).toBe(10000n);
  });

  it('divide exatamente quando não há resto (12000 / 4)', () => {
    const parts = splitInstallments(12000n, 4);
    expect(parts).toEqual([3000n, 3000n, 3000n, 3000n]);
    expect(parts.reduce((acc, v) => acc + v, 0n)).toBe(12000n);
  });

  it('mantém soma exata para resto maior que 1 (10001 / 3 e 100000 / 7)', () => {
    const p1 = splitInstallments(10001n, 3);
    expect(p1).toEqual([3335n, 3333n, 3333n]);
    expect(p1.reduce((acc, v) => acc + v, 0n)).toBe(10001n);

    const p2 = splitInstallments(100000n, 7);
    expect(p2).toHaveLength(7);
    expect(p2[0]).toBe(14290n);
    expect(p2.slice(1).every((v) => v === 14285n)).toBe(true);
    expect(p2.reduce((acc, v) => acc + v, 0n)).toBe(100000n);
  });

  it('rejeita contagem inválida ou valor insuficiente para 1 centavo por parcela', () => {
    expect(() => splitInstallments(10000n, 1)).toThrow();
    expect(() => splitInstallments(10000n, 121)).toThrow();
    expect(() => splitInstallments(0n, 2)).toThrow();
    expect(() => splitInstallments(2n, 3)).toThrow();
  });
});
