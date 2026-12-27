import { useEffect, useState } from 'react';

import { apiFetch } from './api';
import { filtersToQuery } from './filters';
import type { FilterCounts, PhotoFilters } from './types';

/**
 * How many photos each filter option would give under the current filters,
 * from /api/photos/counts. Refetches when the filters change and drops any
 * reply that arrives after a newer request. While a refetch is in flight the
 * previous counts stay, so numbers update in place instead of blanking, and
 * `stale` is true.
 *
 * `enabled` lets a closed panel skip the request entirely.
 */
export function useFilterCounts(
  filters: PhotoFilters,
  enabled: boolean,
): { counts: FilterCounts | null; stale: boolean; failed: boolean } {
  const [reply, setReply] = useState<{
    query: string;
    counts: FilterCounts;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  // Sort and AI search only reorder results, so they don't affect counts.
  const query = filtersToQuery({
    ...filters,
    sortBy: undefined,
    sortOrder: undefined,
    contentSearch: undefined,
  });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    apiFetch(`/api/photos/counts${query ? `?${query}` : ''}`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data: FilterCounts) => {
        setReply({ query, counts: data });
        setFailed(false);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setFailed(true);
      });
    return () => controller.abort();
  }, [query, enabled]);

  return {
    counts: reply?.counts ?? null,
    stale: reply !== null && reply.query !== query,
    failed,
  };
}
