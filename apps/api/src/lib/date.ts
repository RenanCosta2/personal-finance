import { validationError } from './errors.js';

export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const YEAR_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidIsoDate(iso: string): boolean {
  if (!ISO_DATE_REGEX.test(iso)) {
    return false;
  }

  const [yearStr, monthStr, dayStr] = iso.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

export function parseIsoDateToUtc(iso: string): Date {
  if (!isValidIsoDate(iso)) {
    throw validationError(`Data inválida: "${iso}". Use o formato YYYY-MM-DD.`);
  }

  return new Date(`${iso}T00:00:00.000Z`);
}

export function formatUtcDateToIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function daysInUtcMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function makeClampedUtcDate(
  year: number,
  month: number,
  day: number,
): Date {
  const maxDay = daysInUtcMonth(year, month);
  const clampedDay = Math.min(Math.max(day, 1), maxDay);
  return new Date(Date.UTC(year, month - 1, clampedDay));
}

export function addUtcMonths(
  year: number,
  month: number,
  deltaMonths: number,
): { year: number; month: number } {
  const zeroBasedTotal = year * 12 + (month - 1) + deltaMonths;
  const newYear = Math.floor(zeroBasedTotal / 12);
  const newMonth = (((zeroBasedTotal % 12) + 12) % 12) + 1;
  return { year: newYear, month: newMonth };
}

export function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function extractUtcParts(date: Date): {
  year: number;
  month: number;
  day: number;
} {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

export function formatYearMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function parseYearMonth(yearMonth: string): {
  year: number;
  month: number;
} {
  if (!YEAR_MONTH_REGEX.test(yearMonth)) {
    throw validationError(
      `Mês inválido: "${yearMonth}". Use o formato YYYY-MM.`,
    );
  }

  const [yearStr, monthStr] = yearMonth.split('-');
  return {
    year: Number(yearStr),
    month: Number(monthStr),
  };
}

export function getMonthRangeUtc(yearMonth: string): {
  year: number;
  month: number;
  from: Date;
  to: Date;
  fromIso: string;
  toIso: string;
} {
  const { year, month } = parseYearMonth(yearMonth);
  const lastDay = daysInUtcMonth(year, month);
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month - 1, lastDay));

  return {
    year,
    month,
    from,
    to,
    fromIso: formatUtcDateToIso(from),
    toIso: formatUtcDateToIso(to),
  };
}

export function getTodayUtcIso(referenceNow: Date = new Date()): string {
  return formatUtcDateToIso(referenceNow);
}

export function getCurrentUtcMonth(referenceNow: Date = new Date()): string {
  return referenceNow.toISOString().slice(0, 7);
}

export function getEndOfCurrentUtcMonthIso(
  referenceNow: Date = new Date(),
): string {
  const month = getCurrentUtcMonth(referenceNow);
  return getMonthRangeUtc(month).toIso;
}

export function getMaxMaterializationDateIso(
  referenceNow: Date = new Date(),
): string {
  const { year, month } = extractUtcParts(referenceNow);
  const future = addUtcMonths(year, month, 12);
  const lastDay = daysInUtcMonth(future.year, future.month);
  return formatUtcDateToIso(
    new Date(Date.UTC(future.year, future.month - 1, lastDay)),
  );
}
