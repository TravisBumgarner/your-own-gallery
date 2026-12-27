import type { Photo } from './types';

export function isVideo(photo: Photo): boolean {
  return photo.mimeType?.startsWith('video/') ?? false;
}

/** 75 → "1:15", 3675 → "1:01:15". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return '';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
