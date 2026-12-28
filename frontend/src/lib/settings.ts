import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'photoGallery.settings.v1';

export const MIN_COLUMNS = 1;
export const MAX_COLUMNS = 8;

/** Auto column count for the gallery grid, derived from viewport width. */
export function getAutoColumnCount(width: number): number {
  if (width < 960) return 3;
  if (width < 1280) return 4;
  return 5;
}

export interface Settings {
  /** Manual gallery column override; null means auto-size to the viewport. */
  columnCount: number | null;
}

const DEFAULT_SETTINGS: Settings = {
  columnCount: null,
};

function parseStored(raw: string | null): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      columnCount:
        typeof parsed.columnCount === 'number' ? parsed.columnCount : null,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function load(): Settings {
  // The pages are also built ahead of time, where there is no browser.
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    return parseStored(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // Storage can be blocked by the browser's privacy settings.
    return DEFAULT_SETTINGS;
  }
}

let cached: Settings = load();
const listeners = new Set<() => void>();

function getSnapshot(): Settings {
  return cached;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/**
 * Subscribe to one slice of settings. Re-renders only when the selected value
 * changes (Object.is), so the selector must be pure and cheap.
 */
export function useSetting<T>(selector: (s: Settings) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(cached),
    () => selector(DEFAULT_SETTINGS),
  );
}

function commit(next: Settings) {
  cached = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Not saved, but it still applies until the page is closed.
  }
  for (const l of listeners) l();
}

export function setColumnCount(count: number | null) {
  const prev = getSnapshot();
  const next =
    count == null
      ? null
      : Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, Math.round(count)));
  commit({ ...prev, columnCount: next });
}
