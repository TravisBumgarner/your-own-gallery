import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Config } from '@/config.js';

/** The working DB, or the downloaded one before the first run restores it. */
export function galleryDbFile(config: Config): string | undefined {
  return [
    path.resolve(config.DATABASE_URL ?? ''),
    path.resolve(config.DESTINATION_DIRECTORY, 'db', 'ingest.sqlite'),
  ].find((f) => f.endsWith('.sqlite') && existsSync(f));
}
