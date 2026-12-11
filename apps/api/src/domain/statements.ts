import {
  addUtcMonths,
  extractUtcParts,
  formatUtcDateToIso,
  getTodayUtcIso,
  makeClampedUtcDate,
  parseIsoDateToUtc,
} from '../lib/date.js';
import { validationError } from '../lib/errors.js';

export interface StatementPeriod {
  referenceYear: number;
  referenceMonth: number;
  closingOn: Date;
  dueOn: Date;
  closingOnIso: string;
  dueOnIso: string;
}

export type EffectiveStatementStatus = 'OPEN' | 'CLOSED' | 'PAID';

export function resolveEffectiveStatementStatus(
  persistedStatus: EffectiveStatementStatus,
  closingOnIso: string,
  todayIso?: string,
): EffectiveStatementStatus {
  if (persistedStatus === 'PAID') {
    return 'PAID';
  }
  if (persistedStatus === 'CLOSED') {
    return 'CLOSED';
  }
  const referenceTodayIso = todayIso ?? getTodayUtcIso();
  return referenceTodayIso >= closingOnIso ? 'CLOSED' : 'OPEN';
}

function assertValidBillingDays(closingDay: number, dueDay: number): void {
  if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) {
    throw validationError('closingDay deve ser um inteiro entre 1 e 31.');
  }
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw validationError('dueDay deve ser um inteiro entre 1 e 31.');
  }
}

export function calculateStatementForReferenceMonth(
  referenceYear: number,
  referenceMonth: number,
  closingDay: number,
  dueDay: number,
): StatementPeriod {
  assertValidBillingDays(closingDay, dueDay);

  const dueOn = makeClampedUtcDate(referenceYear, referenceMonth, dueDay);

  let closingYear = referenceYear;
  let closingMonth = referenceMonth;

  if (dueDay < closingDay) {
    const previous = addUtcMonths(referenceYear, referenceMonth, -1);
    closingYear = previous.year;
    closingMonth = previous.month;
  }

  const closingOn = makeClampedUtcDate(closingYear, closingMonth, closingDay);

  return {
    referenceYear,
    referenceMonth,
    closingOn,
    dueOn,
    closingOnIso: formatUtcDateToIso(closingOn),
    dueOnIso: formatUtcDateToIso(dueOn),
  };
}

export function calculateStatementPeriod(
  occurredOnIso: string,
  closingDay: number,
  dueDay: number,
): StatementPeriod {
  assertValidBillingDays(closingDay, dueDay);

  const occurredDate = parseIsoDateToUtc(occurredOnIso);
  const { year, month } = extractUtcParts(occurredDate);

  const closingInSameMonth = makeClampedUtcDate(year, month, closingDay);

  let closingYear = year;
  let closingMonth = month;

  if (occurredDate.getTime() >= closingInSameMonth.getTime()) {
    const nextMonth = addUtcMonths(year, month, 1);
    closingYear = nextMonth.year;
    closingMonth = nextMonth.month;
  }

  const closingOn = makeClampedUtcDate(closingYear, closingMonth, closingDay);

  let dueYear = closingYear;
  let dueMonth = closingMonth;

  if (dueDay < closingDay) {
    const nextMonth = addUtcMonths(closingYear, closingMonth, 1);
    dueYear = nextMonth.year;
    dueMonth = nextMonth.month;
  }

  const dueOn = makeClampedUtcDate(dueYear, dueMonth, dueDay);

  return {
    referenceYear: dueYear,
    referenceMonth: dueMonth,
    closingOn,
    dueOn,
    closingOnIso: formatUtcDateToIso(closingOn),
    dueOnIso: formatUtcDateToIso(dueOn),
  };
}

export function calculateInstallmentStatementPeriods(
  purchaseOnIso: string,
  closingDay: number,
  dueDay: number,
  totalInstallments: number,
): StatementPeriod[] {
  const firstPeriod = calculateStatementPeriod(
    purchaseOnIso,
    closingDay,
    dueDay,
  );
  const periods: StatementPeriod[] = [firstPeriod];

  for (let i = 1; i < totalInstallments; i += 1) {
    const shifted = addUtcMonths(
      firstPeriod.referenceYear,
      firstPeriod.referenceMonth,
      i,
    );
    periods.push(
      calculateStatementForReferenceMonth(
        shifted.year,
        shifted.month,
        closingDay,
        dueDay,
      ),
    );
  }

  return periods;
}
