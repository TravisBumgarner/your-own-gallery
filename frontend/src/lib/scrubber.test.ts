import { describe, expect, it } from 'vitest';

import {
  fractionOfSection,
  scrubLabel,
  sectionAtFraction,
  sectionOffset,
  yearTicks,
} from './scrubber';

// 100 photos: newest first.
const SECTIONS = [
  { key: '2026-12', count: 10 },
  { key: '2026-06', count: 30 },
  { key: '2025-03', count: 40 },
  { key: '2019-05', count: 15 },
  { key: '__unknown__', count: 5 },
];

describe('scrubber maths', () => {
  it('places sections by how many photos come before them', () => {
    expect(sectionOffset(SECTIONS, 0)).toBe(0);
    expect(sectionOffset(SECTIONS, 2)).toBe(40);
    expect(fractionOfSection(SECTIONS, 2)).toBe(0.4);
    expect(fractionOfSection(SECTIONS, 4)).toBe(0.95);
  });

  it('finds the section at a position', () => {
    expect(sectionAtFraction(SECTIONS, 0)).toBe(0);
    expect(sectionAtFraction(SECTIONS, 0.09)).toBe(0);
    expect(sectionAtFraction(SECTIONS, 0.1)).toBe(1);
    expect(sectionAtFraction(SECTIONS, 0.5)).toBe(2);
    expect(sectionAtFraction(SECTIONS, 0.9)).toBe(3);
    expect(sectionAtFraction(SECTIONS, 1)).toBe(4);
  });

  it('clamps positions off either end', () => {
    expect(sectionAtFraction(SECTIONS, -1)).toBe(0);
    expect(sectionAtFraction(SECTIONS, 5)).toBe(4);
  });

  it('copes with an empty library', () => {
    expect(sectionAtFraction([], 0.5)).toBe(-1);
    expect(fractionOfSection([], 0)).toBe(0);
    expect(yearTicks([])).toEqual([]);
  });

  it('marks each year once, at its first photo', () => {
    expect(yearTicks(SECTIONS)).toEqual([
      { year: '2026', fraction: 0 },
      { year: '2025', fraction: 0.4 },
      { year: '2019', fraction: 0.8 },
    ]);
  });

  it('labels the handle', () => {
    expect(scrubLabel('2026-12', false)).toBe('2026');
    expect(scrubLabel('2026-12', true)).toBe('December 2026');
    expect(scrubLabel('__unknown__', true)).toBe('No date');
  });
});
