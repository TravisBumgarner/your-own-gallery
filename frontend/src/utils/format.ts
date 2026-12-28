import { UNKNOWN_CAMERA } from '../lib/types';
import { monthRange, parseDay, yearRange } from './calendar';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const MONTH_ABBREVIATIONS = MONTHS;

/**
 * Camera name for display. EXIF stores make and model separately and many
 * models repeat the make ("Canon Canon EOS REBEL T3i", "NIKON CORPORATION
 * NIKON Z 5"), so drop everything before the make's second appearance.
 * Display only: filters still send the stored value.
 */
export function formatCameraName(raw: string): string {
  if (raw === UNKNOWN_CAMERA) return 'Unknown camera';
  const words = raw.trim().split(/\s+/);
  const make = words[0]?.toLowerCase();
  const repeat = words.findIndex((w, i) => i > 0 && w.toLowerCase() === make);
  return repeat > 0 ? words.slice(repeat).join(' ') : words.join(' ');
}

/** "2026-12" -> "Dec 2026". Returns the input if it isn't a month. */
export function formatMonth(value: string): string {
  const [year, month] = value.split('-').map(Number);
  if (!year || !month || !MONTHS[month - 1]) return value;
  return `${MONTHS[month - 1]} ${year}`;
}

/** "2026-12-05" -> "Dec 5, 2026". Returns the input if it isn't a date. */
export function formatDay(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day || !MONTHS[month - 1]) return value;
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

/**
 * A date filter's two ends as one label, as short as it can be said:
 * "2026", "Dec 2026", "Dec 5, 2026", "Dec 5–18, 2026", "Nov 28 – Dec 5, 2026".
 * Either end may be open.
 */
export function formatDayRange(start?: string, end?: string): string {
  if (start && !end) return `From ${formatDay(start)}`;
  if (end && !start) return `Until ${formatDay(end)}`;
  if (!start || !end) return '';
  if (start === end) return formatDay(start);

  const a = parseDay(start);
  const b = parseDay(end);
  if (!a || !b) return `${formatDay(start)} – ${formatDay(end)}`;

  if (a.year === b.year) {
    const [yearStart, yearEnd] = yearRange(a.year);
    if (start === yearStart && end === yearEnd) return String(a.year);
    if (a.month === b.month) {
      const [monthStart, monthEnd] = monthRange(a.year, a.month);
      if (start === monthStart && end === monthEnd) {
        return `${MONTHS[a.month - 1]} ${a.year}`;
      }
      return `${MONTHS[a.month - 1]} ${a.day}–${b.day}, ${a.year}`;
    }
    return `${MONTHS[a.month - 1]} ${a.day} – ${MONTHS[b.month - 1]} ${b.day}, ${a.year}`;
  }
  return `${formatDay(start)} – ${formatDay(end)}`;
}

/** "December 2026", for calendar titles. */
export function formatMonthLong(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/** "1 photo", "1,284 photos". */
export function formatPhotoCount(count: number): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'photo' : 'photos'}`;
}

/**
 * A From/To limit as a short label: "24–70mm", "24mm+" (no upper limit) or
 * "Up to 70mm" (no lower limit). `one` formats a single value; `both`, when
 * given, formats the pair (so a prefix isn't repeated: "ISO 400–1600").
 */
function formatRange(
  min: number | undefined,
  max: number | undefined,
  one: (value: number) => string,
  both: (min: number, max: number) => string = (a, b) => `${one(a)}–${one(b)}`,
): string {
  if (min !== undefined && min === max) return one(min);
  if (min !== undefined && max !== undefined) return both(min, max);
  if (min !== undefined) return `${one(min)}+`;
  if (max !== undefined) return `Up to ${one(max)}`;
  return '';
}

const trimNumber = (value: number) =>
  Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)));

export const formatIsoRange = (min?: number, max?: number) =>
  formatRange(
    min,
    max,
    (v) => `ISO ${Math.round(v)}`,
    (a, b) => `ISO ${Math.round(a)}–${Math.round(b)}`,
  );

export const formatApertureRange = (min?: number, max?: number) =>
  formatRange(min, max, (v) => `f/${trimNumber(v)}`);

export const formatFocalLengthRange = (min?: number, max?: number) =>
  formatRange(
    min,
    max,
    (v) => `${Math.round(v)}mm`,
    (a, b) => `${Math.round(a)}–${Math.round(b)}mm`,
  );
