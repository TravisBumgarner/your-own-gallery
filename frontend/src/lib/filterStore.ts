import { useSyncExternalStore } from 'react';

import {
  initialFilters,
  onFiltersNavigated,
  saveFilters,
} from './filterPersistence';
import { DEFAULT_FILTERS, filtersToQuery, normalizeFilters } from './filters';
import type { PhotoFilters } from './types';

/**
 * The gallery's current filters and sort: one value, shared by every screen
 * and panel, and kept in the address bar so it survives a reload. Change it only through setFilters/updateFilters, using
 * the rule functions in lib/filters.ts to build the next value.
 */

let current: PhotoFilters = normalizeFilters(initialFilters ?? DEFAULT_FILTERS);
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of listeners) listener();
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const sameFilters = (a: PhotoFilters, b: PhotoFilters) =>
  filtersToQuery(a) === filtersToQuery(b);

export function getFilters(): PhotoFilters {
  return current;
}

interface SetOptions {
  /**
   * `push` (default) lets Back return to the previous filters; `replace` is
   * for changes that arrive in a stream, like dragging a slider.
   */
  history?: 'push' | 'replace';
}

export function setFilters(next: PhotoFilters, options: SetOptions = {}): void {
  const normalized = normalizeFilters(next);
  if (sameFilters(normalized, current)) return;
  current = normalized;
  saveFilters(current, options.history ?? 'push');
  emit();
}

export function updateFilters(
  change: (filters: PhotoFilters) => PhotoFilters,
  options?: SetOptions,
): void {
  setFilters(change(current), options);
}

/**
 * Writes the current filters back to wherever they are saved. The gallery
 * calls this when it opens, because arriving from another screen (or from
 * login) lands on a bare address even though filters are still set.
 */
export function resaveFilters(): void {
  saveFilters(current, 'replace');
}

// Back/Forward: take the filters from the address we landed on.
onFiltersNavigated((filters) => {
  if (sameFilters(filters, current)) return;
  current = filters;
  emit();
});

export function useFilters(): PhotoFilters {
  return useSyncExternalStore(subscribe, getFilters, () => DEFAULT_FILTERS);
}
