import type { StatsFilters, StatsResponse } from 'shared/types';

import { monthRange, parseDay, toDay, yearRange } from '../utils/calendar';
import {
  formatApertureRange,
  formatCameraName,
  formatDay,
  formatFocalLengthRange,
  formatIsoRange,
  formatMonth,
  MONTH_ABBREVIATIONS,
} from '../utils/format';

/**
 * Turns the stats response into marks: the bars and squares the charts draw.
 * Plain functions, so the bucketing can be tested without rendering.
 */

/** One bar or square. */
export interface Mark {
  key: string;
  /** Short text for the axis. */
  label: string;
  /** Full text for the readout. */
  title: string;
  count: number;
  /** Narrows to just this mark's photos. Absent when no filter can do it. */
  filter?: Partial<StatsFilters>;
}

export interface MarkRow {
  key: string;
  label: string;
  cells: Mark[];
}

/** The later of two lower limits. */
const tighterMin = <T extends string | number>(a?: T, b?: T) =>
  a === undefined ? b : b === undefined ? a : a > b ? a : b;
/** The earlier of two upper limits. */
const tighterMax = <T extends string | number>(a?: T, b?: T) =>
  a === undefined ? b : b === undefined ? a : a < b ? a : b;

/**
 * Adds a mark's filter to the page's filters. Ranges are intersected, so
 * picking 2024 while looking at June 2023 to June 2024 stays inside both.
 */
export function narrowFilters(
  base: StatsFilters,
  mark: Partial<StatsFilters>,
): StatsFilters {
  return {
    ...base,
    ...mark,
    startDate: tighterMin(base.startDate, mark.startDate),
    endDate: tighterMax(base.endDate, mark.endDate),
    minIso: tighterMin(base.minIso, mark.minIso),
    maxIso: tighterMax(base.maxIso, mark.maxIso),
    minAperture: tighterMin(base.minAperture, mark.minAperture),
    maxAperture: tighterMax(base.maxAperture, mark.maxAperture),
    minFocalLength: tighterMin(base.minFocalLength, mark.minFocalLength),
    maxFocalLength: tighterMax(base.maxFocalLength, mark.maxFocalLength),
  };
}

const dates = ([startDate, endDate]: [string, string]) => ({
  startDate,
  endDate,
});

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

const sum = (items: { count: number }[]) =>
  items.reduce((total, item) => total + item.count, 0);

// ── Time ────────────────────────────────────────────────────────────────────

const yearMark = (year: number, count: number): Mark => ({
  key: String(year),
  label: String(year),
  title: String(year),
  count,
  filter: dates(yearRange(year)),
});

function monthMark(year: number, month: number, count: number): Mark {
  const key = toDay(year, month, 1).slice(0, 7);
  return {
    key,
    label: `${MONTH_ABBREVIATIONS[month - 1]} ’${String(year).slice(2)}`,
    title: formatMonth(key),
    count,
    filter: dates(monthRange(year, month)),
  };
}

const MAX_DAYS = 62;
const MAX_MONTHS = 36;

/**
 * Photos over time, in days, months or years depending on how long a stretch
 * there is to show. Stretches with no photos are kept as zeros. Dates after
 * `today` are camera-clock mistakes that would stretch the axis, so they are
 * counted in `future` instead.
 */
export function timeline(
  photosByDate: StatsResponse['photosByDate'],
  today: string,
): { unit: 'day' | 'month' | 'year'; marks: Mark[]; future: number } {
  const past = photosByDate.filter((d) => d.date <= today);
  const future = sum(photosByDate) - sum(past);
  const first = parseDay(past[0]?.date ?? '');
  const last = parseDay(past[past.length - 1]?.date ?? '');
  if (!first || !last) return { unit: 'year', marks: [], future };

  const totals = new Map<string, number>();
  for (const { date, count } of past) {
    for (const key of [date, date.slice(0, 7), date.slice(0, 4)]) {
      totals.set(key, (totals.get(key) ?? 0) + count);
    }
  }
  const countOf = (key: string) => totals.get(key) ?? 0;

  const DAY_MS = 86_400_000;
  const start = Date.UTC(first.year, first.month - 1, first.day);
  const end = Date.UTC(last.year, last.month - 1, last.day);
  const dayCount = Math.round((end - start) / DAY_MS) + 1;
  if (dayCount <= MAX_DAYS) {
    const marks = range(0, dayCount - 1).map((i) => {
      const day = new Date(start + i * DAY_MS).toISOString().slice(0, 10);
      const { month, day: dayOfMonth } = parseDay(day) ?? first;
      return {
        key: day,
        label: `${MONTH_ABBREVIATIONS[month - 1]} ${dayOfMonth}`,
        title: formatDay(day),
        count: countOf(day),
        filter: dates([day, day]),
      };
    });
    return { unit: 'day', marks, future };
  }

  const firstMonth = first.year * 12 + first.month - 1;
  const lastMonth = last.year * 12 + last.month - 1;
  if (lastMonth - firstMonth < MAX_MONTHS) {
    const marks = range(firstMonth, lastMonth).map((index) => {
      const mark = monthMark(Math.floor(index / 12), (index % 12) + 1, 0);
      return { ...mark, count: countOf(mark.key) };
    });
    return { unit: 'month', marks, future };
  }

  return {
    unit: 'year',
    marks: range(first.year, last.year).map((year) =>
      yearMark(year, countOf(String(year))),
    ),
    future,
  };
}

/** One row per year, newest first, with a square for each month. */
export function monthGrid(
  photosOverTime: StatsResponse['photosOverTime'],
  today: string,
): MarkRow[] {
  const counts = new Map(photosOverTime.map((m) => [m.month, m.count]));
  const years = photosOverTime
    .map((m) => Number(m.month.slice(0, 4)))
    .filter((year) => year <= Number(today.slice(0, 4)));
  if (years.length === 0) return [];
  return range(Math.min(...years), Math.max(...years))
    .reverse()
    .map((year) => ({
      key: String(year),
      label: String(year),
      cells: range(1, 12).map((month) => {
        const mark = monthMark(year, month, 0);
        return { ...mark, count: counts.get(mark.key) ?? 0 };
      }),
    }));
}

// ── Gear ────────────────────────────────────────────────────────────────────

/** Filters send names as a comma-separated list, so a name can't hold one. */
const nameFilter = (key: 'camera' | 'lens', name: string) =>
  name.includes(',') ? undefined : { [key]: name };

export const cameraMarks = (
  cameras: StatsResponse['cameraDistribution'],
): Mark[] =>
  cameras.map(({ camera, count }) => ({
    key: camera,
    label: formatCameraName(camera),
    title: formatCameraName(camera),
    count,
    filter: nameFilter('camera', camera),
  }));

export const lensMarks = (lenses: StatsResponse['lensDistribution']): Mark[] =>
  lenses.map(({ lens, count }) => ({
    key: lens,
    label: lens,
    title: lens,
    count,
    filter: nameFilter('lens', lens),
  }));

/** The most used cameras, oldest first, with a square for each year. */
export function cameraYearGrid(
  usage: StatsResponse['cameraUsageOverTime'],
  today: string,
  limit: number,
): MarkRow[] {
  const byCamera = new Map<string, Map<number, number>>();
  const thisYear = Number(today.slice(0, 4));
  let first = Number.POSITIVE_INFINITY;
  let last = 0;
  for (const { month, camera, count } of usage) {
    const year = Number(month.slice(0, 4));
    if (year > thisYear) continue;
    first = Math.min(first, year);
    last = Math.max(last, year);
    const years = byCamera.get(camera) ?? new Map<number, number>();
    years.set(year, (years.get(year) ?? 0) + count);
    byCamera.set(camera, years);
  }
  const total = (years: Map<number, number>) =>
    [...years.values()].reduce((a, b) => a + b, 0);
  return [...byCamera]
    .sort((a, b) => total(b[1]) - total(a[1]))
    .slice(0, limit)
    .sort((a, b) => Math.min(...a[1].keys()) - Math.min(...b[1].keys()))
    .map(([camera, years]) => {
      const name = formatCameraName(camera);
      const filter = nameFilter('camera', camera);
      return {
        key: camera,
        label: name,
        cells: range(first, last).map((year) => ({
          key: `${camera}|${year}`,
          label: String(year),
          title: `${name}, ${year}`,
          count: years.get(year) ?? 0,
          filter: filter && { ...filter, ...dates(yearRange(year)) },
        })),
      };
    });
}

// ── Camera settings ─────────────────────────────────────────────────────────

interface Bucket {
  label: string;
  min?: number;
  max?: number;
}

const ISO_BUCKETS: Bucket[] = [
  { label: '≤100', max: 100 },
  { label: '200', min: 101, max: 200 },
  { label: '400', min: 201, max: 400 },
  { label: '800', min: 401, max: 800 },
  { label: '1600', min: 801, max: 1600 },
  { label: '3200', min: 1601, max: 3200 },
  { label: '6400', min: 3201, max: 6400 },
  { label: '>6400', min: 6401 },
];

// Apertures and focal lengths are stored to one decimal, so x.9 is the last
// value before the next bucket.
const APERTURE_BUCKETS: Bucket[] = [
  { label: '<f/2', max: 1.9 },
  { label: 'f/2', min: 2, max: 2.7 },
  { label: 'f/2.8', min: 2.8, max: 3.9 },
  { label: 'f/4', min: 4, max: 5.5 },
  { label: 'f/5.6', min: 5.6, max: 7.9 },
  { label: 'f/8', min: 8, max: 10.9 },
  { label: 'f/11', min: 11, max: 15.9 },
  { label: 'f/16+', min: 16 },
];

const FOCAL_LENGTH_BUCKETS: Bucket[] = [
  { label: '<10', max: 9.9 },
  { label: '10–18', min: 10, max: 17.9 },
  { label: '18–35', min: 18, max: 34.9 },
  { label: '35–70', min: 35, max: 69.9 },
  { label: '70–135', min: 70, max: 134.9 },
  { label: '135–300', min: 135, max: 299.9 },
  { label: '300+', min: 300 },
];

function bucketMarks(
  buckets: Bucket[],
  values: { value: number; count: number }[],
  title: (min?: number, max?: number) => string,
  filter: (min?: number, max?: number) => Partial<StatsFilters>,
): Mark[] {
  if (values.length === 0) return [];
  return buckets.map(({ label, min, max }) => ({
    key: label,
    label,
    title: title(min, max),
    count: sum(
      values.filter(
        ({ value }) =>
          (min === undefined || value >= min) &&
          (max === undefined || value <= max),
      ),
    ),
    filter: filter(min, max),
  }));
}

export const isoMarks = (data: StatsResponse['isoDistribution']): Mark[] =>
  bucketMarks(
    ISO_BUCKETS,
    data.map((d) => ({ value: d.iso, count: d.count })),
    formatIsoRange,
    (minIso, maxIso) => ({ minIso, maxIso }),
  );

export const apertureMarks = (
  data: StatsResponse['apertureDistribution'],
): Mark[] =>
  bucketMarks(
    APERTURE_BUCKETS,
    data.map((d) => ({ value: d.aperture, count: d.count })),
    formatApertureRange,
    (minAperture, maxAperture) => ({ minAperture, maxAperture }),
  );

export const focalLengthMarks = (
  data: StatsResponse['focalLengthDistribution'],
): Mark[] =>
  bucketMarks(
    FOCAL_LENGTH_BUCKETS,
    data.map((d) => ({ value: d.focalLength, count: d.count })),
    formatFocalLengthRange,
    (minFocalLength, maxFocalLength) => ({ minFocalLength, maxFocalLength }),
  );

/** Slowest speed in each bucket, as the N of 1/N seconds. */
const SHUTTER_STEPS = [8, 30, 60, 125, 250, 500, 1000, 2000];

/** "1/250" -> 250, "0.5" -> 2, "2" -> 0.5. Null if it isn't a speed. */
export function shutterDenominator(value: string): number | null {
  const [top, bottom] = value.split('/').map(Number);
  const seconds = bottom === undefined ? top : top / bottom;
  return seconds > 0 && Number.isFinite(seconds) ? 1 / seconds : null;
}

/** Slowest to fastest. The gallery can't filter by shutter speed. */
export function shutterMarks(
  data: StatsResponse['shutterSpeedDistribution'],
): Mark[] {
  const values = data.flatMap(({ shutterSpeed, count }) => {
    const speed = shutterDenominator(shutterSpeed);
    return speed === null ? [] : [{ speed, count }];
  });
  if (values.length === 0) return [];
  const within = (from: number, to: number) =>
    sum(values.filter(({ speed }) => speed >= from && speed < to));
  return [
    {
      key: 'slow',
      label: '<1/8',
      title: 'Slower than 1/8s',
      count: within(0, SHUTTER_STEPS[0]),
    },
    ...SHUTTER_STEPS.map((step, i) => {
      const next = SHUTTER_STEPS[i + 1];
      return {
        key: String(step),
        label: next ? `1/${step}` : `1/${step}+`,
        title: next ? `1/${step}s up to 1/${next}s` : `1/${step}s and faster`,
        count: within(step, next ?? Number.POSITIVE_INFINITY),
      };
    }),
  ];
}

// ── Scales ──────────────────────────────────────────────────────────────────

/** A round axis top (1, 2, 4, 5 or 10 times a power of ten) at or above max. */
export function niceMax(max: number): number {
  if (max <= 2) return 2;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 4, 5, 10].find((s) => s * power >= max) ?? 10;
  return step * power;
}

export const SHADES = 5;

/**
 * Shade from 0 (none) to SHADES (most). Square-rooted, because one huge month
 * would otherwise leave every other one looking equally empty.
 */
export function shadeOf(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.ceil(Math.sqrt(count / max) * SHADES);
}
