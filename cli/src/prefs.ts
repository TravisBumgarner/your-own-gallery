import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RunMode } from './steps.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PREFS = path.join(ROOT, '.orchestrator-prefs.json');

/** Last-used wizard selections, so re-runs are quick. */
export interface Prefs {
  /** Last import-from folder (Add mode). */
  importDir: string;
  /** Photo library videos are copied from. */
  videoDir: string;
  /** The run that was started but hasn't been published yet, if any. */
  unfinished: RunMode | '';
}

const DEFAULTS: Prefs = {
  importDir: '',
  videoDir: '',
  unfinished: '',
};

export function loadPrefs(): Prefs {
  try {
    if (existsSync(PREFS)) {
      return { ...DEFAULTS, ...JSON.parse(readFileSync(PREFS, 'utf8')) };
    }
  } catch {
    // corrupt/unreadable → fall back to defaults
  }
  return DEFAULTS;
}

export function savePrefs(p: Prefs): void {
  try {
    writeFileSync(PREFS, `${JSON.stringify(p, null, 2)}\n`);
  } catch {
    // best-effort; never block the run on a prefs write
  }
}
