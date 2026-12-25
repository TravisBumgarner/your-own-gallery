import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expandHome } from 'shared/path';

const MEDIA_RE =
  /\.(jpe?g|png|gif|bmp|tiff?|webp|mp4|mov|m4v|avi|mpe?g|mts|m2ts)$/i;
/** Human-readable list of the formats the pipeline ingests (mirrors
 * offline-processing/src/scan.ts VALID_IMAGE_EXTENSIONS). HEIC/RAW are skipped. */
export const SUPPORTED_IMAGE_FORMATS = 'JPG, PNG, GIF, BMP, TIFF, WebP';
// The "To Mobile Photo Gallery" preset renames every export to this suffix.
// Exported so the Lightroom import step moves ONLY preset exports (not any
// stray originals/sidecars that happen to share the folder).
export const VIEWING_RE = /_exported_for_viewing_locally\.[^.]+$/i;

// Single shared implementation (see shared/src/path.ts); re-exported so existing
// `import { expandHome } from './configFiles.js'` call sites keep working. The
// old local copy expanded `~user/foo` to `<home>/user/foo` — diverging from the
// pipeline's helper on the very same config paths.
export { expandHome };

/** Case-insensitive tab completion for a partial path. Expands ~, completes
 * against entries of the deepest existing parent. Directories only by default
 * (set `includeFiles` for fields that take a file, e.g. a backup zip). A single
 * dir match gets a trailing slash, a single file match doesn't; multiple matches
 * fill the common prefix; no match leaves the input unchanged. */
export function completePath(
  input: string,
  opts?: { includeFiles?: boolean },
): string {
  const expanded = expandHome(input);
  const slash = expanded.lastIndexOf('/');
  const dir = slash >= 0 ? expanded.slice(0, slash + 1) : './';
  const partial = (slash >= 0 ? expanded.slice(slash + 1) : expanded).toLowerCase();
  let entries: { name: string; isDir: boolean }[];
  try {
    entries = readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() || (opts?.includeFiles && e.isFile()))
      .map((e) => ({ name: e.name, isDir: e.isDirectory() }));
  } catch {
    return input;
  }
  const matches = entries.filter((e) =>
    e.name.toLowerCase().startsWith(partial),
  );
  if (matches.length === 0) return input;
  if (matches.length === 1) {
    const m = matches[0];
    return `${dir}${m.name}${m.isDir ? '/' : ''}`;
  }
  // Longest common prefix (case-insensitive), keeping the first match's casing.
  let common = matches[0].name;
  for (const m of matches.slice(1)) {
    let i = 0;
    while (
      i < common.length &&
      i < m.name.length &&
      common[i].toLowerCase() === m.name[i].toLowerCase()
    ) {
      i++;
    }
    common = common.slice(0, i);
  }
  return `${dir}${common}`;
}

/** Case-insensitive tab completion of `input` against a fixed candidate list
 * (e.g. installed model names). Single match fills fully; multiple fills the
 * longest common prefix; no match leaves the input unchanged. */
export function completeFromList(input: string, candidates: string[]): string {
  const lower = input.toLowerCase();
  const matches = candidates.filter((c) => c.toLowerCase().startsWith(lower));
  if (matches.length === 0) return input;
  if (matches.length === 1) return matches[0];
  let common = matches[0];
  for (const m of matches.slice(1)) {
    let i = 0;
    while (
      i < common.length &&
      i < m.length &&
      common[i].toLowerCase() === m[i].toLowerCase()
    ) {
      i++;
    }
    common = common.slice(0, i);
  }
  return common;
}

function listDir(dir: string) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** The Lightroom export preset the user imports, then exports with. */
export const LIGHTROOM_PRESET = path.join(
  ROOT,
  'lightroom-export-presets',
  'To Mobile Photo Gallery.lrtemplate',
);

const CLI_CACHE = path.join(ROOT, 'offline-processing', '.cli-cache');
const BACKEND_ENV = path.join(ROOT, 'backend', '.env');
/** Fixed staging inbox — photos awaiting ingestion live here, then move to the
 * _already_processed archive after ingest. Not a user setting; it's always
 * <repo root>/pending-ingestion. Mirrors offline-processing/src/config.ts. */
export const STAGING_DIR = path.join(ROOT, 'pending-ingestion');
// Native data layout (no container paths). Ingest writes here; publish reads it.
const DATA_DIR = path.join(ROOT, 'data');
const DEST_DIR = path.join(DATA_DIR, 'out');
const INGEST_DB = path.join(DATA_DIR, 'ingest.sqlite');
const SERVED_DB = path.join(DATA_DIR, 'served.sqlite');
// Text-embedding model cache. Must match offline-processing's modelCacheDir()
// (<DESTINATION_DIRECTORY>/../models/…) so the prefetch step and the server
// share one copy instead of each downloading their own.
const MODEL_CACHE_DIR = path.join(DATA_DIR, 'models', 'bge-small-en-v1.5');

// TEMPORARY (remove after the testing push): wipe ALL local state back to a
// fresh-checkout state so an end-to-end run can be repeated from zero. Removes
// config (.cli-cache, backend/.env), remembered selections, the whole data dir
// (ingest/served DBs, published output, model cache), and the shutdown marker.
// Does NOT touch node_modules or any remote/bucket data.
export function nukeEverything(): string[] {
  const targets = [
    CLI_CACHE,
    BACKEND_ENV,
    path.join(ROOT, '.orchestrator-prefs.json'),
    DATA_DIR,
    path.join(os.tmpdir(), 'photo-gallery-cleanup.json'),
  ];
  const removed: string[] = [];
  for (const p of targets) {
    try {
      if (existsSync(p)) {
        rmSync(p, { recursive: true, force: true });
        removed.push(p);
      }
    } catch {
      // best-effort
    }
  }
  return removed;
}

// Keys the pipeline can't run without. An older-format .cli-cache may exist yet
// lack these (they're written by the current writeConfigFiles) — checking only
// for file existence let such a cache crash deep in the run (loadConfig's zod
// parse) instead of failing the up-front setup gate.
const REQUIRED_CLI_KEYS = ['DESTINATION_DIRECTORY', 'DATABASE_URL'];

/** Setup is needed when a config file is missing OR is an older/partial format
 * lacking a required key — either way, run the (pre-filled) setup wizard. */
export function needsSetup(): boolean {
  if (!existsSync(CLI_CACHE) || !existsSync(BACKEND_ENV)) return true;
  const cli = parseEnvFile(CLI_CACHE);
  return REQUIRED_CLI_KEYS.some((k) => !cli[k]);
}

/** Count image files under `dir`, a few levels deep. */
function countImages(dir: string, depth = 4): number {
  let n = 0;
  for (const e of listDir(dir)) {
    if (e.isFile() && MEDIA_RE.test(e.name)) n++;
    else if (e.isDirectory() && depth > 0) {
      n += countImages(path.join(dir, e.name), depth - 1);
    }
  }
  return n;
}

/** Name of the post-ingest archive subfolder (mirrors scan.ts). */
const ARCHIVE_DIR_NAME = '_already_processed';

/** Count photos waiting in the staging inbox, excluding the processed archive —
 * what an ingest run would actually pick up. Used to stop a manual run that
 * would silently do nothing. */
export function countStagingPhotos(depth = 6): number {
  const walk = (dir: string, d: number): number => {
    let n = 0;
    for (const e of listDir(dir)) {
      if (e.isDirectory()) {
        if (e.name === ARCHIVE_DIR_NAME || d <= 0) continue;
        n += walk(path.join(dir, e.name), d - 1);
      } else if (e.isFile() && MEDIA_RE.test(e.name)) {
        n++;
      }
    }
    return n;
  };
  return walk(STAGING_DIR, depth);
}

/** Count exported viewing copies (*_exported_for_viewing_locally.*) anywhere
 * under `dir` — the dry test that the Lightroom export worked. Unbounded depth
 * to match prepareLightroom's recursive walk (which moves at any depth). */
export function countLightroomExports(dir: string): number {
  let n = 0;
  for (const e of listDir(dir)) {
    if (e.isFile() && VIEWING_RE.test(e.name)) n++;
    else if (e.isDirectory()) n += countLightroomExports(path.join(dir, e.name));
  }
  return n;
}

/** What a Create wipe would destroy, so the confirm can show its blast radius. */
export function blastRadius(): { photos: number; originals: number } {
  return {
    photos: countImages(path.join(DEST_DIR, 'images')),
    // Start over can only rebuild from the originals kept on this computer.
    originals: countImages(STAGING_DIR, 20),
  };
}

function parseEnvFile(p: string): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) out[m[1]] = m[2];
    }
  } catch {
    // missing file → no existing values
  }
  return out;
}

/** Current values from the config files, so setup can pre-fill them. */
export function loadExistingValues(): Record<string, string> {
  return { ...parseEnvFile(BACKEND_ENV), ...parseEnvFile(CLI_CACHE) };
}

/** One-time fix for configs written under the old Docker model: the pipeline
 * runs natively now, so host.docker.internal never resolves — rewrite it to
 * localhost. Returns true if anything changed. */
export function migrateConfig(): boolean {
  let changed = false;
  for (const p of [CLI_CACHE, BACKEND_ENV]) {
    try {
      const orig = readFileSync(p, 'utf8');
      let txt = orig.replaceAll('host.docker.internal', 'localhost');
      // Back-fill VISION_SERVER_HOST for configs written before it existed: the
      // Docker vision-server is published on localhost:8090 for native tasks.
      if (p === CLI_CACHE && !/^VISION_SERVER_HOST=/m.test(txt)) {
        txt = `${txt.replace(/\n?$/, '\n')}${VISION_SERVER_HOST_LINE}\n`;
      }
      // Back-fill MODEL_CACHE_DIR for backend configs written before content
      // search read it from env (it used to resolve against the cwd). The
      // backend now requires it, so without this an existing .env fails boot.
      if (p === BACKEND_ENV && !/^MODEL_CACHE_DIR=/m.test(txt)) {
        txt = `${txt.replace(/\n?$/, '\n')}MODEL_CACHE_DIR=${MODEL_CACHE_DIR}\n`;
      }
      if (txt !== orig) {
        writeFileSync(p, txt);
        changed = true;
      }
    } catch {
      // missing file → nothing to migrate
    }
  }
  return changed;
}

const VISION_SERVER_HOST_LINE = 'VISION_SERVER_HOST=http://localhost:8090';

export interface Field {
  key: string;
  label: string;
  default?: string;
  secret?: boolean;
  /** Render a select (instead of a text input) over these choices. */
  options?: { label: string; value: string }[];
  /** A filesystem path — enables case-insensitive Tab completion. */
  path?: boolean;
  /** Candidate values for Tab completion (e.g. installed model names). Resolved
   * when the field opens; Tab then completes against the returned list. */
  completions?: (v: Record<string, string>) => string[] | Promise<string[]>;
  when?: (v: Record<string, string>) => boolean;
  /** Return an error message to block advancing, or null when valid. May be
   * async (e.g. to check a model server). Receives values answered so far. */
  validate?: (
    value: string,
    values: Record<string, string>,
  ) => string | null | Promise<string | null>;
  /** One-line explanation shown under the prompt. A function can compute it
   * from the answers so far (e.g. list the models installed on the host). */
  hint?: string | ((v: Record<string, string>) => string | Promise<string>);
  /** Non-blocking warning (e.g. model may not fit in RAM). Shown on first
   * enter; a second enter on the same value proceeds anyway. */
  advise?: (
    value: string,
    values: Record<string, string>,
  ) => string | null | Promise<string | null>;
}

export const FIELDS: Field[] = [
  {
    key: 'MODEL_SERVER_HOST',
    label: 'Where’s the tagging model running?',
    default: 'http://localhost:11434',
    hint: 'Enter a URL. This computer: http://localhost:11434 (the default — I’ll start it for you). Another machine: run `./model-server` there first and paste the http:// address it prints (see offline-processing/README.md → “Run the models on another machine”).',
    validate: async (host) => {
      if (!host) return 'Required.';
      // Catch a non-URL (e.g. someone typing a phrase from the hint) before the
      // fetch below, which would otherwise fail as an unhelpful "can't reach".
      if (!/^https?:\/\//i.test(host)) {
        return `This needs a URL, not a name. For this computer use http://localhost:11434; for another machine paste the http:// address ./model-server printed there.`;
      }
      if (/localhost|127\.0\.0\.1|0\.0\.0\.0/.test(host)) return null; // local: started for you
      const h = host.replace(/\/+$/, '');
      try {
        // Any HTTP reply means it's reachable. A ./model-server gateway rejects
        // unauthenticated probes with 401/403 — that still means it's up; the
        // token is entered in the next step and used at run time.
        await fetch(`${h}/api/tags`, { signal: AbortSignal.timeout(4000) });
        return null;
      } catch {
        return `Can't reach ${h}. Use the http:// address ./model-server printed (the gateway is plain HTTP on :8443), and make sure it's still running.`;
      }
    },
  },
  {
    // Asked BEFORE the model so the model step can poll the (token-protected)
    // server for what's installed. Only a remote ./model-server gateway needs a
    // token; local Ollama doesn't.
    key: 'MODEL_SERVER_API_KEY',
    label: 'Gateway token',
    secret: true,
    default: '',
    when: (v) =>
      !/localhost|127\.0\.0\.1|0\.0\.0\.0/.test(v.MODEL_SERVER_HOST ?? 'localhost'),
    hint: 'The token ./model-server printed on the other machine.',
    validate: async (key, values) => {
      if (!key) return 'Required — the token ./model-server printed.';
      const host = (values.MODEL_SERVER_HOST ?? '').replace(/\/+$/, '');
      try {
        const res = await fetch(`${host}/api/tags`, {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(5000),
        });
        if (res.status === 401 || res.status === 403) {
          return 'Token rejected — check it against what ./model-server printed.';
        }
        return null; // accepted — the next step lists the installed models
      } catch {
        return null; // can't reach now — the host step already checked; don't block
      }
    },
  },
  {
    key: 'MODEL_SERVER_MODEL',
    label: 'Tagging model',
    default: '',
    completions: async (v) => {
      const host = (v.MODEL_SERVER_HOST || 'http://localhost:11434').replace(
        /\/+$/,
        '',
      );
      const key = v.MODEL_SERVER_API_KEY;
      try {
        const res = await fetch(`${host}/api/tags`, {
          headers: key ? { Authorization: `Bearer ${key}` } : undefined,
          signal: AbortSignal.timeout(4000),
        });
        const data = (await res.json()) as { models?: { name: string }[] };
        return (data.models ?? []).map((m) => m.name);
      } catch {
        return [];
      }
    },
    hint: async (v) => {
      const host = (v.MODEL_SERVER_HOST || 'http://localhost:11434').replace(
        /\/+$/,
        '',
      );
      const key = v.MODEL_SERVER_API_KEY;
      try {
        const res = await fetch(`${host}/api/tags`, {
          headers: key ? { Authorization: `Bearer ${key}` } : undefined,
          signal: AbortSignal.timeout(4000),
        });
        const data = (await res.json()) as { models?: { name: string }[] };
        const names = (data.models ?? []).map((m) => m.name);
        if (names.length)
          return `Installed on ${host}: ${names.join(', ')}  ·  more: https://ollama.com/library`;
        return `Nothing installed on ${host} yet  ·  browse https://ollama.com/library`;
      } catch {
        return 'Browse models: https://ollama.com/library';
      }
    },
    validate: async (model, values) => {
      const host = (values.MODEL_SERVER_HOST || 'http://localhost:11434').replace(
        /\/+$/,
        '',
      );
      const key = values.MODEL_SERVER_API_KEY;
      const local = /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(host);
      const base = (s: string) => s.split(':')[0];

      // What's installed on the host? (also called out in any error below)
      let names: string[] | null = null;
      try {
        const res = await fetch(`${host}/api/tags`, {
          headers: key ? { Authorization: `Bearer ${key}` } : undefined,
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = (await res.json()) as { models?: { name: string }[] };
          names = (data.models ?? []).map((m) => m.name);
        }
      } catch {
        names = null; // server down / unreachable
      }
      const installed =
        names && names.length ? ` Installed: ${names.join(', ')}.` : '';

      if (!model) return `Required.${installed}`;
      if (names?.some((n) => n === model || base(n) === base(model))) return null;

      if (!local) {
        // Reachable + token good but model not in the list → real "not installed".
        if (names) return `"${model}" not on ${host}.${installed}`;
        return null; // couldn't list (unreachable) — accept; runtime verifies
      }

      // Local + not installed: confirm it's a real model before the preflight
      // tries to pull it — catches typos/gibberish.
      if (model.includes('/')) return null; // namespaced; can't easily verify
      try {
        const reg = await fetch(`https://ollama.com/library/${base(model)}`, {
          signal: AbortSignal.timeout(4000),
        });
        if (reg.status === 404) {
          return `"${model}" isn't a known Ollama model — see https://ollama.com/library.${installed}`;
        }
      } catch {
        // offline / can't verify → allow (preflight will catch a bad pull)
      }
      return null;
    },
    advise: async (model, values) => {
      if (!model) return null;
      const host = (values.MODEL_SERVER_HOST || 'http://localhost:11434').replace(
        /\/+$/,
        '',
      );
      const key = values.MODEL_SERVER_API_KEY;
      try {
        const res = await fetch(`${host}/api/tags`, {
          headers: key ? { Authorization: `Bearer ${key}` } : undefined,
          signal: AbortSignal.timeout(5000),
        });
        const data = (await res.json()) as {
          models?: { name: string; size?: number }[];
        };
        const base = (s: string) => s.split(':')[0];
        const entry = (data.models ?? []).find(
          (m) => m.name === model || base(m.name) === base(model),
        );
        if (!entry?.size) return null;
        const modelGB = entry.size / 1e9;
        const ramGB = os.totalmem() / 1e9;
        // Weights (~disk size) + KV cache/overhead need to fit; risky past ~65%.
        if (modelGB > ramGB * 0.65) {
          return `${modelGB.toFixed(1)} GB model vs ${ramGB.toFixed(0)} GB RAM — likely to run out of memory and get killed. Consider a smaller model. Enter again to try anyway.`;
        }
        return null;
      } catch {
        return null; // advisory only; never block on a failed check
      }
    },
  },
  {
    // Local Ollama only — a remote model server sets its own parallelism when
    // ./model-server launches it on the other machine. Ollama serves this many
    // tagging requests at once; higher is faster if the GPU/VRAM can take it,
    // too high OOMs. Only applies when the CLI starts Ollama (an already-running
    // Ollama keeps whatever it was launched with).
    key: 'OLLAMA_NUM_PARALLEL',
    label: 'Parallel tagging requests',
    default: '1',
    when: (v) =>
      /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(v.MODEL_SERVER_HOST ?? 'localhost'),
    hint: 'How many images Ollama tags at once. Raise it if tagging is slow and the GPU has headroom; lower it if Ollama runs out of memory.',
    validate: (val) =>
      /^[1-9]\d*$/.test(val.trim()) ? null : 'Enter a whole number ≥ 1.',
  },
  {
    key: 'APP_PASSWORD',
    label: 'Gallery password',
    secret: true,
    hint: 'For the gallery served on this computer. Your site’s password is in .env on the server.',
  },
];

/** Field defs that apply given the values collected so far. */
export function applicableFields(values: Record<string, string>): Field[] {
  return FIELDS.filter((f) => !f.when || f.when(values));
}

/** Write .cli-cache (pipeline) and backend/.env (serving) from setup answers. */
export function writeConfigFiles(v: Record<string, string>): {
  cliCache: string;
  backendEnv: string;
} {
  // A remote ./model-server gateway fronts BOTH the tagging LLM and the
  // vision-server (faces/dogs) on one token-protected URL, so point the vision
  // server at the same host+token. Local keeps the Docker vision-server on :8090.
  const remote = !/localhost|127\.0\.0\.1|0\.0\.0\.0/.test(
    v.MODEL_SERVER_HOST ?? 'localhost',
  );
  const visionHost = remote ? v.MODEL_SERVER_HOST : 'http://localhost:8090';

  const cliCache = `${[
    `DESTINATION_DIRECTORY=${DEST_DIR}`,
    `DATABASE_URL=${INGEST_DB}`,
    `VISION_SERVER_HOST=${visionHost}`,
    remote && v.MODEL_SERVER_API_KEY
      ? `VISION_SERVER_API_KEY=${v.MODEL_SERVER_API_KEY}`
      : '',
    `MODEL_SERVER_HOST=${v.MODEL_SERVER_HOST}`,
    `MODEL_SERVER_MODEL=${v.MODEL_SERVER_MODEL ?? ''}`,
    v.MODEL_SERVER_API_KEY ? `MODEL_SERVER_API_KEY=${v.MODEL_SERVER_API_KEY}` : '',
    // Local Ollama parallelism (preflight passes it when it starts Ollama);
    // omitted for a remote host, which manages its own.
    v.OLLAMA_NUM_PARALLEL ? `OLLAMA_NUM_PARALLEL=${v.OLLAMA_NUM_PARALLEL}` : '',
  ]
    .filter(Boolean)
    .join('\n')}\n`;

  // Serving on this computer only — the site has its own .env on the server.
  const backendEnv = `${[
    'PORT=8084',
    'NODE_ENV=production',
    `DATABASE_URL=${SERVED_DB}`,
    `SESSION_SECRET=${randomBytes(32).toString('hex')}`,
    `APP_PASSWORD=${v.APP_PASSWORD}`,
    'CORS_ORIGIN=*',
    `STORAGE_URL=file://${DEST_DIR}`,
    `MODEL_CACHE_DIR=${MODEL_CACHE_DIR}`,
  ]
    .filter(Boolean)
    .join('\n')}\n`;

  writeFileSync(CLI_CACHE, cliCache);
  writeFileSync(BACKEND_ENV, backendEnv);
  // The staging inbox is a fixed location; create it so manual ingestion has a
  // folder to drop photos into right after setup.
  mkdirSync(STAGING_DIR, { recursive: true });
  return { cliCache: CLI_CACHE, backendEnv: BACKEND_ENV };
}
