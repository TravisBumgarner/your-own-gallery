import { filtersFromQuery, filtersToQuery } from './filters';
import type { PhotoFilters } from './types';

/**
 * Web: the filters live in the address bar, so a reload, the back button and
 * a copied link all carry them. Only the gallery's own address ("/") is read
 * or written; other screens are left alone.
 */

const GALLERY_PATH = '/';

const onGallery = () =>
  typeof window !== 'undefined' && window.location.pathname === GALLERY_PATH;

/** Known as soon as the page loads, so the first request is already filtered. */
export const initialFilters: PhotoFilters | null = onGallery()
  ? filtersFromQuery(window.location.search)
  : null;

/** The address bar is readable immediately; there is nothing to wait for. */
export const filtersKnownAtStart = true;

/** Nothing further to wait for on web. */
export async function loadStoredFilters(): Promise<PhotoFilters | null> {
  return null;
}

/**
 * Puts the filters in the address bar. `push` adds a history entry (Back
 * returns to the previous filters); `replace` rewrites the current one.
 */
export function saveFilters(
  filters: PhotoFilters,
  mode: 'push' | 'replace',
): void {
  if (!onGallery()) return;
  const query = filtersToQuery(filters);
  const current = window.location.search.replace(/^\?/, '');
  if (query === current) return;
  const url = `${GALLERY_PATH}${query ? `?${query}` : ''}${window.location.hash}`;
  // Keep the router's own history state so it still recognizes the entry.
  if (mode === 'push') window.history.pushState(window.history.state, '', url);
  else window.history.replaceState(window.history.state, '', url);
}

/** Calls back with the filters whenever Back/Forward lands on the gallery. */
export function onFiltersNavigated(
  callback: (filters: PhotoFilters) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    if (onGallery()) callback(filtersFromQuery(window.location.search));
  };
  window.addEventListener('popstate', handler);
  return () => window.removeEventListener('popstate', handler);
}
