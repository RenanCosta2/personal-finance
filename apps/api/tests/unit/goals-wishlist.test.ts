import { describe, expect, it } from 'vitest';
import {
  computeAvailableForWishlist,
  computeLongTermGoalProgress,
  evaluateWishlistItem,
} from '../../src/domain/goals-wishlist.js';

describe('computeAvailableForWishlist', () => {
  it('calcula corretamente apenas com saldo base (sem metas mensais)', () => {
    const free = computeAvailableForWishlist({
      incomeTotalCents: 500000n,
      expenseTotalCents: 300000n,
      monthlySavingsTargetCents: null,
      monthlySpendingCapCents: null,
    });
    expect(free).toBe(200000n);
  });

  it('respeita apenas meta mensal de economia', () => {
    const free = computeAvailableForWishlist({
      incomeTotalCents: 500000n,
      expenseTotalCents: 300000n,
      monthlySavingsTargetCents: 100000n,
      monthlySpendingCapCents: null,
    });
    expect(free).toBe(100000n);
  });

  it('respeita apenas teto mensal de gastos', () => {
    const free = computeAvailableForWishlist({
      incomeTotalCents: 500000n,
      expenseTotalCents: 300000n,
      monthlySavingsTargetCents: null,
      monthlySpendingCapCents: 350000n,
    });
    expect(free).toBe(50000n);
  });

  it('escolhe o limite mais restritivo quando ambas as metas estão ativas', () => {
    // baseFree = 200000, afterSavings = 120000, capRemaining = 50000 -> min = 50000
    expect(
      computeAvailableForWishlist({
        incomeTotalCents: 500000n,
        expenseTotalCents: 300000n,
        monthlySavingsTargetCents: 80000n,
        monthlySpendingCapCents: 350000n,
      }),
    ).toBe(50000n);

    // baseFree = 200000, afterSavings = 30000, capRemaining = 100000 -> min = 30000
    expect(
      computeAvailableForWishlist({
        incomeTotalCents: 500000n,
        expenseTotalCents: 300000n,
        monthlySavingsTargetCents: 170000n,
        monthlySpendingCapCents: 400000n,
      }),
    ).toBe(30000n);
  });
});

describe('evaluateWishlistItem', () => {
  it('classifica GREEN quando sobra exatamente 30% ou mais do saldo livre', () => {
    const exact30 = evaluateWishlistItem({
      priceCents: 70000n,
      plannedInstallments: 1,
      availableForWishlistCents: 100000n,
      undefinedPendingCount: 0,
    });
    expect(exact30.trafficLight).toBe('GREEN');
    expect(exact30.remainingAfterPurchaseCents).toBe(30000n);
    expect(exact30.remainingMarginPercent).toBe(30);
    expect(exact30.hasUndefinedPendingWarning).toBe(false);

    const above30 = evaluateWishlistItem({
      priceCents: 50000n,
      plannedInstallments: 1,
      availableForWishlistCents: 100000n,
      undefinedPendingCount: 2,
    });
    expect(above30.trafficLight).toBe('GREEN');
    expect(above30.remainingMarginPercent).toBe(50);
    expect(above30.hasUndefinedPendingWarning).toBe(true);
  });

  it('classifica YELLOW quando sobra entre 0% e 29.99%', () => {
    const zeroMargin = evaluateWishlistItem({
      priceCents: 100000n,
      plannedInstallments: 1,
      availableForWishlistCents: 100000n,
      undefinedPendingCount: 0,
    });
    expect(zeroMargin.trafficLight).toBe('YELLOW');
    expect(zeroMargin.remainingAfterPurchaseCents).toBe(0n);
    expect(zeroMargin.remainingMarginPercent).toBe(0);

    const tightMargin = evaluateWishlistItem({
      priceCents: 70001n,
      plannedInstallments: 1,
      availableForWishlistCents: 100000n,
      undefinedPendingCount: 0,
    });
    expect(tightMargin.trafficLight).toBe('YELLOW');
    expect(tightMargin.remainingMarginPercent).toBe(29.99);
  });

  it('classifica RED quando ultrapassa o saldo livre ou saldo livre <= 0', () => {
    const exceeds = evaluateWishlistItem({
      priceCents: 100001n,
      plannedInstallments: 1,
      availableForWishlistCents: 100000n,
      undefinedPendingCount: 0,
    });
    expect(exceeds.trafficLight).toBe('RED');
    expect(exceeds.remainingAfterPurchaseCents).toBe(-1n);

    const noBudget = evaluateWishlistItem({
      priceCents: 500n,
      plannedInstallments: 1,
      availableForWishlistCents: 0n,
      undefinedPendingCount: 0,
    });
    expect(noBudget.trafficLight).toBe('RED');
    expect(noBudget.remainingMarginPercent).toBe(0);

    const negativeBudget = evaluateWishlistItem({
      priceCents: 500n,
      plannedInstallments: 1,
      availableForWishlistCents: -2000n,
      undefinedPendingCount: 1,
    });
    expect(negativeBudget.trafficLight).toBe('RED');
    expect(negativeBudget.hasUndefinedPendingWarning).toBe(true);
  });

  it('calcula impacto mensal com teto inteiro para compras parceladas (10000 / 3 -> 3334)', () => {
    const result = evaluateWishlistItem({
      priceCents: 10000n,
      plannedInstallments: 3,
      availableForWishlistCents: 10000n,
      undefinedPendingCount: 0,
    });
    expect(result.monthlyImpactCents).toBe(3334n);
    expect(result.remainingAfterPurchaseCents).toBe(6666n);
    expect(result.trafficLight).toBe('GREEN');
  });
});

describe('computeLongTermGoalProgress', () => {
  it('calcula progresso parcial e aporte mensal sugerido com teto inteiro', () => {
    const progress = computeLongTermGoalProgress({
      targetAmountCents: 100000n,
      currentAmountCents: 25000n,
      targetOnIso: '2026-11-15',
      referenceMonth: '2026-05',
    });
    expect(progress.remainingAmountCents).toBe(75000n);
    expect(progress.progressPercentage).toBe(25);
    expect(progress.monthsRemaining).toBe(6);
    expect(progress.suggestedMonthlyContributionCents).toBe(12500n);

    // Resto na divisão -> arredondamento para cima (ceil)
    const ceilProgress = computeLongTermGoalProgress({
      targetAmountCents: 10000n,
      currentAmountCents: 0n,
      targetOnIso: '2026-08-01',
      referenceMonth: '2026-05',
    });
    expect(ceilProgress.monthsRemaining).toBe(3);
    expect(ceilProgress.suggestedMonthlyContributionCents).toBe(3334n);
  });

  it('trata meta concluída (>= 100%) e prazo vencido/mês atual (monthsRemaining = 1)', () => {
    const completed = computeLongTermGoalProgress({
      targetAmountCents: 50000n,
      currentAmountCents: 60000n,
      targetOnIso: '2026-05-20',
      referenceMonth: '2026-05',
    });
    expect(completed.remainingAmountCents).toBe(0n);
    expect(completed.progressPercentage).toBe(100);
    expect(completed.monthsRemaining).toBe(1);
    expect(completed.suggestedMonthlyContributionCents).toBe(0n);
  });
});
