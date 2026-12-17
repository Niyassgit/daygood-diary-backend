import { BadRequestException } from '@nestjs/common';

export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

export function toCalendarDateString(
  date: Date | string,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function parseCalendarDateToUtcMidnight(
  dateStr: string,
  messages: {
    invalidFormat?: string;
    invalidDate?: string;
  } = {},
): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new BadRequestException(
      messages.invalidFormat ?? 'Date must be in YYYY-MM-DD format',
    );
  }

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);

  const parsed = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new BadRequestException(
      messages.invalidDate ?? 'Please provide a valid calendar date',
    );
  }

  return parsed;
}

export function getTodayUtcMidnightInKolkata(baseDate = new Date()): Date {
  const todayStr = toCalendarDateString(baseDate, DEFAULT_TIME_ZONE);
  return parseCalendarDateToUtcMidnight(todayStr);
}
