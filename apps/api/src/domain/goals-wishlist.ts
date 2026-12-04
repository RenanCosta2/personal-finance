import { parseYearMonth } from '../lib/date.js';

export type WishlistTrafficLight = 'GREEN' | 'YELLOW' | 'RED';

export interface AvailableForWishlistInput {
  incomeTotalCents: bigint;
  expenseTotalCents: bigint;
  monthlySavingsTargetCents: bigint | null;
  monthlySpendingCapCents: bigint | null;
}

export function computeAvailableForWishlist(
  input: AvailableForWishlistInput,
): bigint {
  const baseFree = input.incomeTotalCents - input.expenseTotalCents;
  const candidates: bigint[] = [baseFree];

  if (input.monthlySavingsTargetCents !== null) {
    candidates.push(baseFree - input.monthlySavingsTargetCents);
  }

  if (input.monthlySpendingCapCents !== null) {
    candidates.push(input.monthlySpendingCapCents - input.expenseTotalCents);
  }

  let minimum = candidates[0]!;
  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i]!;
    if (candidate < minimum) {
      minimum = candidate;
    }
  }

  return minimum;
}

export interface EvaluateWishlistItemInput {
  priceCents: bigint;
  plannedInstallments: number;
  availableForWishlistCents: bigint;
  undefinedPendingCount: number;
}

export interface WishlistViabilityResult {
  monthlyImpactCents: bigint;
  remainingAfterPurchaseCents: bigint;
  remainingMarginPercent: number;
  trafficLight: WishlistTrafficLight;
  reason: string;
  hasUndefinedPendingWarning: boolean;
}

export function evaluateWishlistItem(
  input: EvaluateWishlistItemInput,
): WishlistViabilityResult {
  const n = BigInt(input.plannedInstallments);
  const monthlyImpactCents =
    input.plannedInstallments === 1
      ? input.priceCents
      : (input.priceCents + n - 1n) / n;

  const remainingAfterPurchaseCents =
    input.availableForWishlistCents - monthlyImpactCents;

  const remainingMarginPercent =
    input.availableForWishlistCents > 0n
      ? Number(
          (remainingAfterPurchaseCents * 10000n) /
            input.availableForWishlistCents,
        ) / 100
      : 0;

  let trafficLight: WishlistTrafficLight;
  let reason: string;

  if (
    input.availableForWishlistCents <= 0n ||
    remainingAfterPurchaseCents < 0n
  ) {
    trafficLight = 'RED';
    reason = 'Estoura a meta ou o orçamento projetado do mês.';
  } else if (
    remainingAfterPurchaseCents * 100n >=
    input.availableForWishlistCents * 30n
  ) {
    trafficLight = 'GREEN';
    reason =
      'Cabe com folga na meta do mês (>= 30% de margem restante).';
  } else {
    trafficLight = 'YELLOW';
    reason =
      'Cabe no orçamento, mas deixa margem apertada (< 30% de folga).';
  }

  return {
    monthlyImpactCents,
    remainingAfterPurchaseCents,
    remainingMarginPercent,
    trafficLight,
    reason,
    hasUndefinedPendingWarning: input.undefinedPendingCount > 0,
  };
}

export interface LongTermGoalProgressInput {
  targetAmountCents: bigint;
  currentAmountCents: bigint;
  targetOnIso: string;
  referenceMonth: string;
}

export interface LongTermGoalProgressResult {
  remainingAmountCents: bigint;
  progressPercentage: number;
  monthsRemaining: number;
  suggestedMonthlyContributionCents: bigint;
}

export function computeLongTermGoalProgress(
  input: LongTermGoalProgressInput,
): LongTermGoalProgressResult {
  const remainingAmountCents =
    input.targetAmountCents > input.currentAmountCents
      ? input.targetAmountCents - input.currentAmountCents
      : 0n;

  const clampedCurrent =
    input.currentAmountCents > input.targetAmountCents
      ? input.targetAmountCents
      : input.currentAmountCents;

  const progressPercentage =
    input.targetAmountCents > 0n
      ? Number((clampedCurrent * 10000n) / input.targetAmountCents) / 100
      : 0;

  const ref = parseYearMonth(input.referenceMonth);
  const target = parseYearMonth(input.targetOnIso.slice(0, 7));
  const rawMonthsDiff =
    (target.year - ref.year) * 12 + (target.month - ref.month);
  const monthsRemaining = Math.max(1, rawMonthsDiff);

  const suggestedMonthlyContributionCents =
    remainingAmountCents === 0n
      ? 0n
      : (remainingAmountCents + BigInt(monthsRemaining) - 1n) /
        BigInt(monthsRemaining);

  return {
    remainingAmountCents,
    progressPercentage,
    monthsRemaining,
    suggestedMonthlyContributionCents,
  };
}
