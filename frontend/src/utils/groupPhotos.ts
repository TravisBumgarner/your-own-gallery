import type { Photo } from '../lib/types';
import { formatCameraName } from './format';

export interface PhotoSection {
  key: string;
  label: string;
  photos: Photo[];
}

export function getGroupKey(photo: Photo, sortBy: string): string {
  switch (sortBy) {
    case 'iso':
      return photo.iso != null ? String(photo.iso) : '__unknown__';
    case 'aperture':
      return photo.aperture != null ? String(photo.aperture) : '__unknown__';
    case 'dateCaptured':
      return photo.dateCaptured
        ? photo.dateCaptured.substring(0, 7)
        : '__unknown__';
    case 'createdAt':
      return photo.createdAt ? photo.createdAt.substring(0, 7) : '__unknown__';
    case 'camera':
      return photo.camera ?? '__unknown__';
    case 'filename':
      return photo.filename ? photo.filename[0].toUpperCase() : '__unknown__';
    default:
      return '__unknown__';
  }
}

function getGroupLabel(key: string, sortBy: string): string {
  if (key === '__unknown__') return 'Unknown';
  switch (sortBy) {
    case 'iso':
      return `ISO ${key}`;
    case 'aperture':
      return `f/${key}`;
    case 'dateCaptured':
    case 'createdAt': {
      const [year, month] = key.split('-');
      const monthName = new Date(
        Number(year),
        Number(month) - 1,
      ).toLocaleString('default', { month: 'long' });
      return `${monthName} ${year}`;
    }
    case 'camera':
      return formatCameraName(key);
    case 'filename':
    default:
      return key;
  }
}

/**
 * Convert a raw group key from /photos/sections into the same string form
 * getGroupKey produces, so server section metadata and client-side grouping
 * agree (both sides ultimately stringify the same JSON values).
 */
export function normalizeSectionKey(raw: string | number | null): string {
  return raw === null ? '__unknown__' : String(raw);
}

/** Group a flat photo array into sections based on the current sort field. */
export function groupPhotosBySort(
  photos: Photo[],
  sortBy: string,
): PhotoSection[] {
  const sections: PhotoSection[] = [];
  const sectionMap = new Map<string, PhotoSection>();

  for (const photo of photos) {
    const key = getGroupKey(photo, sortBy);
    let section = sectionMap.get(key);
    if (!section) {
      section = { key, label: getGroupLabel(key, sortBy), photos: [] };
      sectionMap.set(key, section);
      sections.push(section);
    }
    section.photos.push(photo);
  }

  return sections;
}
