import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { photos } from 'shared/db/schema';
import {
  buildFilterConditions,
  type FilterInput,
  queryStats,
} from './photos.js';

// In-memory SQLite for testing
let sqlite: InstanceType<typeof Database>;
let db: ReturnType<typeof drizzle>;

function seedPhotos() {
  // Photo 1: Nikon, 50mm, Jan 2024 (Monday), landscape 3:2
  db.insert(photos)
    .values({
      uuid: 'aaa-111',
      filename: 'sunset.jpg',
      originalPath: '/images/aaa-111.jpg',
      thumbnailPath: '/thumbnails/aaa-111.jpg',
      blurhash: 'LEHV6nWB',
      width: 6000,
      height: 4000,
      aspectRatio: 1.5,
      camera: 'NIKON Z 6_2',
      lens: 'NIKKOR Z 50mm f/1.8 S',
      dateCaptured: new Date('2024-01-15T10:30:00Z'),
      iso: 200,
      shutterSpeed: '1/250',
      aperture: 1.8,
      focalLength: 50,
      keywords: '["landscape","sunset"]',
      fileSize: 12000000,
      mimeType: 'image/jpeg',
    })
    .run();

  // Photo 2: Canon, 24mm, Mar 2024 (Friday), landscape 16:9
  db.insert(photos)
    .values({
      uuid: 'bbb-222',
      filename: 'city.jpg',
      originalPath: '/images/bbb-222.jpg',
      thumbnailPath: '/thumbnails/bbb-222.jpg',
      blurhash: 'L5H2EC=P',
      width: 3840,
      height: 2160,
      aspectRatio: 1.78,
      camera: 'Canon EOS R6',
      lens: 'RF 24-70mm f/2.8L',
      dateCaptured: new Date('2024-03-22T18:45:00Z'),
      iso: 800,
      shutterSpeed: '1/125',
      aperture: 2.8,
      focalLength: 24,
      keywords: '["urban","city"]',
      fileSize: 8000000,
      mimeType: 'image/jpeg',
    })
    .run();

  // Photo 3: Nikon, 85mm, Jan 2024 (Wednesday), portrait 2:3
  db.insert(photos)
    .values({
      uuid: 'ccc-333',
      filename: 'portrait.jpg',
      originalPath: '/images/ccc-333.jpg',
      thumbnailPath: '/thumbnails/ccc-333.jpg',
      blurhash: 'LGF5]+Yk',
      width: 4000,
      height: 6000,
      aspectRatio: 0.667,
      camera: 'NIKON Z 6_2',
      lens: 'NIKKOR Z 85mm f/1.8 S',
      dateCaptured: new Date('2024-01-24T14:00:00Z'),
      iso: 100,
      shutterSpeed: '1/500',
      aperture: 1.8,
      focalLength: 85,
      keywords: '["portrait","people"]',
      fileSize: 15000000,
      mimeType: 'image/jpeg',
    })
    .run();

  // Photo 4: Canon, 70mm, Jun 2024 (Saturday), square 1:1
  db.insert(photos)
    .values({
      uuid: 'ddd-444',
      filename: 'food.jpg',
      originalPath: '/images/ddd-444.jpg',
      thumbnailPath: '/thumbnails/ddd-444.jpg',
      blurhash: 'L9B4HYIA',
      width: 3000,
      height: 3000,
      aspectRatio: 1.0,
      camera: 'Canon EOS R6',
      lens: 'RF 24-70mm f/2.8L',
      dateCaptured: new Date('2024-06-15T12:00:00Z'),
      iso: 400,
      shutterSpeed: '1/60',
      aperture: 5.6,
      focalLength: 70,
      keywords: '["food","macro"]',
      fileSize: 6000000,
      mimeType: 'image/jpeg',
    })
    .run();
}

beforeAll(() => {
  sqlite = new Database(':memory:');
  db = drizzle(sqlite);

  // Build the schema from the real migrations so this test can never drift
  // from the production schema (the previous hand-written CREATE TABLE went
  // stale when columns like `tags` were added).
  const migrationsFolder = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../drizzle',
  );
  migrate(db, { migrationsFolder });

  seedPhotos();
});

afterAll(() => {
  sqlite.close();
});

describe('buildFilterConditions', () => {
  it('returns undefined when no filters are set', () => {
    const result = buildFilterConditions({});
    expect(result).toBeUndefined();
  });

  it('returns a condition when camera filter is set', () => {
    const condition = buildFilterConditions({ camera: 'NIKON Z 6_2' });
    expect(condition).toBeDefined();

    const rows = db.select().from(photos).where(condition).all();
    expect(rows.length).toBe(2);
    expect(rows.every((r) => r.camera === 'NIKON Z 6_2')).toBe(true);
  });

  it('returns a condition when lens filter is set', () => {
    const condition = buildFilterConditions({ lens: 'RF 24-70mm f/2.8L' });
    expect(condition).toBeDefined();

    const rows = db.select().from(photos).where(condition).all();
    expect(rows.length).toBe(2);
    expect(rows.every((r) => r.lens === 'RF 24-70mm f/2.8L')).toBe(true);
  });

  it('filters by photo or video', () => {
    const count = (mediaType: 'photo' | 'video') =>
      db
        .select()
        .from(photos)
        .where(buildFilterConditions({ mediaType }))
        .all().length;
    const setType = (mimeType: string | null) =>
      db
        .update(photos)
        .set({ mimeType })
        .where(sql`${photos.uuid} = 'ddd-444'`)
        .run();

    setType('video/mp4');
    expect([count('photo'), count('video')]).toEqual([3, 1]);
    // Rows with no recorded type are photos.
    setType(null);
    expect([count('photo'), count('video')]).toEqual([4, 0]);
    setType('image/jpeg');
  });

  it('filters by ISO range', () => {
    const condition = buildFilterConditions({ minIso: 200, maxIso: 800 });
    expect(condition).toBeDefined();

    const rows = db.select().from(photos).where(condition).all();
    expect(rows.every((r) => r.iso! >= 200 && r.iso! <= 800)).toBe(true);
    expect(rows.length).toBe(3);
  });

  it('filters by aperture range', () => {
    const condition = buildFilterConditions({
      minAperture: 2.0,
      maxAperture: 6.0,
    });
    expect(condition).toBeDefined();

    const rows = db.select().from(photos).where(condition).all();
    expect(rows.every((r) => r.aperture! >= 2.0 && r.aperture! <= 6.0)).toBe(
      true,
    );
  });

  it('filters by date range', () => {
    const condition = buildFilterConditions({
      startDate: '2024-01-01',
      endDate: '2024-01-31',
    });
    expect(condition).toBeDefined();

    const rows = db.select().from(photos).where(condition).all();
    expect(rows.length).toBe(2);
  });

  it('filters by keyword', () => {
    const condition = buildFilterConditions({ keyword: 'landscape' });
    expect(condition).toBeDefined();

    const rows = db.select().from(photos).where(condition).all();
    expect(rows.length).toBe(1);
    expect(rows[0].uuid).toBe('aaa-111');
  });

  it('combines multiple filters with AND logic', () => {
    const condition = buildFilterConditions({
      camera: 'NIKON Z 6_2',
      maxIso: 100,
    });
    expect(condition).toBeDefined();

    const rows = db.select().from(photos).where(condition).all();
    expect(rows.length).toBe(1);
    expect(rows[0].uuid).toBe('ccc-333');
  });
});

describe('the numbers behind the stats page', () => {
  const stats = (filters: FilterInput = {}) => queryStats(db as never, filters);

  it('cover the whole library when nothing is filtered', () => {
    expect(stats()).toEqual({
      totalPhotos: 4,
      photosOverTime: [
        { month: '2024-01', count: 2 },
        { month: '2024-03', count: 1 },
        { month: '2024-06', count: 1 },
      ],
      cameraDistribution: expect.arrayContaining([
        { camera: 'NIKON Z 6_2', count: 2 },
        { camera: 'Canon EOS R6', count: 2 },
      ]),
      lensDistribution: expect.arrayContaining([
        { lens: 'RF 24-70mm f/2.8L', count: 2 },
        { lens: 'NIKKOR Z 50mm f/1.8 S', count: 1 },
        { lens: 'NIKKOR Z 85mm f/1.8 S', count: 1 },
      ]),
      focalLengthDistribution: [
        { focalLength: 24, count: 1 },
        { focalLength: 50, count: 1 },
        { focalLength: 70, count: 1 },
        { focalLength: 85, count: 1 },
      ],
      apertureDistribution: [
        { aperture: 1.8, count: 2 },
        { aperture: 2.8, count: 1 },
        { aperture: 5.6, count: 1 },
      ],
      isoDistribution: [
        { iso: 100, count: 1 },
        { iso: 200, count: 1 },
        { iso: 400, count: 1 },
        { iso: 800, count: 1 },
      ],
      shutterSpeedDistribution: expect.arrayContaining([
        { shutterSpeed: '1/60', count: 1 },
        { shutterSpeed: '1/125', count: 1 },
        { shutterSpeed: '1/250', count: 1 },
        { shutterSpeed: '1/500', count: 1 },
      ]),
      photosByDate: [
        { date: '2024-01-15', count: 1 },
        { date: '2024-01-24', count: 1 },
        { date: '2024-03-22', count: 1 },
        { date: '2024-06-15', count: 1 },
      ],
      topDays: expect.arrayContaining([{ date: '2024-01-15', count: 1 }]),
      cameraUsageOverTime: [
        { month: '2024-01', camera: 'NIKON Z 6_2', count: 2 },
        { month: '2024-03', camera: 'Canon EOS R6', count: 1 },
        { month: '2024-06', camera: 'Canon EOS R6', count: 1 },
      ],
    });
  });

  it('cover only the matching photos when filtered', () => {
    const result = stats({ camera: 'Canon EOS R6' });
    expect(result.totalPhotos).toBe(2);
    expect(result.cameraDistribution).toEqual([
      { camera: 'Canon EOS R6', count: 2 },
    ]);
    expect(result.lensDistribution).toEqual([
      { lens: 'RF 24-70mm f/2.8L', count: 2 },
    ]);
    expect(result.isoDistribution.map((row) => row.iso)).toEqual([400, 800]);
    expect(result.photosByDate.map((row) => row.date)).toEqual([
      '2024-03-22',
      '2024-06-15',
    ]);
  });

  it('are all empty when nothing matches', () => {
    const { totalPhotos, ...lists } = stats({ camera: 'Nothing' });
    expect(totalPhotos).toBe(0);
    for (const list of Object.values(lists)) expect(list).toEqual([]);
  });
});
