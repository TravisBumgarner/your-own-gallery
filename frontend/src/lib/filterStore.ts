import { useSyncExternalStore } from 'react';

import {
  filtersKnownAtStart,
  initialFilters,
  loadStoredFilters,
  onFiltersNavigated,
  saveFilters,
} from './filterPersistence';
import { DEFAULT_FILTERS, filtersToQuery, normalizeFilters } from './filters';
import type { PhotoFilters } from './types';

/**
 * The gallery's current filters and sort: one value, shared by every screen
 * and panel, and saved so it survives a reload (the URL on web, device
 * storage on native). Change it only through setFilters/updateFilters, using
 * the rule functions in lib/filters.ts to build the next value.
 */

let current: PhotoFilters = normalizeFilters(initialFilters ?? DEFAULT_FILTERS);
// False only on native, until the saved filters have been read from storage.
let ready = filtersKnownAtStart;
// Set by any change, so filters that finish loading late can't undo it.
let changed = false;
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
  changed = true;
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

// Back/Forward on web: take the filters from the address we landed on.
onFiltersNavigated((filters) => {
  if (sameFilters(filters, current)) return;
  current = filters;
  emit();
});

// Native: pick up the filters saved last time the app was open.
if (!ready) {
  loadStoredFilters().then((stored) => {
    if (stored && !changed) current = stored;
    ready = true;
    emit();
  });
}

export function useFilters(): PhotoFilters {
  return useSyncExternalStore(subscribe, getFilters, () => DEFAULT_FILTERS);
}

/** False while saved filters are still loading; wait before the first fetch. */
export function useFiltersReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => ready,
    () => true,
  );
}
