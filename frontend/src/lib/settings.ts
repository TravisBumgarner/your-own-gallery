import AsyncStorage from '@react-native-async-storage/async-storage';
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

// `cached` is the synchronously-readable snapshot. It starts as defaults and is
// replaced once hydrateSettings() resolves the AsyncStorage read — AsyncStorage
// is async but useSyncExternalStore needs a sync getSnapshot, so we hydrate once
// at startup and keep this updated on every commit.
let cached: Settings = DEFAULT_SETTINGS;
let hydrated = false;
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

/** Load persisted settings from storage into the sync cache. Fired once at
 *  module load; safe to await elsewhere if a caller needs them ready. */
export async function hydrateSettings(): Promise<void> {
  if (hydrated) return;
  try {
    cached = parseStored(await AsyncStorage.getItem(STORAGE_KEY));
  } catch {
    cached = DEFAULT_SETTINGS;
  }
  hydrated = true;
  for (const l of listeners) l();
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
  // Fire-and-forget: the in-memory snapshot is already updated, so the UI
  // reflects the change immediately; persistence catches up asynchronously.
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  for (const l of listeners) l();
}

// Kick off hydration at import. Components re-render via the subscription when
// it resolves; nothing blocks on it.
void hydrateSettings();

export function setColumnCount(count: number | null) {
  const prev = getSnapshot();
  const next =
    count == null
      ? null
      : Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, Math.round(count)));
  commit({ ...prev, columnCount: next });
}
