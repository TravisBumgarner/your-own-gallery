import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { faces } from 'shared/db/schema';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { attachFaceBoxes } from './photos.js';

let sqlite: InstanceType<typeof Database>;
let db: ReturnType<typeof drizzle>;

type QueryDb = Parameters<typeof attachFaceBoxes>[0];

beforeAll(() => {
  sqlite = new Database(':memory:');
  db = drizzle(sqlite);
  migrate(db, {
    migrationsFolder: path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../drizzle',
    ),
  });

  const face = (photoUuid: string, x: number, y: number) => ({
    photoUuid,
    bboxX: x,
    bboxY: y,
    bboxW: 0.1,
    bboxH: 0.2,
    detScore: 0.9,
    embedding: Buffer.alloc(4),
  });
  db.insert(faces)
    .values([
      face('one-face', 0.123456, 0.5),
      face('two-faces', 0.1, 0.1),
      face('two-faces', 0.7, 0.3),
      face('not-requested', 0.4, 0.4),
    ])
    .run();
});

afterAll(() => {
  sqlite.close();
});

describe('attachFaceBoxes', () => {
  it('adds every face box to its own photo, rounded to 3 places', async () => {
    const result = await attachFaceBoxes(db as unknown as QueryDb, [
      { uuid: 'one-face' },
      { uuid: 'two-faces' },
    ]);
    expect(result).toEqual([
      { uuid: 'one-face', faceBoxes: [[0.123, 0.5, 0.1, 0.2]] },
      {
        uuid: 'two-faces',
        faceBoxes: [
          [0.1, 0.1, 0.1, 0.2],
          [0.7, 0.3, 0.1, 0.2],
        ],
      },
    ]);
  });

  it('gives a photo with no faces an empty list', async () => {
    const result = await attachFaceBoxes(db as unknown as QueryDb, [
      { uuid: 'no-faces' },
    ]);
    expect(result).toEqual([{ uuid: 'no-faces', faceBoxes: [] }]);
  });

  it('returns nothing for an empty page without querying', async () => {
    expect(await attachFaceBoxes(db as unknown as QueryDb, [])).toEqual([]);
  });
});
