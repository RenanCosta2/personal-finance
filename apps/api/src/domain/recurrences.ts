import type {
  RecurrenceFrequency,
  RecurrenceIntervalUnit,
} from '@prisma/client';
import {
  addUtcDays,
  addUtcMonths,
  extractUtcParts,
  formatUtcDateToIso,
  makeClampedUtcDate,
  parseIsoDateToUtc,
} from '../lib/date.js';
import { validationError } from '../lib/errors.js';

export interface RecurrenceScheduleInput {
  frequency: RecurrenceFrequency;
  intervalValue: number;
  intervalUnit?: RecurrenceIntervalUnit | null;
  startOn: string;
  endOn?: string | null;
  dayOfMonth?: number | null;
}

const MAX_OCCURRENCES_PER_RULE = 1000;

function resolveIntervalUnit(
  frequency: RecurrenceFrequency,
  intervalUnit?: RecurrenceIntervalUnit | null,
): RecurrenceIntervalUnit {
  switch (frequency) {
    case 'DAILY':
      return 'DAY';
    case 'WEEKLY':
      return 'WEEK';
    case 'MONTHLY':
      return 'MONTH';
    case 'YEARLY':
      return 'YEAR';
    case 'CUSTOM':
      if (!intervalUnit) {
        throw validationError(
          'Recorrência CUSTOM exige intervalUnit (DAY, WEEK, MONTH ou YEAR).',
        );
      }
      return intervalUnit;
  }
}

export function generateOccurrenceDates(
  rule: RecurrenceScheduleInput,
  untilIso: string,
): string[] {
  if (!Number.isInteger(rule.intervalValue) || rule.intervalValue < 1) {
    throw validationError('intervalValue deve ser um inteiro >= 1.');
  }

  const startDate = parseIsoDateToUtc(rule.startOn);
  const untilDate = parseIsoDateToUtc(untilIso);
  const endDate = rule.endOn ? parseIsoDateToUtc(rule.endOn) : null;

  const effectiveEndDate =
    endDate && endDate.getTime() < untilDate.getTime() ? endDate : untilDate;

  if (effectiveEndDate.getTime() < startDate.getTime()) {
    return [];
  }

  const unit = resolveIntervalUnit(rule.frequency, rule.intervalUnit);
  const dates: string[] = [];

  if (unit === 'DAY' || unit === 'WEEK') {
    const stepDays = unit === 'DAY' ? rule.intervalValue : rule.intervalValue * 7;
    for (let k = 0; k < MAX_OCCURRENCES_PER_RULE; k += 1) {
      const candidate = addUtcDays(startDate, k * stepDays);
      if (candidate.getTime() > effectiveEndDate.getTime()) {
        break;
      }
      dates.push(formatUtcDateToIso(candidate));
    }
    return dates;
  }

  const startParts = extractUtcParts(startDate);
  const anchorDay = rule.dayOfMonth ?? startParts.day;

  if (unit === 'MONTH') {
    let baseYear = startParts.year;
    let baseMonth = startParts.month;

    const firstMonthCandidate = makeClampedUtcDate(
      baseYear,
      baseMonth,
      anchorDay,
    );
    if (firstMonthCandidate.getTime() < startDate.getTime()) {
      const next = addUtcMonths(baseYear, baseMonth, 1);
      baseYear = next.year;
      baseMonth = next.month;
    }

    for (let k = 0; k < MAX_OCCURRENCES_PER_RULE; k += 1) {
      const shifted = addUtcMonths(baseYear, baseMonth, k * rule.intervalValue);
      const candidate = makeClampedUtcDate(
        shifted.year,
        shifted.month,
        anchorDay,
      );
      if (candidate.getTime() > effectiveEndDate.getTime()) {
        break;
      }
      dates.push(formatUtcDateToIso(candidate));
    }
    return dates;
  }

  // unit === 'YEAR'
  let baseYear = startParts.year;
  const firstYearCandidate = makeClampedUtcDate(
    baseYear,
    startParts.month,
    anchorDay,
  );
  if (firstYearCandidate.getTime() < startDate.getTime()) {
    baseYear += 1;
  }

  for (let k = 0; k < MAX_OCCURRENCES_PER_RULE; k += 1) {
    const candidate = makeClampedUtcDate(
      baseYear + k * rule.intervalValue,
      startParts.month,
      anchorDay,
    );
    if (candidate.getTime() > effectiveEndDate.getTime()) {
      break;
    }
    dates.push(formatUtcDateToIso(candidate));
  }

  return dates;
}
