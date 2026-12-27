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
  contentSearch?: string;
  camera?: string;
  lens?: string;
  minIso?: number;
  maxIso?: number;
  minAperture?: number;
  maxAperture?: number;
  startDate?: string;
  endDate?: string;
  selectedMonths?: string;
  selectedDates?: string;
  aspectRatio?: string;
  orientation?: string;
  rating?: number;
  label?: string;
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
  startDate?: string;
  endDate?: string;
  rating?: number;
  label?: string;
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
  ratingDistribution: { rating: number; count: number }[];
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
