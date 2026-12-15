import { toCalendarDateString } from 'src/common/utils/date.util';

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
