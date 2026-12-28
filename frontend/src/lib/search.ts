/**
 * Ranking for the search box: which people, dogs, keywords and cameras match
 * what was typed, best first. Plain functions, no React.
 */

export type SearchKind = 'person' | 'dog' | 'keyword' | 'camera';

export interface SearchCandidate {
  kind: SearchKind;
  /** The stored value, used as the filter. */
  value: string;
  /** What to show and match against (a camera's cleaned-up name, say). */
  label: string;
  /** Photos in the whole library; breaks ties between equal matches. */
  count: number;
}

export interface SearchMatch extends SearchCandidate {
  /** Where the typed text sits in `label`, for bolding it. */
  start: number;
  end: number;
  /** 0: starts the name. 1: starts a later word. 2: inside a word. */
  rank: 0 | 1 | 2;
}

const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);

/**
 * Candidates containing the query, ordered by where it matches (start of the
 * name, then start of a word, then anywhere), then by photo count.
 */
export function rankMatches(
  query: string,
  candidates: SearchCandidate[],
): SearchMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const matches: SearchMatch[] = [];
  for (const candidate of candidates) {
    const haystack = candidate.label.toLowerCase();
    let best: { start: number; rank: 0 | 1 | 2 } | null = null;
    // A later occurrence can be better: "be" in "Amber Beach" is mid-word
    // first, then starts a word.
    for (
      let at = haystack.indexOf(needle);
      at !== -1;
      at = haystack.indexOf(needle, at + 1)
    ) {
      const rank = at === 0 ? 0 : isWordChar(haystack[at - 1]) ? 2 : 1;
      if (!best || rank < best.rank) best = { start: at, rank };
      if (rank === 0) break;
    }
    if (best) {
      matches.push({
        ...candidate,
        start: best.start,
        end: best.start + needle.length,
        rank: best.rank,
      });
    }
  }

  return matches.sort(
    (a, b) =>
      a.rank - b.rank || b.count - a.count || a.label.localeCompare(b.label),
  );
}
