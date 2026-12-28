/**
 * Calendar maths on "YYYY-MM-DD" day strings. Months are 1-12 throughout.
 * Everything is plain string and number work, so time zones never shift a day.
 */

const pad = (n: number) => String(n).padStart(2, '0');

export function toDay(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parseDay(value: string): {
  year: number;
  month: number;
  day: number;
} | null {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day || month > 12 || day > 31) return null;
  return { year, month, day };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 0 (Sunday) to 6 (Saturday) for the 1st of the month. */
export function firstWeekday(year: number, month: number): number {
  return new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
}

/** First and last day of a year. */
export function yearRange(year: number): [string, string] {
  return [toDay(year, 1, 1), toDay(year, 12, 31)];
}

/** First and last day of a month. */
export function monthRange(year: number, month: number): [string, string] {
  return [toDay(year, month, 1), toDay(year, month, daysInMonth(year, month))];
}

/** Two days in calendar order, whichever was tapped first. */
export function orderDays(a: string, b: string): [string, string] {
  return a <= b ? [a, b] : [b, a];
}

/** The month before or after, wrapping across years. */
export function shiftMonth(
  year: number,
  month: number,
  by: number,
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + by;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Adds up per-day counts into per-month ("YYYY-MM") and per-year totals. */
export function sumDayCounts(days: Record<string, number>): {
  months: Record<string, number>;
  years: Record<string, number>;
} {
  const months: Record<string, number> = {};
  const years: Record<string, number> = {};
  for (const [day, count] of Object.entries(days)) {
    const month = day.slice(0, 7);
    const year = day.slice(0, 4);
    months[month] = (months[month] ?? 0) + count;
    years[year] = (years[year] ?? 0) + count;
  }
  return { months, years };
}

/**
 * How the days from `first` to `last` meet the picked dates: 'edge' if they hold
 * the picked start or end, 'inside' if they fall between, null if they don't
 * overlap. A missing start or end leaves that side open.
 */
export function pickedPart(
  [first, last]: [string, string],
  start: string | undefined,
  end: string | undefined,
): 'edge' | 'inside' | null {
  if (!start && !end) return null;
  if ((start && last < start) || (end && first > end)) return null;
  const holds = (day?: string) => !!day && day >= first && day <= last;
  return holds(start) || holds(end) ? 'edge' : 'inside';
}
