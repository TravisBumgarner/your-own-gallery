/**
 * Multi-pick filters (keywords, people, cameras...) travel as one
 * comma-separated string. Names can hold commas themselves ("7. Whitefish,
 * MT"), so inside a name a comma is written "\," and a backslash "\\".
 * Always go through these two; never split or join a filter by hand.
 */

export function joinList(values: Iterable<string>): string {
  return Array.from(values, (v) => v.replace(/[\\,]/g, '\\$&')).join(',');
}

export function splitList(list: string | undefined): string[] {
  const values: string[] = [];
  let current = '';
  const text = list ?? '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 1;
      current += text[i];
    } else if (text[i] === ',') {
      values.push(current);
      current = '';
    } else {
      current += text[i];
    }
  }
  values.push(current);
  return values.filter(Boolean);
}
