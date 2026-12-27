/**
 * Picking one value or a range from a list of values, by tapping: the rule
 * the ISO, aperture and focal length lists share. Plain functions, no React.
 */

export interface PickedRange {
  /** Undefined means no lower limit. */
  min?: number;
  /** Undefined means no upper limit. */
  max?: number;
}

export interface PickState {
  range: PickedRange;
  /** The value just tapped, if the next tap should stretch it into a range. */
  pending: number | null;
}

/** True when the range is one exact value. */
export function isExact(range: PickedRange): boolean {
  return range.min !== undefined && range.min === range.max;
}

/** True when a value falls inside the range (open ends included). */
export function inRange(range: PickedRange, value: number): boolean {
  if (range.min === undefined && range.max === undefined) return false;
  return (
    (range.min === undefined || value >= range.min) &&
    (range.max === undefined || value <= range.max)
  );
}

/**
 * What a tap on a value does:
 * - the first tap picks exactly that value;
 * - a second tap on a different value makes a range between the two, in
 *   either order;
 * - tapping the one picked value again clears it;
 * - with a range already set, a tap starts over from that value.
 */
export function tapValue(state: PickState, value: number): PickState {
  const { range, pending } = state;
  if (pending !== null && pending !== value) {
    return {
      range: { min: Math.min(pending, value), max: Math.max(pending, value) },
      pending: null,
    };
  }
  if (isExact(range) && range.min === value) {
    return { range: {}, pending: null };
  }
  return { range: { min: value, max: value }, pending: value };
}

/** Opens one end of an exact value: "800 and higher" or "800 and lower". */
export function extendFrom(
  value: number,
  direction: 'higher' | 'lower',
): PickState {
  return {
    range: direction === 'higher' ? { min: value } : { max: value },
    pending: null,
  };
}

/** Index of the first value at or above a typed number, for jumping to it. */
export function indexAtOrAbove(values: number[], typed: number): number {
  const index = values.findIndex((value) => value >= typed);
  return index === -1 ? values.length - 1 : index;
}
