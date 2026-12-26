import { opJson } from './opJson.js';

export interface ExportScan {
  /** Not in the gallery yet. */
  added: number;
  /** A changed export of a photo the gallery has; replaces it. */
  updated: number;
  /** Already in the gallery, skipped. */
  duplicates: number;
}

/** What importing this folder would do. Changes nothing. */
export function scanExport(dir: string): Promise<ExportScan> {
  return opJson<ExportScan>('scan-export', [dir]);
}
