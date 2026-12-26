import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { OP_DIR, ROOT } from './steps.js';

const execFileP = promisify(execFile);

// The working DB, or the downloaded one before the first run has restored it.
// Runs in offline-processing because the CLI has no sqlite driver.
// Photos go by when they were imported; videos by when they were taken, since
// that's where the next video import starts.
const QUERY = `
const Database = require('better-sqlite3');
const latest = (db, where, order) => db.prepare("SELECT filename, date_captured AS captured FROM photos WHERE " + where + " ORDER BY " + order + " LIMIT 1").get();
const video = "coalesce(mime_type, '') LIKE 'video/%'";
for (const file of process.argv.slice(1)) {
  try {
    const db = new Database(file, { readonly: true, fileMustExist: true });
    const photo = latest(db, 'NOT ' + video, 'created_at DESC, date_captured DESC');
    if (!photo) continue;
    console.log(JSON.stringify({ photo, video: latest(db, video, 'date_captured DESC') }));
    break;
  } catch {}
}`;

interface Row {
  filename: string;
  captured: number | null;
}

export interface Latest {
  /** E.g. "DSC_0532.jpg (taken Jun 28, 2026)". */
  photo: string | null;
  video: string | null;
  /** The day the latest video was taken, as YYYY-MM-DD, or ''. */
  videoDay: string;
}

function describe(row: Row | undefined): string | null {
  if (!row) return null;
  const name = row.filename.replace(/_exported_for_viewing_locally(?=\.)/i, '');
  if (!row.captured) return name;
  const taken = new Date(row.captured * 1000).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  return `${name} (taken ${taken})`;
}

/** The most recent photo and video in the gallery. */
export async function latestInGallery(): Promise<Latest> {
  try {
    const { stdout } = await execFileP(
      'node',
      [
        '-e',
        QUERY,
        path.join(ROOT, 'data', 'ingest.sqlite'),
        path.join(ROOT, 'data', 'out', 'db', 'ingest.sqlite'),
      ],
      { cwd: OP_DIR },
    );
    const { photo, video } = JSON.parse(stdout) as { photo: Row; video?: Row };
    return {
      photo: describe(photo),
      video: describe(video),
      // sv-SE writes dates as YYYY-MM-DD, in local time.
      videoDay: video?.captured
        ? new Date(video.captured * 1000).toLocaleDateString('sv-SE')
        : '',
    };
  } catch {
    return { photo: null, video: null, videoDay: '' };
  }
}
