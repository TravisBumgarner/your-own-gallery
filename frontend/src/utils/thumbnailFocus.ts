import type { Photo } from '../lib/types';

type Percent = `${number}%`;

/** Where a faceless portrait's square crop sits: above center, where heads are. */
const PORTRAIT_FALLBACK_TOP: Percent = '30%';
/** Closer to square than this and the crop loses too little to matter. */
const SQUARE_TOLERANCE = 0.02;

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const percent = (n: number): Percent => `${Math.round(clamp01(n) * 100)}%`;

/**
 * Where to anchor a photo inside the grid's square thumbnail so faces stay in
 * frame. The crop only slides along the photo's long side. With faces, it
 * centers on the middle of the area they cover; a portrait without faces
 * leans toward the top; anything else stays centered (undefined).
 *
 * The values follow CSS object-position: 0% pins the photo's start edge to
 * the frame, 100% its end edge.
 */
export function thumbnailPosition(
  photo: Pick<Photo, 'aspectRatio' | 'width' | 'height' | 'faceBoxes'>,
): { top: Percent; left: Percent } | undefined {
  const aspect =
    photo.aspectRatio ??
    (photo.width && photo.height ? photo.width / photo.height : 1);
  if (!aspect || Math.abs(aspect - 1) <= SQUARE_TOLERANCE) return undefined;

  const boxes = photo.faceBoxes ?? [];
  if (boxes.length === 0) {
    return aspect < 1 ? { top: PORTRAIT_FALLBACK_TOP, left: '50%' } : undefined;
  }

  const left = Math.min(...boxes.map(([x]) => x));
  const right = Math.max(...boxes.map(([x, , w]) => x + w));
  const top = Math.min(...boxes.map(([, y]) => y));
  const bottom = Math.max(...boxes.map(([, y, , h]) => y + h));
  const focusX = (left + right) / 2;
  const focusY = (top + bottom) / 2;

  if (aspect > 1) {
    // Landscape: the square shows 1/aspect of the width.
    const visible = 1 / aspect;
    return {
      top: '50%',
      left: percent((focusX - visible / 2) / (1 - visible)),
    };
  }
  // Portrait: the square shows `aspect` of the height.
  return { top: percent((focusY - aspect / 2) / (1 - aspect)), left: '50%' };
}
