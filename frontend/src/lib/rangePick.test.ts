import { describe, expect, it } from 'vitest';

import {
  extendFrom,
  indexAtOrAbove,
  inRange,
  isExact,
  type PickState,
  tapValue,
} from './rangePick';

const EMPTY: PickState = { range: {}, pending: null };

describe('tapping values', () => {
  it('the first tap picks exactly that value', () => {
    const state = tapValue(EMPTY, 800);
    expect(state.range).toEqual({ min: 800, max: 800 });
    expect(isExact(state.range)).toBe(true);
  });

  it('a second tap makes a range, whichever end was tapped first', () => {
    expect(tapValue(tapValue(EMPTY, 800), 3200).range).toEqual({
      min: 800,
      max: 3200,
    });
    expect(tapValue(tapValue(EMPTY, 3200), 800).range).toEqual({
      min: 800,
      max: 3200,
    });
  });

  it('tapping the picked value again clears it', () => {
    expect(tapValue(tapValue(EMPTY, 800), 800)).toEqual(EMPTY);
  });

  it('with a range set, a tap starts over from that value', () => {
    const range = tapValue(tapValue(EMPTY, 800), 3200);
    expect(tapValue(range, 100).range).toEqual({ min: 100, max: 100 });
  });

  it('clears an exact value that was set earlier, with nothing pending', () => {
    const reopened: PickState = {
      range: { min: 800, max: 800 },
      pending: null,
    };
    expect(tapValue(reopened, 800)).toEqual(EMPTY);
  });
});

describe('open-ended ranges', () => {
  it('extends an exact value upward or downward', () => {
    expect(extendFrom(800, 'higher').range).toEqual({ min: 800 });
    expect(extendFrom(800, 'lower').range).toEqual({ max: 800 });
  });

  it('knows which values a range covers', () => {
    expect(inRange({ min: 800 }, 1600)).toBe(true);
    expect(inRange({ min: 800 }, 400)).toBe(false);
    expect(inRange({ max: 800 }, 400)).toBe(true);
    expect(inRange({ min: 400, max: 800 }, 800)).toBe(true);
    expect(inRange({}, 800)).toBe(false);
  });
});

describe('jumping to a typed number', () => {
  it('finds the first value at or above it', () => {
    expect(indexAtOrAbove([100, 200, 400, 800], 250)).toBe(2);
    expect(indexAtOrAbove([100, 200, 400, 800], 100)).toBe(0);
  });

  it('goes to the end when the number is past every value', () => {
    expect(indexAtOrAbove([100, 200, 400, 800], 9000)).toBe(3);
  });
});
