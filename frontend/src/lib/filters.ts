import type { PhotoFilters } from './types';

/**
 * The rules for the gallery's filters, as plain functions on a PhotoFilters
 * value. Nothing here touches React, storage or the network, so it can be
 * tested on its own; lib/filterStore.ts holds the live value.
 */

export const SORT_FIELDS = [
  'dateCaptured',
  'createdAt',
  'filename',
  'iso',
  'aperture',
  'camera',
] as const;

export const DEFAULT_FILTERS: PhotoFilters = {
  sortBy: 'dateCaptured',
  sortOrder: 'desc',
};

/** Pick several; a photo must match every one (Alice AND Ben). */
export const ALL_MATCH_KEYS = ['people', 'dogs', 'keyword'] as const;
/** Pick several; a photo may match any one (Nikon OR Canon). */
export const ANY_MATCH_KEYS = ['camera', 'lens'] as const;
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
  'selectedMonths',
  'selectedDates',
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
  return (filters[key] ?? '').split(',').filter(Boolean);
}

/** Adds one pick to a multi-select filter, keeping the others. */
export function addFilterValue(
  filters: PhotoFilters,
  key: ListFilterKey,
  value: string,
): PhotoFilters {
  const values = listValues(filters, key);
  if (values.includes(value)) return filters;
  return normalizeFilters({ ...filters, [key]: [...values, value].join(',') });
}

/** Removes one pick from a multi-select filter, keeping the others. */
export function removeFilterValue(
  filters: PhotoFilters,
  key: ListFilterKey,
  value: string,
): PhotoFilters {
  const values = listValues(filters, key).filter((v) => v !== value);
  return normalizeFilters({ ...filters, [key]: values.join(',') });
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
 * it. Also drops the older month/day multi-select so the two can't disagree.
 */
export function setDateRange(
  filters: PhotoFilters,
  startDate: string | undefined,
  endDate: string | undefined,
): PhotoFilters {
  return replaceFilters(filters, {
    startDate,
    endDate,
    selectedMonths: undefined,
    selectedDates: undefined,
  });
}

/** Removes every filter and search, keeping the chosen sort. */
export function clearFilters(filters: PhotoFilters): PhotoFilters {
  return normalizeFilters({
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
  });
}

/** True when anything other than the sort is set. */
export function hasActiveFilters(filters: PhotoFilters): boolean {
  return Object.keys(normalizeFilters(filters)).some(
    (key) => key !== 'sortBy' && key !== 'sortOrder',
  );
}

/** An option that would give no photos can't be picked, unless it already is. */
export function isOptionDisabled(count: number, selected: boolean): boolean {
  return count === 0 && !selected;
}

/**
 * Filters as a URL query string (no leading "?"), for the address bar and for
 * device storage. The default sort is left out, so no filters gives "".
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

/**
 * Reads filters back from a query string. Anything unrecognized or malformed
 * is ignored, so a hand-edited or stale link still opens.
 */
export function filtersFromQuery(query: string): PhotoFilters {
  const params = new URLSearchParams(query);
  const result: PhotoFilters = {};
  for (const key of TEXT_KEYS) {
    const value = params.get(key);
    if (value) result[key] = value;
  }
  for (const key of NUMBER_KEYS) {
    const raw = params.get(key);
    const value = raw === null || raw === '' ? Number.NaN : Number(raw);
    if (Number.isFinite(value)) result[key] = value;
  }
  const mediaType = params.get('mediaType');
  if (mediaType === 'photo' || mediaType === 'video') {
    result.mediaType = mediaType;
  }
  const sortBy = params.get('sortBy');
  if (sortBy && (SORT_FIELDS as readonly string[]).includes(sortBy)) {
    result.sortBy = sortBy;
  }
  const sortOrder = params.get('sortOrder');
  if (sortOrder === 'asc' || sortOrder === 'desc') result.sortOrder = sortOrder;
  return normalizeFilters(result);
}
