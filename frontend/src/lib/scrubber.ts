import { formatMonthLong } from '../utils/format';

/**
 * Maths for the date scrubber. Its position is a fraction (0 = first photo,
 * 1 = last) worked out from how many photos each month holds, not from which
 * rows happen to be loaded. Plain functions, no React.
 */

export interface ScrubSection {
  /** "YYYY-MM", or "__unknown__" for photos with no date. */
  key: string;
  count: number;
}

const totalOf = (sections: ScrubSection[]) =>
  sections.reduce((sum, s) => sum + s.count, 0);

/** How many photos come before a section: its row offset in the full list. */
export function sectionOffset(sections: ScrubSection[], index: number): number {
  let offset = 0;
  for (let i = 0; i < index && i < sections.length; i++) {
    offset += sections[i].count;
  }
  return offset;
}

/** Where a section starts, as a fraction of the whole library. */
export function fractionOfSection(
  sections: ScrubSection[],
  index: number,
): number {
  const total = totalOf(sections);
  return total === 0 ? 0 : sectionOffset(sections, index) / total;
}

/** The section holding the photo at a fraction of the way through. */
export function sectionAtFraction(
  sections: ScrubSection[],
  fraction: number,
): number {
  const total = totalOf(sections);
  if (total === 0 || sections.length === 0) return -1;
  const target = Math.max(0, Math.min(1, fraction)) * total;
  let passed = 0;
  for (let i = 0; i < sections.length; i++) {
    passed += sections[i].count;
    if (target < passed) return i;
  }
  return sections.length - 1;
}

/** One marker per year, placed where that year's first photo falls. */
export function yearTicks(
  sections: ScrubSection[],
): { year: string; fraction: number }[] {
  const ticks: { year: string; fraction: number }[] = [];
  const total = totalOf(sections);
  if (total === 0) return ticks;
  let passed = 0;
  let lastYear = '';
  for (const section of sections) {
    const year = section.key.slice(0, 4);
    if (/^\d{4}$/.test(year) && year !== lastYear) {
      ticks.push({ year, fraction: passed / total });
      lastYear = year;
    }
    passed += section.count;
  }
  return ticks;
}

/** The handle's text: just the year at rest, month and year while dragging. */
export function scrubLabel(key: string, detailed: boolean): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return 'No date';
  if (!detailed) return key.slice(0, 4);
  const [year, month] = key.split('-').map(Number);
  return formatMonthLong(year, month);
}
