import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { OP_DIR, ROOT } from './steps.js';

const execFileP = promisify(execFile);

// The working DB, or the downloaded one before the first run has restored it.
// Runs in offline-processing because the CLI has no sqlite driver.
const QUERY = `
const Database = require('better-sqlite3');
for (const file of process.argv.slice(1)) {
  try {
    const db = new Database(file, { readonly: true, fileMustExist: true });
    const row = db.prepare('SELECT filename, date_captured AS captured FROM photos ORDER BY created_at DESC, date_captured DESC LIMIT 1').get();
    if (row) { console.log(JSON.stringify(row)); break; }
  } catch {}
}`;

/** The most recently imported photo, e.g. "DSC_0532 (taken Jun 28, 2026)", or
 * null when there isn't one. */
export async function latestPhoto(): Promise<string | null> {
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
    const { filename, captured } = JSON.parse(stdout) as {
      filename: string;
      captured: number | null;
    };
    const name = filename.replace(/_exported_for_viewing_locally(?=\.)/i, '');
    if (!captured) return name;
    const taken = new Date(captured * 1000).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    return `${name} (taken ${taken})`;
  } catch {
    return null;
  }
}
