import { joinList, splitList } from 'shared/list';
import {
  ASPECT_RATIO_OPTIONS,
  ORIENTATION_OPTIONS,
  type Orientation,
} from 'shared/types';

import { daysInMonth, parseDay } from '../utils/calendar';
import type { PhotoFilters } from './types';

/**
 * The rules for the gallery's filters, as plain functions on a PhotoFilters
 * value. Nothing here touches React, storage or the network, so it can be
 * tested on its own; lib/filterStore.ts holds the live value.
 */

/** What photos can be sorted by, in menu order. */
export const SORT_OPTIONS = [
  { value: 'dateCaptured', label: 'Date taken' },
  { value: 'createdAt', label: 'Date added' },
  { value: 'filename', label: 'File name' },
  { value: 'iso', label: 'ISO' },
  { value: 'aperture', label: 'Aperture' },
  { value: 'camera', label: 'Camera' },
] as const;

export const ORIENTATION_LABELS: Record<Orientation, string> = {
  landscape: 'Landscape',
  portrait: 'Portrait',
  square: 'Square',
};

export const DEFAULT_FILTERS: PhotoFilters = {
  sortBy: 'dateCaptured',
  sortOrder: 'desc',
};

/** Pick several; a photo must match every one (Alice AND Ben). */
const ALL_MATCH_KEYS = ['people', 'dogs', 'keyword'] as const;
/** Pick several; a photo may match any one (Nikon OR Canon). */
const ANY_MATCH_KEYS = ['camera', 'lens'] as const;
const LIST_KEYS = [...ALL_MATCH_KEYS, ...ANY_MATCH_KEYS] as const;
export type ListFilterKey = (typeof LIST_KEYS)[number];

const TEXT_KEYS = [
  'search',
  'filename',
  'contentSearch',
  ...LIST_KEYS,
  'folder',
  'startDate',
  'endDate',
  'aspectRatio',
  'orientation',
] as const;
const NUMBER_KEYS = [
  'minIso',
  'maxIso',
  'minAperture',
  'maxAperture',
  'minFocalLength',
  'maxFocalLength',
] as const;

/** Drops empty values and fills in the default sort, so equal filters compare equal. */
export function normalizeFilters(filters: PhotoFilters): PhotoFilters {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries({
    ...DEFAULT_FILTERS,
    ...filters,
  })) {
    if (value !== undefined && value !== null && value !== '') {
      result[key] = value;
    }
  }
  if (!result.sortBy) result.sortBy = DEFAULT_FILTERS.sortBy;
  if (!result.sortOrder) result.sortOrder = DEFAULT_FILTERS.sortOrder;
  return result as PhotoFilters;
}

/** The picks in a multi-select filter. */
export function listValues(
  filters: PhotoFilters,
  key: ListFilterKey,
): string[] {
  return splitList(filters[key]);
}

/** Adds one pick to a multi-select filter, keeping the others. */
export function addFilterValue(
  filters: PhotoFilters,
  key: ListFilterKey,
  value: string,
): PhotoFilters {
  const values = listValues(filters, key);
  if (values.includes(value)) return filters;
  return normalizeFilters({ ...filters, [key]: joinList([...values, value]) });
}

/** Removes one pick from a multi-select filter, keeping the others. */
export function removeFilterValue(
  filters: PhotoFilters,
  key: ListFilterKey,
  value: string,
): PhotoFilters {
  const values = listValues(filters, key).filter((v) => v !== value);
  return normalizeFilters({ ...filters, [key]: joinList(values) });
}

export function toggleFilterValue(
  filters: PhotoFilters,
  key: ListFilterKey,
  value: string,
): PhotoFilters {
  return listValues(filters, key).includes(value)
    ? removeFilterValue(filters, key, value)
    : addFilterValue(filters, key, value);
}

/**
 * Sets filters outright: each key in `changes` replaces whatever was there,
 * and an undefined or empty value removes that filter. This is how every
 * single-value filter (type, orientation, folder, sort...) changes.
 */
export function replaceFilters(
  filters: PhotoFilters,
  changes: Partial<PhotoFilters>,
): PhotoFilters {
  return normalizeFilters({ ...filters, ...changes });
}

/**
 * The one date filter. A year, a whole month and an exact range all go
 * through here as a first and last day ("YYYY-MM-DD"); both undefined clears
 * it.
 */
export function setDateRange(
  filters: PhotoFilters,
  startDate: string | undefined,
  endDate: string | undefined,
): PhotoFilters {
  return replaceFilters(filters, { startDate, endDate });
}

/** Removes every filter and search, keeping the chosen sort. */
export function clearFilters(filters: PhotoFilters): PhotoFilters {
  return normalizeFilters({
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
  });
}

/** The rows of the Filters screen, and the filters each one holds. */
const FILTER_ROWS: (keyof PhotoFilters)[][] = [
  ['people'],
  ['dogs'],
  ['keyword'],
  ['startDate', 'endDate'],
  ['mediaType'],
  ['orientation', 'aspectRatio'],
  ['camera'],
  ['lens'],
  [
    'minIso',
    'maxIso',
    'minAperture',
    'maxAperture',
    'minFocalLength',
    'maxFocalLength',
  ],
];

/** How many rows of the Filters screen have something chosen. */
export function countFilterRows(filters: PhotoFilters): number {
  const set = normalizeFilters(filters);
  return FILTER_ROWS.filter((row) => row.some((key) => set[key] !== undefined))
    .length;
}

/** Empties the Filters screen, keeping the search, folder and sort. */
export function clearFilterRows(filters: PhotoFilters): PhotoFilters {
  const next = { ...filters };
  for (const key of FILTER_ROWS.flat()) delete next[key];
  return normalizeFilters(next);
}

/** An option that would give no photos can't be picked, unless it already is. */
export function isOptionDisabled(count: number, selected: boolean): boolean {
  return count === 0 && !selected;
}

/**
 * Filters as a URL query string (no leading "?"), for the address bar.
 * The default sort is left out, so no filters gives "".
 */
export function filtersToQuery(filters: PhotoFilters): string {
  const normalized = normalizeFilters(filters);
  const params = new URLSearchParams();
  for (const key of [...TEXT_KEYS, 'mediaType', ...NUMBER_KEYS] as const) {
    const value = normalized[key];
    if (value !== undefined) params.set(key, String(value));
  }
  if (normalized.sortBy !== DEFAULT_FILTERS.sortBy) {
    params.set('sortBy', String(normalized.sortBy));
  }
  if (normalized.sortOrder !== DEFAULT_FILTERS.sortOrder) {
    params.set('sortOrder', String(normalized.sortOrder));
  }
  return params.toString();
}

const isDay = (value: string) => {
  const day = /^\d{4}-\d\d-\d\d$/.test(value) ? parseDay(value) : null;
  return day !== null && day.day <= daysInMonth(day.year, day.month);
};

/** Lists where only certain values make sense. */
const LIST_OPTIONS: Partial<Record<string, readonly string[]>> = {
  orientation: ORIENTATION_OPTIONS,
  aspectRatio: ASPECT_RATIO_OPTIONS,
};

/** A text filter's value from a link, or '' if there is nothing usable in it. */
function textFromLink(key: (typeof TEXT_KEYS)[number], value: string): string {
  if (key === 'startDate' || key === 'endDate')
    return isDay(value) ? value : '';
  const options = LIST_OPTIONS[key];
  if (options) {
    return joinList(splitList(value).filter((v) => options.includes(v)));
  }
  if ((LIST_KEYS as readonly string[]).includes(key)) {
    return joinList(splitList(value).filter((v) => v.trim()));
  }
  return value.trim() ? value : '';
}

/**
 * Reads filters back from a query string. Anything unrecognized or malformed
 * is ignored, so a hand-edited or stale link still opens.
 */
export function filtersFromQuery(query: string): PhotoFilters {
  const params = new URLSearchParams(query);
  const result: PhotoFilters = {};
  for (const key of TEXT_KEYS) {
    const value = textFromLink(key, params.get(key) ?? '');
    if (value) result[key] = value;
  }
  for (const key of NUMBER_KEYS) {
    const raw = params.get(key);
    const value = !raw?.trim() ? Number.NaN : Number(raw);
    if (Number.isFinite(value)) result[key] = value;
  }
  const mediaType = params.get('mediaType');
  if (mediaType === 'photo' || mediaType === 'video') {
    result.mediaType = mediaType;
  }
  const sortBy = params.get('sortBy');
  if (sortBy && SORT_OPTIONS.some((o) => o.value === sortBy)) {
    result.sortBy = sortBy;
  }
  const sortOrder = params.get('sortOrder');
  if (sortOrder === 'asc' || sortOrder === 'desc') result.sortOrder = sortOrder;
  return normalizeFilters(result);
}
