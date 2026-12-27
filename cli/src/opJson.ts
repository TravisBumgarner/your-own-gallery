import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { OP_DIR } from './steps.js';

const execFileP = promisify(execFile);

/** Run an offline-processing script that prints one line of JSON. Fails with
 * just the script's own error message. */
export async function opJson<T>(script: string, args: string[]): Promise<T> {
  let stdout: string;
  try {
    ({ stdout } = await execFileP(
      'npm',
      ['--silent', 'run', script, '--', ...args],
      { cwd: OP_DIR, maxBuffer: 64 * 1024 * 1024 },
    ));
  } catch (err) {
    const { stderr } = err as { stderr?: string };
    throw stderr?.trim() ? new Error(stderr.trim()) : err;
  }
  const line = stdout
    .trim()
    .split('\n')
    .reverse()
    .find((l) => l.startsWith('{'));
  if (!line) throw new Error('Could not read that folder.');
  return JSON.parse(line) as T;
}
