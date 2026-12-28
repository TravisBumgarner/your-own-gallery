import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { photos } from 'shared/db/schema';
import { KEYS } from 'shared/storage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const BACKEND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const MIGRATIONS = path.join(BACKEND, 'drizzle');
/** The last update the published database already has: no video columns yet. */
const OLD = '0007_real_praxagora';

let dir: string;
let published: string;
let served: string;
const boot = () =>
  execFileSync(process.execPath, ['--import', 'tsx', 'src/boot.ts'], {
    cwd: BACKEND,
    stdio: 'pipe',
    env: {
      ...process.env,
      STORAGE_URL: `file://${path.join(dir, 'storage')}`,
      DATABASE_URL: served,
    },
  });

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'boot-'));
  served = path.join(dir, 'served.sqlite');
  published = path.join(dir, 'storage', KEYS.dbVersion('v1'));
  mkdirSync(path.dirname(published), { recursive: true });

  // A database published before the newest code: only the older updates.
  const older = path.join(dir, 'drizzle');
  cpSync(MIGRATIONS, older, { recursive: true });
  const journalPath = path.join(older, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const last = journal.entries.findIndex(
    (entry: { tag: string }) => entry.tag === OLD,
  );
  journal.entries = journal.entries.slice(0, last + 1);
  writeFileSync(journalPath, JSON.stringify(journal));

  const sqlite = new Database(published);
  migrate(drizzle(sqlite), { migrationsFolder: older });
  sqlite
    .prepare(
      `INSERT INTO photos (uuid, filename, original_path, thumbnail_path, blurhash, width, height, aspect_ratio)
       VALUES ('a', 'beach.jpg', 'beach.jpg', 'thumbnails/beach.jpg', 'x', 3, 2, 1.5)`,
    )
    .run();
  sqlite.close();
  writeFileSync(path.join(dir, 'storage', KEYS.dbLatest()), 'v1');
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('the database update on deploy', () => {
  it('brings an older published database up to date and keeps its photos', () => {
    const before = readFileSync(published);
    // As the app reads it: fails if any column is missing.
    const read = (file: string) => {
      const sqlite = new Database(file, { readonly: true });
      try {
        return drizzle(sqlite).select().from(photos).all();
      } finally {
        sqlite.close();
      }
    };
    expect(() => read(published)).toThrow(/no such column/);

    boot();
    expect(read(served)).toMatchObject([
      { filename: 'beach.jpg', duration: null },
    ]);

    // Every deploy runs it again, and the published copy is never touched.
    boot();
    expect(read(served)).toHaveLength(1);
    expect(readFileSync(published).equals(before)).toBe(true);
  });
});
