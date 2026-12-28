import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { apiFetch } from './api';

/**
 * Everything the filter panels list: people, dogs, cameras, lenses, keywords,
 * folders and the days that have photos. The library only changes when new
 * photos are published, so one copy is shared between panels, and fetched
 * again only once it is a few minutes old.
 */

export interface LabelCount {
  label: string;
  /** Photos this person or dog is in. */
  count: number;
}

export interface Catalog {
  people: LabelCount[];
  dogs: LabelCount[];
  cameras: string[];
  cameraCounts: Record<string, number>;
  lenses: string[];
  lensCounts: Record<string, number>;
  keywords: string[];
  keywordCounts: Record<string, number>;
  folders: string[];
  /** Days with photos, "YYYY-MM-DD", newest first. */
  dates: string[];
  isoValues: number[];
  apertureValues: number[];
  focalLengthValues: number[];
}

const MAX_AGE_MS = 5 * 60 * 1000;

let cached: Catalog | null = null;
let loadedAt = 0;
let inflight: Promise<Catalog> | null = null;

async function getJson(path: string) {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

const finiteNumbers = (values: unknown): number[] =>
  Array.isArray(values)
    ? values.filter((v): v is number => Number.isFinite(v))
    : [];

async function fetchCatalog(): Promise<Catalog> {
  const [people, dogs, meta] = await Promise.all([
    getJson('/api/people/labels'),
    getJson('/api/dogs/labels'),
    getJson('/api/photos/meta'),
  ]);
  return {
    people: (people.labels ?? []).map(
      (r: { personLabel: string; photoCount: number }) => ({
        label: r.personLabel,
        count: r.photoCount,
      }),
    ),
    dogs: (dogs.labels ?? []).map(
      (r: { dogLabel: string; photoCount: number }) => ({
        label: r.dogLabel,
        count: r.photoCount,
      }),
    ),
    cameras: meta.cameras ?? [],
    cameraCounts: meta.cameraCounts ?? {},
    lenses: meta.lenses ?? [],
    lensCounts: meta.lensCounts ?? {},
    keywords: meta.keywords ?? [],
    keywordCounts: meta.keywordCounts ?? {},
    folders: meta.folders ?? [],
    dates: meta.dates ?? [],
    isoValues: finiteNumbers(meta.isoValues),
    apertureValues: finiteNumbers(meta.apertureValues),
    focalLengthValues: finiteNumbers(meta.focalLengthValues),
  };
}

/** The catalog: the shared copy, or a new one if that is missing or old. */
function loadCatalog(): Promise<Catalog> {
  if (cached && Date.now() - loadedAt < MAX_AGE_MS) {
    return Promise.resolve(cached);
  }
  if (!inflight) {
    const request = fetchCatalog().then(
      (catalog) => {
        // Cleared while loading (logged out): don't bring it back.
        if (inflight === request) {
          cached = catalog;
          loadedAt = Date.now();
          inflight = null;
        }
        return catalog;
      },
      (error) => {
        // Don't cache a failure: the next panel to open tries again.
        if (inflight === request) inflight = null;
        throw error;
      },
    );
    inflight = request;
  }
  return inflight;
}

/** Forget the catalog, e.g. after logging out. */
export function clearCatalog(): void {
  cached = null;
  inflight = null;
}

export interface CatalogState {
  catalog: Catalog | null;
  status: 'loading' | 'ready' | 'failed';
  /** Try loading again after a failure. */
  retry: () => void;
}

/** The catalog along with whether it is loading, ready or failed to load. */
export function useCatalogState(): CatalogState {
  const [catalog, setCatalog] = useState<Catalog | null>(cached);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the load on retry
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      setFailed(false);
      loadCatalog().then(
        (loaded) => {
          if (!cancelled) setCatalog(loaded);
        },
        () => {
          if (!cancelled) setFailed(true);
        },
      );
    };
    load();
    // An installed app can stay open for days; check again on return to it.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => {
      cancelled = true;
      appState.remove();
    };
  }, [attempt]);
  return {
    catalog,
    status: catalog ? 'ready' : failed ? 'failed' : 'loading',
    retry: () => setAttempt((n) => n + 1),
  };
}
