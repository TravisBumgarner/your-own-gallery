import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
} from 'node:fs';
import path from 'node:path';
import { STAGING_DIR } from './configFiles.js';
import { clearVideoCopies, loadVideoCopies } from './videoImport.js';

// After ingest, move the originals out of the staging inbox into its
// _already_processed/ archive (so staging stays an inbox and they're not
// re-scanned). Downstream tag/faces/dogs read the resized copies in data/out,
// not staging, so this is safe to run right after ingest.
const MEDIA_RE =
  /\.(jpe?g|png|gif|bmp|tiff?|webp|mp4|mov|m4v|avi|mpe?g|mts|m2ts)$/i;
const ARCHIVE_DIR_NAME = '_already_processed';

function listDir(dir: string) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Images in staging, excluding the archive subfolder. */
function findImages(dir: string): string[] {
  const out: string[] = [];
  for (const e of listDir(dir)) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === ARCHIVE_DIR_NAME) continue;
      out.push(...findImages(full));
    } else if (e.isFile() && MEDIA_RE.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

function moveFile(from: string, to: string): void {
  try {
    renameSync(from, to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err;
    copyFileSync(from, to);
    unlinkSync(from);
  }
}

/** Videos copied from the library are deleted instead: the original is still
 * there. If it isn't, the copy is kept and archived like everything else. */
function removeVideoCopies(): void {
  let removed = 0;
  for (const { from, to } of loadVideoCopies()) {
    if (!existsSync(to) || !existsSync(from)) continue;
    if (statSync(from).size !== statSync(to).size) continue;
    unlinkSync(to);
    removed++;
  }
  clearVideoCopies();
  if (removed) console.log(`Removed ${removed} video copies`);
}

function main() {
  removeVideoCopies();
  const staging = STAGING_DIR;
  if (!existsSync(staging)) {
    console.log('No staging folder — nothing to archive.');
    return;
  }
  const archive = path.join(staging, ARCHIVE_DIR_NAME);

  const files = findImages(staging);
  if (files.length === 0) {
    console.log('Staging already clear — nothing to archive.');
    return;
  }
  let moved = 0;
  for (const f of files) {
    const target = path.join(archive, path.relative(staging, f));
    mkdirSync(path.dirname(target), { recursive: true });
    moveFile(f, target);
    moved++;
  }
  console.log(`Archived ${moved} processed original(s) to ${archive}`);
}

main();
