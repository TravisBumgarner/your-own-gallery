import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load .env relative to this file (src/config.ts or dist/config.js → ../.env),
// NOT the cwd — the NFSN daemon starts the server without cd'ing into the app
// dir, so a cwd-based lookup would silently find no env and fail validation.
dotenv.config({
  path: path.join(path.dirname(fileURLToPath(import.meta.url)), '../.env'),
});

// Validated at boot so a half-configured deploy fails immediately with a clear
// list of what's missing, not at the first request.
const schema = z.object({
  PORT: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  NODE_ENV: z.string().default('production'),
  SESSION_SECRET: z.string().min(1),
  APP_PASSWORD: z.string().min(1),
  // Where the text-embedding model (bge-small-en-v1.5) is cached on disk. Must
  // be absolute for the same reason .env is loaded by path above: the daemon
  // doesn't cd, so a relative path resolves against an arbitrary cwd — and a
  // miss there means a silent 33MB HuggingFace download at first search, into
  // a directory that may not even be writable.
  MODEL_CACHE_DIR: z.string().min(1),
  // The published gallery (photos, thumbnails and database) on this disk.
  STORAGE_URL: z
    .string({
      required_error: 'Set it to the gallery folder, e.g. file://../data/out',
    })
    .startsWith('file://', 'Must start with file://'),
  // Photos and videos come from Cloudflare R2 when these are set, otherwise from
  // STORAGE_URL (local development). The key only needs to read.
  R2_ACCOUNT_ID: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_READ_KEY_ID: z.string().optional(),
  R2_READ_SECRET: z.string().optional(),
});

export type Config = z.infer<typeof schema>;

function loadConfig(): Config {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    console.error('✖ Invalid backend configuration (backend/.env):');
    for (const issue of result.error.issues) {
      console.error(
        `   ${issue.path.join('.') || '(config)'}: ${issue.message}`,
      );
    }
    console.error('  Fix backend/.env, then restart.');
    process.exit(1);
  }
  return result.data;
}

export const config = loadConfig();
