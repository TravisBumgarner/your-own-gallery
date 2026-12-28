import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { asc, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import {
  dogClusters,
  dogs,
  faceClusters,
  faces,
  photos,
} from 'shared/db/schema';
import { joinList } from 'shared/list';
import { UNKNOWN_CAMERA } from 'shared/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFilterConditions, queryFilterCounts } from './photos.js';

let sqlite: InstanceType<typeof Database>;
let db: ReturnType<typeof drizzle>;

type Filters = Parameters<typeof buildFilterConditions>[0];
type QueryDb = Parameters<typeof queryFilterCounts>[0];

const counts = (filters: Filters) =>
  queryFilterCounts(db as unknown as QueryDb, filters);

/** Filenames (without extension) of the photos a filter set matches, sorted. */
function matching(filters: Filters): string[] {
  return db
    .select({ filename: photos.filename })
    .from(photos)
    .where(buildFilterConditions(filters))
    .orderBy(asc(photos.filename))
    .all()
    .map((r) => r.filename.replace(/\.\w+$/, ''));
}

// Six photos, each differing in the ways the filters care about.
//
//         people      dogs     keywords                 camera   lens  shape      taken
// beach   Alice,Ben   Nira     Trips/Mexico/Beach       Nikon    40mm  landscape  2024-06-10
// city    Alice       -        Trips/Mexico/City        Nikon    24mm  portrait   2024-06-20
// hike    Ben         Nira,Rex Trips/Utah               Canon    40mm  landscape  2023-09-05
// studio  -           Rex      Work/Studio              Canon    -     square     2023-01-15
//         (focal length is the lens number; studio was shot at 85mm)
// clip    Alice       Nira     Trips/Mexico/Beach       Phone    -     wide video 2024-06-10
// scan    -           -        (none)                   (none)   -     portrait   (none)
function seed() {
  const base = {
    blurhash: 'LEHV6nWB',
    shutterSpeed: '1/250',
    fileSize: 1000,
  };
  const rows = [
    {
      uuid: 'beach',
      focalLength: 40,
      keywords: '["Trips","Mexico","Beach"]',
      camera: 'Nikon',
      lens: '40mm',
      width: 6000,
      height: 4000,
      iso: 100,
      aperture: 2,
      dateCaptured: new Date('2024-06-10T12:00:00Z'),
      mimeType: 'image/jpeg',
    },
    {
      uuid: 'city',
      focalLength: 24,
      keywords: '["Trips","Mexico","City"]',
      camera: 'Nikon',
      lens: '24mm',
      width: 4000,
      height: 6000,
      iso: 800,
      aperture: 4,
      dateCaptured: new Date('2024-06-20T12:00:00Z'),
      mimeType: 'image/jpeg',
    },
    {
      uuid: 'hike',
      focalLength: 40,
      keywords: '["Trips","Utah"]',
      camera: 'Canon',
      lens: '40mm',
      width: 4000,
      height: 3000,
      iso: 200,
      aperture: 8,
      dateCaptured: new Date('2023-09-05T12:00:00Z'),
      mimeType: 'image/jpeg',
    },
    {
      uuid: 'studio',
      focalLength: 85,
      keywords: '["Work","Studio"]',
      camera: 'Canon',
      lens: null,
      width: 3000,
      height: 3000,
      iso: 1600,
      aperture: 1.4,
      dateCaptured: new Date('2023-01-15T12:00:00Z'),
      mimeType: 'image/jpeg',
    },
    {
      uuid: 'clip',
      focalLength: null,
      keywords: '["Trips","Mexico","Beach"]',
      camera: 'Phone',
      lens: null,
      width: 1920,
      height: 1080,
      iso: null,
      aperture: null,
      dateCaptured: new Date('2024-06-10T18:00:00Z'),
      mimeType: 'video/mp4',
    },
    {
      uuid: 'scan',
      focalLength: null,
      keywords: null,
      camera: null,
      lens: null,
      width: 3000,
      height: 4000,
      iso: null,
      aperture: null,
      dateCaptured: null,
      mimeType: 'image/jpeg',
    },
  ];
  for (const row of rows) {
    const ext = row.mimeType === 'video/mp4' ? 'mp4' : 'jpg';
    db.insert(photos)
      .values({
        ...base,
        ...row,
        filename: `${row.uuid}.${ext}`,
        aspectRatio: row.width / row.height,
        originalPath: `/images/${row.uuid}.${ext}`,
        thumbnailPath: `/thumbnails/${row.uuid}.jpg`,
      })
      .run();
  }

  const people: Record<string, string[]> = {
    Alice: ['beach', 'city', 'clip'],
    Ben: ['beach', 'hike'],
  };
  for (const [personLabel, uuids] of Object.entries(people)) {
    const [cluster] = db
      .insert(faceClusters)
      .values({ personLabel })
      .returning({ id: faceClusters.id })
      .all();
    for (const photoUuid of uuids) {
      db.insert(faces)
        .values({
          photoUuid,
          clusterId: cluster.id,
          bboxX: 0.4,
          bboxY: 0.2,
          bboxW: 0.1,
          bboxH: 0.1,
          detScore: 0.9,
          embedding: Buffer.alloc(4),
        })
        .run();
    }
  }
  // Alice appears twice in "beach": a second face must not count twice.
  db.insert(faces)
    .values({
      photoUuid: 'beach',
      clusterId: 1,
      bboxX: 0.6,
      bboxY: 0.2,
      bboxW: 0.1,
      bboxH: 0.1,
      detScore: 0.9,
      embedding: Buffer.alloc(4),
    })
    .run();

  const dogLabels: Record<string, string[]> = {
    Nira: ['beach', 'hike', 'clip'],
    Rex: ['hike', 'studio'],
  };
  for (const [dogLabel, uuids] of Object.entries(dogLabels)) {
    const [cluster] = db
      .insert(dogClusters)
      .values({ dogLabel })
      .returning({ id: dogClusters.id })
      .all();
    for (const photoUuid of uuids) {
      db.insert(dogs)
        .values({
          photoUuid,
          clusterId: cluster.id,
          bboxX: 0.4,
          bboxY: 0.6,
          bboxW: 0.2,
          bboxH: 0.2,
          detScore: 0.9,
          embedding: Buffer.alloc(4),
        })
        .run();
    }
  }
}

beforeAll(() => {
  sqlite = new Database(':memory:');
  db = drizzle(sqlite);
  migrate(db, {
    migrationsFolder: path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../drizzle',
    ),
  });
  seed();
});

afterAll(() => {
  sqlite.close();
});

describe('buildFilterConditions', () => {
  it('matches everything when no filter is set', () => {
    expect(buildFilterConditions({})).toBeUndefined();
  });

  describe('people, dogs and keywords: every pick must match', () => {
    it('one person', () => {
      expect(matching({ people: 'Alice' })).toEqual(['beach', 'city', 'clip']);
    });

    it('two people: only photos with both', () => {
      expect(matching({ people: 'Alice,Ben' })).toEqual(['beach']);
    });

    it('two dogs: only photos with both', () => {
      expect(matching({ dogs: 'Nira,Rex' })).toEqual(['hike']);
    });

    it('one keyword', () => {
      expect(matching({ keyword: 'Mexico' })).toEqual([
        'beach',
        'city',
        'clip',
      ]);
    });

    it('two keywords: only photos with both', () => {
      expect(matching({ keyword: 'Mexico,Beach' })).toEqual(['beach', 'clip']);
    });

    it('a keyword matches whole names only', () => {
      expect(matching({ keyword: 'Mex' })).toEqual([]);
    });

    it('a person, a dog and a keyword together', () => {
      expect(
        matching({ people: 'Alice', dogs: 'Nira', keyword: 'Beach' }),
      ).toEqual(['beach', 'clip']);
    });
  });

  describe('cameras and lenses: any pick may match', () => {
    it('two cameras', () => {
      expect(matching({ camera: 'Canon,Phone' })).toEqual([
        'clip',
        'hike',
        'studio',
      ]);
    });

    it('two lenses', () => {
      expect(matching({ lens: '40mm,24mm' })).toEqual([
        'beach',
        'city',
        'hike',
      ]);
    });
  });

  describe('single-value filters', () => {
    it('media type', () => {
      expect(matching({ mediaType: 'video' })).toEqual(['clip']);
      expect(matching({ mediaType: 'photo' })).toHaveLength(5);
    });

    it('orientation', () => {
      expect(matching({ orientation: 'portrait' })).toEqual(['city', 'scan']);
      expect(matching({ orientation: 'square' })).toEqual(['studio']);
      expect(matching({ orientation: 'landscape' })).toEqual([
        'beach',
        'clip',
        'hike',
      ]);
    });

    it('date range includes both end days', () => {
      expect(
        matching({ startDate: '2024-06-10', endDate: '2024-06-20' }),
      ).toEqual(['beach', 'city', 'clip']);
    });

    it('a one-day range', () => {
      expect(
        matching({ startDate: '2024-06-10', endDate: '2024-06-10' }),
      ).toEqual(['beach', 'clip']);
    });

    it('ISO and aperture ranges', () => {
      expect(matching({ minIso: 200, maxIso: 800 })).toEqual(['city', 'hike']);
      expect(matching({ minAperture: 2, maxAperture: 4 })).toEqual([
        'beach',
        'city',
      ]);
    });

    it('focal length range', () => {
      expect(matching({ minFocalLength: 30, maxFocalLength: 50 })).toEqual([
        'beach',
        'hike',
      ]);
      expect(matching({ minFocalLength: 50 })).toEqual(['studio']);
    });

    it('folder matches the folder and everything under it', () => {
      expect(matching({ folder: 'Trips/Mexico' })).toEqual([
        'beach',
        'city',
        'clip',
      ]);
      expect(matching({ folder: 'Trips/Mexico/Beach' })).toEqual([
        'beach',
        'clip',
      ]);
    });
  });

  describe('cameras', () => {
    it('"unknown camera" matches photos with no camera recorded', () => {
      expect(matching({ camera: UNKNOWN_CAMERA })).toEqual(['scan']);
    });

    it('"unknown camera" combines with named cameras', () => {
      expect(matching({ camera: `Canon,${UNKNOWN_CAMERA}` })).toEqual([
        'hike',
        'scan',
        'studio',
      ]);
    });
  });

  describe('text search', () => {
    it('search looks at file names, keywords and cameras', () => {
      expect(matching({ search: 'Nikon' })).toEqual(['beach', 'city']);
      expect(matching({ search: 'Utah' })).toEqual(['hike']);
    });

    it('filename looks at file names only', () => {
      expect(matching({ filename: 'ea' })).toEqual(['beach']);
      expect(matching({ filename: 'Nikon' })).toEqual([]);
      expect(matching({ filename: 'Utah' })).toEqual([]);
    });
  });

  describe('aspect ratio', () => {
    it('reads width:height and keeps the orientation', () => {
      expect(matching({ aspectRatio: '3:2' })).toEqual(['beach']);
      expect(matching({ aspectRatio: '2:3' })).toEqual(['city']);
      expect(matching({ aspectRatio: '3:4' })).toEqual(['scan']);
      expect(matching({ aspectRatio: '1:1' })).toEqual(['studio']);
    });

    it('several ratios: any may match', () => {
      expect(matching({ aspectRatio: '3:2,16:9' })).toEqual(['beach', 'clip']);
    });
  });

  it('different filters combine: all must match', () => {
    expect(
      matching({ camera: 'Nikon,Canon', maxIso: 200, dogs: 'Nira' }),
    ).toEqual(['beach', 'hike']);
  });
});

describe('queryFilterCounts', () => {
  it('counts every option across the whole library when nothing is filtered', async () => {
    expect(await counts({})).toEqual({
      total: 6,
      people: { Alice: 3, Ben: 2 },
      dogs: { Nira: 3, Rex: 2 },
      keywords: {
        Trips: 4,
        Mexico: 3,
        Beach: 2,
        City: 1,
        Utah: 1,
        Work: 1,
        Studio: 1,
      },
      cameras: { Nikon: 2, Canon: 2, Phone: 1, [UNKNOWN_CAMERA]: 1 },
      lenses: { '40mm': 2, '24mm': 1 },
      mediaTypes: { photo: 5, video: 1 },
      orientations: { landscape: 3, portrait: 2, square: 1 },
      aspectRatios: {
        '1:1': 1,
        '3:2': 1,
        '2:3': 1,
        '4:3': 1,
        '3:4': 1,
        '16:9': 1,
        '9:16': 0,
      },
      folders: {
        Trips: 4,
        'Trips/Mexico': 3,
        'Trips/Mexico/Beach': 2,
        'Trips/Mexico/City': 1,
        'Trips/Utah': 1,
        Work: 1,
        'Work/Studio': 1,
      },
      allFolders: 6,
      days: {
        '2024-06-10': 2,
        '2024-06-20': 1,
        '2023-09-05': 1,
        '2023-01-15': 1,
      },
      iso: { 100: 1, 200: 1, 800: 1, 1600: 1 },
      aperture: { 1.4: 1, 2: 1, 4: 1, 8: 1 },
      focalLength: { 24: 1, 40: 2, 85: 1 },
    });
  });

  it('counts a person once per photo, however many faces', async () => {
    // Alice has two faces in "beach".
    expect((await counts({})).people.Alice).toBe(3);
  });

  it('people, dogs and keywords count the results after adding the option', async () => {
    const result = await counts({ people: 'Alice', camera: 'Nikon' });
    // Alice + Nikon = beach, city.
    expect(result.total).toBe(2);
    // A selected option shows the current total.
    expect(result.people).toEqual({ Alice: 2, Ben: 1 });
    expect(result.dogs).toEqual({ Nira: 1 });
    expect(result.keywords).toEqual({ Trips: 2, Mexico: 2, Beach: 1, City: 1 });
  });

  it('other groups ignore their own selection but keep every other filter', async () => {
    const result = await counts({ people: 'Alice', camera: 'Nikon' });
    // Cameras: among Alice's photos (beach, city, clip), whatever the camera.
    expect(result.cameras).toEqual({ Nikon: 2, Phone: 1 });
    // Lenses are not selected, so they see Alice + Nikon.
    expect(result.lenses).toEqual({ '40mm': 1, '24mm': 1 });
    expect(result.mediaTypes).toEqual({ photo: 2, video: 0 });
  });

  it('day counts apply every filter except the date', async () => {
    const result = await counts({
      people: 'Alice',
      startDate: '2024-06-20',
      endDate: '2024-06-20',
    });
    expect(result.total).toBe(1);
    expect(result.days).toEqual({ '2024-06-10': 2, '2024-06-20': 1 });
  });

  it('focal length counts ignore the chosen range', async () => {
    const result = await counts({ minFocalLength: 80, camera: 'Canon' });
    expect(result.total).toBe(1);
    // Canon is hike (40mm) and studio (85mm).
    expect(result.focalLength).toEqual({ 40: 1, 85: 1 });
  });

  it('orientation and aspect ratio are one group: each ignores both', async () => {
    const result = await counts({ aspectRatio: '3:2' });
    expect(result.total).toBe(1);
    expect(result.orientations).toEqual({
      landscape: 3,
      portrait: 2,
      square: 1,
    });
    expect(
      (await counts({ orientation: 'portrait' })).aspectRatios['3:2'],
    ).toBe(1);
  });

  it('folder counts ignore the chosen folder', async () => {
    const result = await counts({ folder: 'Work', dogs: 'Rex' });
    expect(result.total).toBe(1);
    expect(result.allFolders).toBe(2);
    // Rex is in hike (Trips/Utah) and studio (Work/Studio).
    expect(result.folders).toEqual({
      Trips: 1,
      'Trips/Utah': 1,
      Work: 1,
      'Work/Studio': 1,
    });
  });

  it('returns zeros, not an error, when nothing matches', async () => {
    const result = await counts({ people: 'Alice', dogs: 'Rex' });
    expect(result.total).toBe(0);
    expect(result.people).toEqual({});
    expect(result.mediaTypes).toEqual({ photo: 0, video: 0 });
  });
});

describe('names holding a comma', () => {
  it('are matched whole', () => {
    const [beach] = db
      .select()
      .from(photos)
      .where(eq(photos.uuid, 'beach'))
      .all();
    db.insert(photos)
      .values({
        ...beach,
        id: undefined,
        uuid: 'lake',
        filename: 'lake.jpg',
        keywords: '["Trips","7. Whitefish, MT"]',
        camera: 'MacBookPro18,3',
      })
      .run();
    try {
      const keyword = joinList(['7. Whitefish, MT', 'Trips']);
      expect(matching({ keyword })).toEqual(['lake']);
      expect(matching({ camera: joinList(['MacBookPro18,3']) })).toEqual([
        'lake',
      ]);
    } finally {
      db.delete(photos).where(eq(photos.uuid, 'lake')).run();
    }
  });
});

describe('names holding LIKE wildcards', () => {
  it('match only themselves', () => {
    const [beach] = db
      .select()
      .from(photos)
      .where(eq(photos.uuid, 'beach'))
      .all();
    const add = (uuid: string, keywords: string[]) =>
      db
        .insert(photos)
        .values({
          ...beach,
          id: undefined,
          uuid,
          filename: `${uuid}.jpg`,
          keywords: JSON.stringify(keywords),
        })
        .run();
    add('under', ['_from_others', '50% "off"']);
    add('plain', ['Xfrom_others', '500 "off"']);
    try {
      expect(matching({ folder: '_from_others' })).toEqual(['under']);
      expect(matching({ keyword: '_from_others' })).toEqual(['under']);
      expect(matching({ keyword: '50% "off"' })).toEqual(['under']);
      expect(matching({ search: '_FROM_' })).toEqual(['under']);
    } finally {
      db.delete(photos).where(eq(photos.uuid, 'under')).run();
      db.delete(photos).where(eq(photos.uuid, 'plain')).run();
    }
  });

  it('file names match as typed, ignoring case', () => {
    const [beach] = db
      .select()
      .from(photos)
      .where(eq(photos.uuid, 'beach'))
      .all();
    const names = ['IMG_1', 'IMG-1', 'IMGA1', '50%', '500', 'a\\b'];
    for (const name of names) {
      db.insert(photos)
        .values({
          ...beach,
          id: undefined,
          uuid: name,
          filename: `${name}.jpg`,
        })
        .run();
    }
    try {
      expect(matching({ filename: 'img_1' })).toEqual(['IMG_1']);
      expect(matching({ filename: '50%' })).toEqual(['50%']);
      expect(matching({ filename: 'a\\b' })).toEqual(['a\\b']);
    } finally {
      for (const name of names) {
        db.delete(photos).where(eq(photos.uuid, name)).run();
      }
    }
  });
});
