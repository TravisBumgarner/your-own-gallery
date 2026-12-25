import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { STAGING_DIR } from './configFiles.js';
import { opJson } from './opJson.js';
import { ROOT } from './steps.js';

export interface VideoScan {
  /** New videos, relative to the library folder. */
  files: string[];
  duplicates: number;
  /** Total size of the new ones. */
  bytes: number;
  /** Free space on this computer's disk. */
  free: number;
  fits: boolean;
}

/** New videos in the library taken since `since` (YYYY-MM-DD, '' = all).
 * Changes nothing. */
export function scanVideos(dir: string, since: string): Promise<VideoScan> {
  return opJson<VideoScan>('scan-videos', [dir, since]);
}

/** One library video and its copy in the staging folder. Kept until published,
 * so an interrupted copy resumes and the copies can be told from other files. */
export interface VideoCopy {
  from: string;
  to: string;
}

const LIST = path.join(ROOT, 'data', '.video-import.json');

export function loadVideoCopies(): VideoCopy[] {
  return existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : [];
}

/** Queue videos for copying, on top of any an unfinished run still has. */
export function queueVideos(dir: string, files: string[]): void {
  const copies = new Map(loadVideoCopies().map((c) => [c.to, c]));
  for (const file of files) {
    const to = path.join(STAGING_DIR, file);
    copies.set(to, { from: path.join(dir, file), to });
  }
  mkdirSync(path.dirname(LIST), { recursive: true });
  writeFileSync(LIST, JSON.stringify([...copies.values()]));
}

export function clearVideoCopies(): void {
  rmSync(LIST, { force: true });
}
