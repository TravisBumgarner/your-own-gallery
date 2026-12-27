import type { photos } from './db/schema.js';

// DB-level types (Date objects for timestamp columns)
export type Photo = typeof photos.$inferSelect;
export type PhotoInsert = typeof photos.$inferInsert;

// API-level type: dates are serialized to strings over JSON
export type ApiPhoto = Omit<
  Photo,
  'dateCaptured' | 'createdAt' | 'updatedAt'
> & {
  dateCaptured: string | null;
  createdAt: string;
  updatedAt: string;
  /**
   * Detected faces as [x, y, width, height], each 0..1 of the photo's size
   * from its top-left corner. Only sent by the photo list.
   */
  faceBoxes?: number[][];
};

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface PhotosResponse {
  photos: ApiPhoto[];
  pagination: Pagination;
}

// One group in the current sort order, as returned by /photos/sections.
// `key` is the raw group value (month string, ISO number, camera name, …);
// null when the sort column is null for that group.
export interface PhotoSectionMeta {
  key: string | number | null;
  count: number;
}

export interface SectionsResponse {
  sections: PhotoSectionMeta[];
}

export interface PhotoFilters {
  search?: string;
  /** Matches file names only, unlike `search`. */
  filename?: string;
  contentSearch?: string;
  camera?: string;
  lens?: string;
  minIso?: number;
  maxIso?: number;
  minAperture?: number;
  maxAperture?: number;
  /** Focal length in mm. */
  minFocalLength?: number;
  maxFocalLength?: number;
  startDate?: string;
  endDate?: string;
  selectedMonths?: string;
  selectedDates?: string;
  aspectRatio?: string;
  orientation?: string;
  mediaType?: 'photo' | 'video';
  keyword?: string;
  folder?: string;
  people?: string;
  dogs?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface StatsFilters {
  camera?: string;
  lens?: string;
  minIso?: number;
  maxIso?: number;
  minAperture?: number;
  maxAperture?: number;
  minFocalLength?: number;
  maxFocalLength?: number;
  startDate?: string;
  endDate?: string;
  mediaType?: 'photo' | 'video';
  keyword?: string;
  folder?: string;
}

export interface StatsResponse {
  totalPhotos: number;
  photosOverTime: { month: string; count: number }[];
  cameraDistribution: { camera: string; count: number }[];
  lensDistribution: { lens: string; count: number }[];
  focalLengthDistribution: { focalLength: number; count: number }[];
  apertureDistribution: { aperture: number; count: number }[];
  isoDistribution: { iso: number; count: number }[];
  aspectRatioDistribution: { aspectRatio: string; count: number }[];
  shutterSpeedDistribution: { shutterSpeed: string; count: number }[];
  photosByDayOfWeek: { day: string; count: number }[];
  photosByHourOfDay: { hour: number; count: number }[];
  // New stats
  photosByYear: { year: string; count: number }[];
  yearOverYear: { month: number; [year: string]: number }[];
  cameraLensCombinations: { camera: string; lens: string; count: number }[];
  photosByDate: { date: string; count: number }[];
  topDays: { date: string; count: number }[];
  cameraUsageOverTime: { month: string; camera: string; count: number }[];
  lensUsageOverTime: { month: string; lens: string; count: number }[];
  focalLengthVsAperture: {
    focalLength: number;
    aperture: number;
    count: number;
  }[];
}

/**
 * The camera filter value that stands for photos with no camera recorded.
 * Sent in the `camera` list like any camera name.
 */
export const UNKNOWN_CAMERA = '__unknown__';

/** The aspect ratios offered as filter options, as width:height. */
export const ASPECT_RATIO_OPTIONS = [
  '1:1',
  '3:2',
  '2:3',
  '4:3',
  '3:4',
  '16:9',
  '9:16',
] as const;

export const ORIENTATION_OPTIONS = ['landscape', 'portrait', 'square'] as const;
export type Orientation = (typeof ORIENTATION_OPTIONS)[number];

/**
 * How many photos each filter option would give, from /photos/counts.
 *
 * - `people`, `dogs`, `keywords`: every pick must match, so an option's count
 *   is the result size after adding it to the current filters.
 * - Every other group ignores its own current selection, so its options show
 *   what you would get by switching to them. Orientation and aspect ratio
 *   count as one group.
 *
 * Options that would give no photos are left out; read a missing key as 0.
 */
export interface FilterCounts {
  /** Photos matching all current filters. */
  total: number;
  people: Record<string, number>;
  dogs: Record<string, number>;
  keywords: Record<string, number>;
  /** Keyed by stored camera name; no-camera photos are under UNKNOWN_CAMERA. */
  cameras: Record<string, number>;
  lenses: Record<string, number>;
  mediaTypes: { photo: number; video: number };
  orientations: Record<Orientation, number>;
  /** Keyed by the entries of ASPECT_RATIO_OPTIONS. */
  aspectRatios: Record<string, number>;
  /** Keyed by folder path ("Trips/Mexico"); includes everything beneath it. */
  folders: Record<string, number>;
  /** Photos in any folder or none: what choosing "All folders" gives. */
  allFolders: number;
  /** Keyed by day taken, "YYYY-MM-DD" (UTC). */
  days: Record<string, number>;
  iso: Record<string, number>;
  aperture: Record<string, number>;
  /** Keyed by focal length in mm. */
  focalLength: Record<string, number>;
}
