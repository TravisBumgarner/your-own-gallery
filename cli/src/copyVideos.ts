import { constants, existsSync, statSync } from 'node:fs';
import { copyFile, mkdir, rename, utimes } from 'node:fs/promises';
import path from 'node:path';
import { loadVideoCopies } from './videoImport.js';

// Copy the queued library videos into the staging folder. The library is only
// read. Videos already copied are skipped, so a stopped run carries on.
async function main() {
  const copies = loadVideoCopies();
  let copied = 0;
  for (const [i, { from, to }] of copies.entries()) {
    console.log(
      `@@PG_STATUS@@ ${i + 1} / ${copies.length} · ${path.basename(from)}`,
    );
    if (existsSync(to)) {
      if (!existsSync(from) || statSync(from).size === statSync(to).size) {
        continue;
      }
      throw new Error(`A different file is already waiting at ${to}`);
    }
    if (!existsSync(from)) {
      console.log(
        `@@PG_NOTE@@ Skipped ${path.basename(from)} — it’s no longer in your library.`,
      );
      continue;
    }
    await mkdir(path.dirname(to), { recursive: true });
    // Renamed into place once complete, so a half copy is never ingested.
    // Shares disk space with the original where the disk supports it.
    const partial = `${to}.partial`;
    await copyFile(from, partial, constants.COPYFILE_FICLONE);
    const { atime, mtime } = statSync(from);
    await utimes(partial, atime, mtime); // the date, for videos without one
    await rename(partial, to);
    copied++;
  }
  console.log(`@@PG_SUMMARY@@ ${copied} copied`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
