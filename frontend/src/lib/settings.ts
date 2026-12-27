import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { DEFAULT_THEME_KEY, isThemeKey, type ThemeKey } from '../styles/theme';

const STORAGE_KEY = 'photoGallery.settings.v1';

export type FilterSectionKey =
  | 'mediaType'
  | 'aspectRatio'
  | 'orientation'
  | 'camera'
  | 'lens'
  | 'dateRange'
  | 'calendar'
  | 'iso'
  | 'aperture'
  | 'keywords'
  | 'people'
  | 'dogs';

export const FILTER_SECTIONS: { key: FilterSectionKey; label: string }[] = [
  { key: 'mediaType', label: 'Photos / videos' },
  { key: 'aspectRatio', label: 'Aspect ratio' },
  { key: 'orientation', label: 'Orientation' },
  { key: 'camera', label: 'Camera' },
  { key: 'lens', label: 'Lens' },
  { key: 'dateRange', label: 'Date range' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'iso', label: 'ISO range' },
  { key: 'aperture', label: 'Aperture range' },
  { key: 'keywords', label: 'Keywords' },
  { key: 'people', label: 'People' },
  { key: 'dogs', label: 'Dogs' },
];

export const MIN_COLUMNS = 1;
export const MAX_COLUMNS = 8;

/** Auto column count for the gallery grid, derived from viewport width. */
export function getAutoColumnCount(width: number): number {
  if (width < 960) return 3;
  if (width < 1280) return 4;
  return 5;
}

// ── Stats page: filter sections and charts ──────────────────────────────────

export type StatsFilterKey = 'mediaType' | 'date' | 'camera' | 'lens';

export const STATS_FILTERS: { key: StatsFilterKey; label: string }[] = [
  { key: 'mediaType', label: 'Photos / videos' },
  { key: 'date', label: 'Date range' },
  { key: 'camera', label: 'Camera' },
  { key: 'lens', label: 'Lens' },
];

export type StatsChartKey =
  | 'totalPhotos'
  | 'photosOverTime'
  | 'calendar'
  | 'cameraHistory'
  | 'cameras'
  | 'lenses'
  | 'focalLength'
  | 'aperture'
  | 'iso'
  | 'shutterSpeed';

export const STATS_CHARTS: { key: StatsChartKey; label: string }[] = [
  { key: 'totalPhotos', label: 'Summary' },
  { key: 'photosOverTime', label: 'Photos over time' },
  { key: 'calendar', label: 'Month by month' },
  { key: 'cameraHistory', label: 'Cameras by year' },
  { key: 'cameras', label: 'Top cameras' },
  { key: 'lenses', label: 'Top lenses' },
  { key: 'focalLength', label: 'Focal length' },
  { key: 'aperture', label: 'Aperture' },
  { key: 'iso', label: 'ISO' },
  { key: 'shutterSpeed', label: 'Shutter speed' },
];

export interface Settings {
  /** Visual theme family; light/dark still follows the system scheme. */
  themeKey: ThemeKey;
  /** Which sidebar filter section is open. Only one is open at a time. */
  expandedFilterSections: Record<FilterSectionKey, boolean>;
  /** Manual gallery column override; null means auto-size to the viewport. */
  columnCount: number | null;
  visibleStatsFilters: Record<StatsFilterKey, boolean>;
  statsFilterOrder: StatsFilterKey[];
  visibleStatsCharts: Record<StatsChartKey, boolean>;
  statsChartOrder: StatsChartKey[];
}

const STATS_FILTER_ORDER = STATS_FILTERS.map((s) => s.key);
const STATS_CHART_ORDER = STATS_CHARTS.map((s) => s.key);

/**
 * Returns a valid, complete ordering: keeps the persisted order for known keys
 * and appends any keys missing from storage (e.g. newly added ones).
 */
function repairOrderFor<T extends string>(
  order: unknown,
  defaultOrder: readonly T[],
): T[] {
  const valid = new Set<T>(defaultOrder);
  const seen = new Set<T>();
  const result: T[] = [];
  if (Array.isArray(order)) {
    for (const key of order) {
      if (valid.has(key as T) && !seen.has(key as T)) {
        seen.add(key as T);
        result.push(key as T);
      }
    }
  }
  for (const key of defaultOrder) {
    if (!seen.has(key)) result.push(key);
  }
  return result;
}

const allFalse = () =>
  Object.fromEntries(FILTER_SECTIONS.map((s) => [s.key, false])) as Record<
    FilterSectionKey,
    boolean
  >;

/**
 * The saved open/closed state, reduced to at most one open section. Settings
 * saved before sections became one-at-a-time can have several open.
 */
function onlyFirstOpen(saved: unknown): Record<FilterSectionKey, boolean> {
  const result = allFalse();
  if (!saved || typeof saved !== 'object') return result;
  const open = FILTER_SECTIONS.find(
    (section) => (saved as Record<string, unknown>)[section.key] === true,
  );
  if (open) result[open.key] = true;
  return result;
}

const allVisible = <T extends string>(keys: readonly T[]) =>
  Object.fromEntries(keys.map((k) => [k, true])) as Record<T, boolean>;

const DEFAULT_SETTINGS: Settings = {
  themeKey: DEFAULT_THEME_KEY,
  expandedFilterSections: allFalse(),
  columnCount: null,
  visibleStatsFilters: allVisible(STATS_FILTER_ORDER),
  statsFilterOrder: STATS_FILTER_ORDER,
  visibleStatsCharts: allVisible(STATS_CHART_ORDER),
  statsChartOrder: STATS_CHART_ORDER,
};

function parseStored(raw: string | null): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      themeKey: isThemeKey(parsed.themeKey)
        ? parsed.themeKey
        : DEFAULT_THEME_KEY,
      expandedFilterSections: onlyFirstOpen(parsed.expandedFilterSections),
      columnCount:
        typeof parsed.columnCount === 'number' ? parsed.columnCount : null,
      visibleStatsFilters: {
        ...DEFAULT_SETTINGS.visibleStatsFilters,
        ...(parsed.visibleStatsFilters ?? {}),
      },
      statsFilterOrder: repairOrderFor(
        parsed.statsFilterOrder,
        STATS_FILTER_ORDER,
      ),
      visibleStatsCharts: {
        ...DEFAULT_SETTINGS.visibleStatsCharts,
        ...(parsed.visibleStatsCharts ?? {}),
      },
      // An order saved before the redesign would push the new charts to the
      // bottom, so those start from the new default instead.
      statsChartOrder: repairOrderFor(
        parsed.statsChartOrder?.includes('calendar')
          ? parsed.statsChartOrder
          : undefined,
        STATS_CHART_ORDER,
      ),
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

function getServerSnapshot(): Settings {
  return DEFAULT_SETTINGS;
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

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * Subscribe to one slice of settings. Re-renders only when the selected value
 * changes (Object.is) — unlike useSettings(), which re-renders on EVERY
 * commit. Anything broadly mounted (useTheme, screens) must use this:
 * settings writes happen on hot paths like expanding a filter section, and a
 * whole-store subscription there re-renders the entire app per toggle.
 * The selector must be pure and cheap; returning a nested settings object is
 * fine (untouched slices keep their identity across commits).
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

export function setThemeKey(key: ThemeKey) {
  const prev = getSnapshot();
  commit({ ...prev, themeKey: key });
}

/** Opens a sidebar filter section, closing any other; or closes it if open. */
export function toggleFilterSectionExpanded(key: FilterSectionKey) {
  const prev = getSnapshot();
  const next = allFalse();
  if (!prev.expandedFilterSections[key]) next[key] = true;
  commit({ ...prev, expandedFilterSections: next });
}

export function setColumnCount(count: number | null) {
  const prev = getSnapshot();
  const next =
    count == null
      ? null
      : Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, Math.round(count)));
  commit({ ...prev, columnCount: next });
}

export function setStatsFilterVisible(key: StatsFilterKey, visible: boolean) {
  const prev = getSnapshot();
  commit({
    ...prev,
    visibleStatsFilters: { ...prev.visibleStatsFilters, [key]: visible },
  });
}

export function setStatsFilterOrder(order: StatsFilterKey[]) {
  const prev = getSnapshot();
  commit({
    ...prev,
    statsFilterOrder: repairOrderFor(order, STATS_FILTER_ORDER),
  });
}

export function setStatsChartVisible(key: StatsChartKey, visible: boolean) {
  const prev = getSnapshot();
  commit({
    ...prev,
    visibleStatsCharts: { ...prev.visibleStatsCharts, [key]: visible },
  });
}

export function setStatsChartOrder(order: StatsChartKey[]) {
  const prev = getSnapshot();
  commit({
    ...prev,
    statsChartOrder: repairOrderFor(order, STATS_CHART_ORDER),
  });
}
