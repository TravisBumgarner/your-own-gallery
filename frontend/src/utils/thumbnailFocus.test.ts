import { describe, expect, it } from 'vitest';

import { thumbnailPosition } from './thumbnailFocus';

const photo = (aspectRatio: number, faceBoxes: number[][] = []) => ({
  aspectRatio,
  width: 1000 * aspectRatio,
  height: 1000,
  faceBoxes,
});

describe('thumbnailPosition', () => {
  it('leaves square photos centered', () => {
    expect(thumbnailPosition(photo(1, [[0, 0, 0.1, 0.1]]))).toBeUndefined();
  });

  it('leaves a landscape without faces centered', () => {
    expect(thumbnailPosition(photo(1.5))).toBeUndefined();
  });

  it('leans a portrait without faces toward the top', () => {
    expect(thumbnailPosition(photo(0.75))).toEqual({ top: '30%', left: '50%' });
  });

  it('slides a portrait up to a face near the top', () => {
    // Face centered at 10% down; the square shows 75% of the height.
    expect(thumbnailPosition(photo(0.75, [[0.4, 0.05, 0.2, 0.1]]))).toEqual({
      top: '0%',
      left: '50%',
    });
  });

  it('slides a landscape sideways to a face at the right edge', () => {
    expect(thumbnailPosition(photo(1.5, [[0.85, 0.3, 0.1, 0.2]]))).toEqual({
      top: '50%',
      left: '100%',
    });
  });

  it('keeps a centered face centered', () => {
    expect(thumbnailPosition(photo(1.5, [[0.45, 0.3, 0.1, 0.2]]))).toEqual({
      top: '50%',
      left: '50%',
    });
  });

  it('centers on the middle of several faces', () => {
    // Faces span 10%..50% across, middle at 30%. The square shows 2/3 of the
    // width, so it can start anywhere in the first third: (0.3 - 1/3) < 0.
    expect(
      thumbnailPosition(
        photo(1.5, [
          [0.1, 0.3, 0.1, 0.2],
          [0.4, 0.3, 0.1, 0.2],
        ]),
      ),
    ).toEqual({ top: '50%', left: '0%' });
  });
});
