import fs from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { loadConfig, STAGING_DIR } from '@/config.js';
import { galleryDbFile } from '@/gallery-db.js';
import { endExiftool, extractExifData } from '@/exif.js';
import { hashFile } from '@/hash.js';
import { isVideoFile } from '@/scan.js';
import { settings } from '@/settings.js';
import { FFMPEG_MISSING, hasFfmpeg, probeVideo } from '@/video.js';

// Read-only look through a photo library (argv[2]) for videos taken on or after
// a day (argv[3], YYYY-MM-DD; empty = all). Prints one line of JSON: which are
// new, how many the gallery already has, and whether copies would fit.
const BATCH = settings.ingest.batchSize;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Left free on the disk for the converted videos and everything else. */
const RESERVE_BYTES = 5e9;
/** iPhone Live Photos are saved as a photo plus a clip of about 3 seconds. */
const LIVE_PHOTO_SECONDS = 4;

async function findVideos(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const names = new Set(entries.map((e) => e.name.toLowerCase()));
  const found: string[] = [];
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      found.push(...(await findVideos(full)));
    } else if (
      e.isFile() &&
      isVideoFile(e.name) &&
      !/_exported_for_viewing_locally\.[^.]+$/i.test(e.name) &&
      !(await isLivePhotoClip(full, names))
    ) {
      found.push(full);
    }
  }
  return found;
}

async function isLivePhotoClip(file: string, siblings: Set<string>) {
  const { name, ext } = path.parse(path.basename(file).toLowerCase());
  if (ext !== '.mov') return false;
  if (!['.heic', '.jpg', '.jpeg'].some((e) => siblings.has(name + e))) {
    return false;
  }
  const info = await probeVideo(file).catch(() => null);
  return info !== null && info.duration < LIVE_PHOTO_SECONDS;
}

async function main() {
  const config = loadConfig();
  const dir = path.resolve(process.argv[2] ?? '');
  const since = process.argv[3]
    ? new Date(`${process.argv[3]}T00:00:00`).getTime()
    : 0;
  if (Number.isNaN(since)) throw new Error('Dates look like 2026-06-28.');
  if (!(await hasFfmpeg())) throw new Error(FFMPEG_MISSING);

  let files: string[];
  try {
    files = await findVideos(dir);
  } catch (err) {
    if (['EPERM', 'EACCES'].includes((err as NodeJS.ErrnoException).code ?? '')) {
      throw new Error(
        `macOS won’t let this terminal read ${(err as NodeJS.ErrnoException).path ?? dir}. Allow it in System Settings → Privacy & Security → Files and Folders, then try again.`,
      );
    }
    throw err;
  }

  const dbFile = galleryDbFile(config);
  const known = new Set<string>();
  if (dbFile) {
    const db = new Database(dbFile, { readonly: true });
    for (const row of db
      .prepare(
        "SELECT content_hash AS hash FROM photos WHERE mime_type LIKE 'video/%' AND content_hash IS NOT NULL",
      )
      .all() as { hash: string }[]) {
      known.add(row.hash);
    }
    db.close();
  }

  const staging = await fs
    .stat(STAGING_DIR)
    .catch(() => fs.stat(path.dirname(STAGING_DIR)));
  const result = { files: [] as string[], duplicates: 0, bytes: 0 };
  let needed = 0;
  for (let i = 0; i < files.length; i += BATCH) {
    const checked = await Promise.all(
      files.slice(i, i + BATCH).map(async (file) => {
        const stat = await fs.stat(file);
        // A file can't have been saved before it was filmed, so skip opening
        // old ones. Two days' slack for time zones and wrong camera clocks.
        if (stat.mtimeMs < since - 2 * DAY_MS) return null;
        const { dateCaptured } = await extractExifData(file);
        if ((dateCaptured?.getTime() ?? stat.mtimeMs) < since) return null;
        // Hashing reads the whole file, so only when there's something to match.
        const duplicate = known.size > 0 && known.has(await hashFile(file));
        return { file, stat, duplicate };
      }),
    );
    for (const c of checked) {
      if (!c) continue;
      if (c.duplicate) {
        result.duplicates++;
        continue;
      }
      result.files.push(path.relative(dir, c.file));
      result.bytes += c.stat.size;
      // On the same disk a copy shares the original's space (APFS clone), unless
      // the file is online-only and has to be downloaded first.
      if (c.stat.dev !== staging.dev || c.stat.blocks === 0) {
        needed += c.stat.size;
      }
    }
  }
  await endExiftool();

  const disk = await fs.statfs(path.dirname(STAGING_DIR));
  const free = disk.bavail * disk.bsize;
  console.log(
    JSON.stringify({ ...result, free, fits: free > needed + RESERVE_BYTES }),
  );
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await endExiftool();
  process.exit(1);
});
