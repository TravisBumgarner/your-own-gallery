import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { OP_DIR } from './steps.js';

const execFileP = promisify(execFile);

export interface ExportScan {
  /** Not in the gallery yet. */
  added: number;
  /** A changed export of a photo the gallery has; replaces it. */
  updated: number;
  /** Already in the gallery, skipped. */
  duplicates: number;
}

/** What importing this folder would do. Changes nothing. */
export async function scanExport(dir: string): Promise<ExportScan> {
  const { stdout } = await execFileP(
    'npm',
    ['--silent', 'run', 'scan-export', '--', dir],
    { cwd: OP_DIR },
  );
  const line = stdout
    .trim()
    .split('\n')
    .reverse()
    .find((l) => l.startsWith('{'));
  if (!line) throw new Error('Could not read the export folder.');
  return JSON.parse(line) as ExportScan;
}
