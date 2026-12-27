import type { Catalog } from '../../lib/catalog';
import { isOptionDisabled } from '../../lib/filters';
import type { FilterCounts, PhotoFilters } from '../../lib/types';

/** Which screen the bottom sheet is showing. */
export type SheetView =
  /** Text search: its own screen, separate from the filters. */
  | 'search'
  /** The list of filters. */
  | 'find'
  | 'people'
  | 'keyword'
  | 'camera'
  | 'lens'
  | 'dates'
  | 'iso'
  | 'aperture'
  | 'focalLength'
  | 'folders';

/** What every sheet screen needs: the filters, the numbers, and a way to change them. */
export interface SheetData {
  filters: PhotoFilters;
  /** Null until the first counts reply; options then show no number. */
  counts: FilterCounts | null;
  /** The counts are for the previous filters; new ones are on their way. */
  countsStale: boolean;
  catalog: Catalog;
  apply: (
    next: PhotoFilters,
    options?: { history?: 'push' | 'replace' },
  ) => void;
  /**
   * Like `apply`, but works from the filters as they are at that moment.
   * For changes that land after a delay, when `filters` may be out of date.
   */
  update: (
    change: (current: PhotoFilters) => PhotoFilters,
    options?: { history?: 'push' | 'replace' },
  ) => void;
}

/**
 * The number and enabled state for one option. Before counts arrive nothing
 * is disabled; after, an option that would give no photos is, unless it is
 * already picked (so it can still be turned off). Stale counts disable
 * nothing, since the option may have photos under the new filters.
 */
export function optionState(
  counts: Record<string, number> | undefined,
  value: string,
  selected: boolean,
  stale: boolean,
): { count: number | undefined; disabled: boolean } {
  if (!counts) return { count: undefined, disabled: false };
  const count = counts[value] ?? 0;
  return { count, disabled: !stale && isOptionDisabled(count, selected) };
}
