import AsyncStorage from '@react-native-async-storage/async-storage';

import { filtersFromQuery, filtersToQuery } from './filters';
import type { PhotoFilters } from './types';

/**
 * Native: there is no address bar, so the filters are kept in device storage
 * and restored the next time the app opens. (filterPersistence.web.ts is the
 * web version, which uses the URL instead.)
 */

const STORAGE_KEY = 'photoGallery.filters.v1';

/** Not known until storage has been read; see loadStoredFilters. */
export const initialFilters: PhotoFilters | null = null;

/** Storage is asynchronous, so the first fetch waits for loadStoredFilters. */
export const filtersKnownAtStart = false;

export async function loadStoredFilters(): Promise<PhotoFilters | null> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return stored === null ? null : filtersFromQuery(stored);
  } catch {
    return null;
  }
}

export function saveFilters(
  filters: PhotoFilters,
  _mode: 'push' | 'replace',
): void {
  AsyncStorage.setItem(STORAGE_KEY, filtersToQuery(filters)).catch(() => {});
}

/** No Back/Forward through filters on native. */
export function onFiltersNavigated(
  _callback: (filters: PhotoFilters) => void,
): () => void {
  return () => {};
}
