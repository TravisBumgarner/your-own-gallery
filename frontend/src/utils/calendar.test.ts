import { describe, expect, it } from 'vitest';

import {
  daysInMonth,
  firstWeekday,
  monthRange,
  orderDays,
  parseDay,
  shiftMonth,
  sumDayCounts,
  toDay,
  yearRange,
} from './calendar';

describe('calendar', () => {
  it('builds and reads day strings', () => {
    expect(toDay(2026, 3, 7)).toBe('2026-03-07');
    expect(parseDay('2026-03-07')).toEqual({ year: 2026, month: 3, day: 7 });
    expect(parseDay('March')).toBeNull();
  });

  it('knows month lengths, leap years included', () => {
    expect(daysInMonth(2026, 12)).toBe(31);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2024, 2)).toBe(29);
  });

  it('knows the weekday a month starts on', () => {
    expect(firstWeekday(2026, 12)).toBe(2); // Tuesday
    expect(firstWeekday(2026, 2)).toBe(0); // Sunday
  });

  it('gives the range for a year and for a month', () => {
    expect(yearRange(2026)).toEqual(['2026-01-01', '2026-12-31']);
    expect(monthRange(2024, 2)).toEqual(['2024-02-01', '2024-02-29']);
  });

  it('orders two taps, whichever came first', () => {
    expect(orderDays('2026-12-18', '2026-12-05')).toEqual([
      '2026-12-05',
      '2026-12-18',
    ]);
    expect(orderDays('2026-12-05', '2026-12-18')).toEqual([
      '2026-12-05',
      '2026-12-18',
    ]);
  });

  it('steps months across a year boundary', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth(2026, 6, 12)).toEqual({ year: 2027, month: 6 });
  });

  it('adds day counts up by month and year', () => {
    expect(
      sumDayCounts({ '2026-12-05': 2, '2026-12-18': 3, '2025-01-01': 4 }),
    ).toEqual({
      months: { '2026-12': 5, '2025-01': 4 },
      years: { '2026': 5, '2025': 4 },
    });
  });
});
