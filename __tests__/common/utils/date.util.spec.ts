import { BadRequestException } from '@nestjs/common';
import {
  getTodayUtcMidnightInKolkata,
  parseCalendarDateToUtcMidnight,
  toCalendarDateString,
} from 'src/common/utils/date.util';

describe('toCalendarDateString', () => {
  it('should format a Date instance to YYYY-MM-DD in Asia/Kolkata by default', () => {
    const date = new Date('2026-12-15T06:00:00.000Z');
    expect(toCalendarDateString(date)).toBe('2026-12-15');
  });

  it('should accept an ISO date string and format in Asia/Kolkata', () => {
    expect(toCalendarDateString('2026-12-15T00:00:00.000Z')).toBe('2026-12-15');
  });

  it('should handle Asia/Kolkata midnight boundary accurately', () => {
    // 23:45 IST on Dec 15
    expect(toCalendarDateString('2026-12-15T18:15:00.000Z')).toBe('2026-12-15');
    // 00:00 IST on Dec 16
    expect(toCalendarDateString('2026-12-15T18:30:00.000Z')).toBe('2026-12-16');
    // 00:15 IST on Dec 16
    expect(toCalendarDateString('2026-12-15T18:45:00.000Z')).toBe('2026-12-16');
  });

  it('should support a custom timeZone argument', () => {
    expect(toCalendarDateString('2026-12-15T18:45:00.000Z', 'UTC')).toBe(
      '2026-12-15',
    );
    expect(
      toCalendarDateString('2026-12-16T02:00:00.000Z', 'America/New_York'),
    ).toBe('2026-12-15');
  });
});

describe('parseCalendarDateToUtcMidnight', () => {
  it('should parse valid YYYY-MM-DD strings into UTC midnight Date objects', () => {
    expect(parseCalendarDateToUtcMidnight('2026-12-15')).toEqual(
      new Date('2026-12-15T00:00:00.000Z'),
    );
    expect(parseCalendarDateToUtcMidnight('2024-02-29')).toEqual(
      new Date('2024-02-29T00:00:00.000Z'),
    );
  });

  it('should throw BadRequestException for invalid date formats', () => {
    for (const invalid of [
      '',
      '2026/12/15',
      '15-12-2026',
      '2026-12-15T00:00:00Z',
    ]) {
      expect(() => parseCalendarDateToUtcMidnight(invalid)).toThrow(
        new BadRequestException('Date must be in YYYY-MM-DD format'),
      );
    }
  });

  it('should throw BadRequestException for invalid calendar dates', () => {
    for (const invalid of ['2026-02-30', '2026-02-29', '2026-13-01']) {
      expect(() => parseCalendarDateToUtcMidnight(invalid)).toThrow(
        new BadRequestException('Please provide a valid calendar date'),
      );
    }
  });

  it('should use custom error messages when provided', () => {
    expect(() =>
      parseCalendarDateToUtcMidnight('bad', { invalidFormat: 'Custom format' }),
    ).toThrow(new BadRequestException('Custom format'));

    expect(() =>
      parseCalendarDateToUtcMidnight('2026-02-31', {
        invalidDate: 'Custom calendar error',
      }),
    ).toThrow(new BadRequestException('Custom calendar error'));
  });
});

describe('getTodayUtcMidnightInKolkata', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('should return UTC midnight for the Asia/Kolkata calendar date across midnight boundaries', () => {
    // 23:45 IST on Dec 15
    expect(
      getTodayUtcMidnightInKolkata(new Date('2026-12-15T18:15:00.000Z')),
    ).toEqual(new Date('2026-12-15T00:00:00.000Z'));

    // 00:00 IST on Dec 16
    expect(
      getTodayUtcMidnightInKolkata(new Date('2026-12-15T18:30:00.000Z')),
    ).toEqual(new Date('2026-12-16T00:00:00.000Z'));

    // 00:15 IST on Dec 16
    expect(
      getTodayUtcMidnightInKolkata(new Date('2026-12-15T18:45:00.000Z')),
    ).toEqual(new Date('2026-12-16T00:00:00.000Z'));
  });

  it('should handle year rollover at Asia/Kolkata midnight', () => {
    // 23:59:59 IST on Dec 31, 2026
    expect(
      getTodayUtcMidnightInKolkata(new Date('2026-12-31T18:29:59.000Z')),
    ).toEqual(new Date('2026-12-31T00:00:00.000Z'));

    // 00:00:00 IST on Jan 1, 2027
    expect(
      getTodayUtcMidnightInKolkata(new Date('2026-12-31T18:30:00.000Z')),
    ).toEqual(new Date('2027-01-01T00:00:00.000Z'));
  });

  it('should default to the current time when no baseDate is provided', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-15T18:45:00.000Z'));
    expect(getTodayUtcMidnightInKolkata()).toEqual(
      new Date('2026-12-16T00:00:00.000Z'),
    );
  });
});
