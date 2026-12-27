import { describe, expect, it } from 'vitest';

import { rankMatches, type SearchCandidate } from './search';

const candidate = (
  label: string,
  count = 1,
  kind: SearchCandidate['kind'] = 'keyword',
): SearchCandidate => ({ kind, value: label, label, count });

const labels = (query: string, candidates: SearchCandidate[]) =>
  rankMatches(query, candidates).map((m) => m.label);

describe('rankMatches', () => {
  it('finds nothing for an empty query', () => {
    expect(rankMatches('  ', [candidate('Beach')])).toEqual([]);
  });

  it('ignores case and leaves out non-matches', () => {
    expect(labels('BE', [candidate('Beach'), candidate('Utah')])).toEqual([
      'Beach',
    ]);
  });

  it('orders by start of name, then start of a word, then anywhere', () => {
    expect(
      labels('be', [
        candidate('Alberto', 99),
        candidate('Jen Berret', 50),
        candidate('Belgium', 1),
      ]),
    ).toEqual(['Belgium', 'Jen Berret', 'Alberto']);
  });

  it('breaks ties by photo count', () => {
    expect(
      labels('be', [candidate('Belgium', 3), candidate('Ben Kleiner', 24)]),
    ).toEqual(['Ben Kleiner', 'Belgium']);
  });

  it('uses the best place the text appears, not the first', () => {
    const [match] = rankMatches('be', [candidate('Amber Beach')]);
    expect(match.rank).toBe(1);
    expect(match.label.slice(match.start, match.end)).toBe('Be');
  });

  it('treats punctuation as a word break', () => {
    const [match] = rankMatches('reb', [candidate('Canon EOS-REBEL')]);
    expect(match.rank).toBe(1);
  });

  it('reports where the match is, for bolding', () => {
    const [match] = rankMatches('uck', [candidate('Huckleberry Shelly')]);
    expect([match.start, match.end, match.rank]).toEqual([1, 4, 2]);
  });

  it('keeps the kind and stored value of each candidate', () => {
    const [match] = rankMatches('nik', [
      {
        kind: 'camera',
        value: 'NIKON CORPORATION NIKON Z 5',
        label: 'NIKON Z 5',
        count: 4163,
      },
    ]);
    expect(match.kind).toBe('camera');
    expect(match.value).toBe('NIKON CORPORATION NIKON Z 5');
  });
});
