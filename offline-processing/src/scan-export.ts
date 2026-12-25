import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { imagesDir, loadConfig } from '@/config.js';
import { endExiftool, extractExifData } from '@/exif.js';
import { hashFile } from '@/hash.js';
import { generateUUID } from '@/process.js';
import { isVideoFile, scanDirectory } from '@/scan.js';
import { settings } from '@/settings.js';
import { FFMPEG_MISSING, hasFfmpeg } from '@/video.js';

// Read-only preview of an import: how many photos and videos in a Lightroom export folder
// (argv[2]) are new, already in the gallery, or a changed export of a photo it
// has. Applies the same rules as ingest and prints one line of JSON.
const EXPORT_RE = /_exported_for_viewing_locally\.[^.]+$/i;
const BATCH = settings.ingest.batchSize;

async function inBatches<T, R>(items: T[], fn: (item: T) => Promise<R>) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += BATCH) {
    out.push(...(await Promise.all(items.slice(i, i + BATCH).map(fn))));
  }
  return out;
}

async function main() {
  const config = loadConfig();
  const dir = path.resolve(process.argv[2] ?? '');
  const files = (await scanDirectory(dir)).filter((f) => EXPORT_RE.test(f));

  // The working DB, or the downloaded one before the first run restores it.
  const dbFile = [
    path.resolve(config.DATABASE_URL ?? ''),
    path.resolve(config.DESTINATION_DIRECTORY, 'db', 'ingest.sqlite'),
  ].find((f) => existsSync(f));
  let rows: { uuid: string; hash: string | null; file: string }[] = [];
  if (dbFile) {
    const db = new Database(dbFile, { readonly: true });
    rows = db
      .prepare(
        'SELECT uuid, content_hash AS hash, original_path AS file FROM photos',
      )
      .all() as typeof rows;
    db.close();
  }

  const exported = await inBatches(files, async (file) => ({
    file,
    size: (await fs.stat(file)).size,
    hash: await hashFile(file),
  }));

  // Rows without a hash are compared by hashing the stored image — but only
  // those the same size as an exported file, since nothing else can match.
  const known = new Set(rows.flatMap((r) => (r.hash ? [r.hash] : [])));
  if (!settings.images.full.maxDimension) {
    const sizes = new Set(exported.map((e) => e.size));
    await inBatches(
      rows.filter((r) => !r.hash),
      async (r) => {
        const image = path.join(imagesDir(config), r.file);
        const stat = await fs.stat(image).catch(() => null);
        if (stat && sizes.has(stat.size)) known.add(await hashFile(image));
      },
    );
  }

  const uuids = new Set(rows.map((r) => r.uuid));
  const changed = exported.filter((e) => !known.has(e.hash));
  if (changed.some((e) => isVideoFile(e.file)) && !(await hasFfmpeg())) {
    throw new Error(FFMPEG_MISSING);
  }
  const isUpdate = await inBatches(changed, async (e) => {
    const { dateCaptured } = await extractExifData(e.file);
    return uuids.has(generateUUID(path.relative(dir, e.file), dateCaptured));
  });
  await endExiftool();

  const updated = isUpdate.filter(Boolean).length;
  console.log(
    JSON.stringify({
      added: changed.length - updated,
      updated,
      duplicates: exported.length - changed.length,
    }),
  );
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await endExiftool();
  process.exit(1);
});
