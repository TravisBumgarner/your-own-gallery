import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { markOllama } from './cleanup.js';

// Runs first when tagging is selected. For a LOCAL model server it does the
// work: installs Ollama if it's missing, starts it, and downloads the model if
// it isn't here yet. For a remote host it only checks (can't manage another machine).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CLI_CACHE = path.join(ROOT, 'offline-processing', '.cli-cache');

// Runner (Runner.tsx) turns a line with this prefix into the step's persistent
// one-line summary (the "— …" suffix). Plain logs only show while the step runs.
const SUMMARY_PREFIX = '@@PG_SUMMARY@@';
const summary = (msg: string) => console.log(`${SUMMARY_PREFIX} ${msg}`);

// Live text beside the running step.
const status = (msg: string) => console.log(`@@PG_STATUS@@ ${msg}`);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isLocal = (host: string) => /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(host);
const ollamaInstalled = () =>
  spawnSync('ollama', ['--version'], { stdio: 'ignore' }).status === 0;

function readCliCache(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (const line of readFileSync(CLI_CACHE, 'utf8').split('\n')) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) out[m[1]] = m[2];
    }
  } catch {
    // no config yet
  }
  return out;
}

async function tags(host: string, key?: string): Promise<string[] | null> {
  try {
    const res = await fetch(`${host}/api/tags`, {
      headers: key ? { Authorization: `Bearer ${key}` } : undefined,
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null; // e.g. a remote gateway rejecting a bad/absent token
    const data = (await res.json()) as { models?: { name: string }[] };
    return (data.models ?? []).map((m) => m.name);
  } catch {
    return null;
  }
}

/** Install Ollama with Homebrew, when that's here. */
function installOllama(): boolean {
  if (spawnSync('brew', ['--version'], { stdio: 'ignore' }).status !== 0)
    return false;
  status('installing Ollama (first time only)');
  spawnSync('brew', ['install', 'ollama'], { stdio: 'inherit' });
  return ollamaInstalled();
}

/** Download a model through the running Ollama, showing progress. An
 * interrupted download carries on from where it stopped. Null when it worked. */
async function pullModel(host: string, model: string): Promise<string | null> {
  try {
    const res = await fetch(`${host}/api/pull`, {
      method: 'POST',
      body: JSON.stringify({ model }),
    });
    if (!res.ok || !res.body) return (await res.text()) || `error ${res.status}`;
    const decoder = new TextDecoder();
    let buffered = '';
    let shown = '';
    let done = false;
    for await (const chunk of res.body) {
      buffered += decoder.decode(chunk, { stream: true });
      const lines = buffered.split('\n');
      buffered = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const p = JSON.parse(line) as {
          status?: string;
          error?: string;
          total?: number;
          completed?: number;
        };
        if (p.error) return p.error;
        if (p.status === 'success') done = true;
        // The small files that come with a model aren't worth showing.
        if (!p.total || p.total < 50e6) continue;
        const text = `downloading ${model} (first time only) · ${Math.floor((100 * (p.completed ?? 0)) / p.total)}% of ${(p.total / 1e9).toFixed(1)} GB`;
        if (text !== shown) status(text);
        shown = text;
      }
    }
    return done ? null : 'the download stopped early';
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

function die(...lines: string[]): never {
  for (const l of lines) console.error(l);
  process.exit(1);
}

async function main() {
  const cfg = readCliCache();
  const model = cfg.MODEL_SERVER_MODEL;
  if (!model) {
    console.log('No model configured — skipping tagging preflight.');
    return;
  }
  const host = (cfg.MODEL_SERVER_HOST || 'http://localhost:11434').replace(
    /\/+$/,
    '',
  );
  // Remote ./model-server gateway requires this bearer token; local Ollama ignores it.
  const key = cfg.MODEL_SERVER_API_KEY || undefined;
  // How many tagging requests Ollama serves at once (local only). Applied when
  // WE start Ollama below; a passthrough for an already-running one.
  const numParallel = cfg.OLLAMA_NUM_PARALLEL;

  // 1. Ensure the server is reachable.
  let installed = await tags(host, key);
  if (installed !== null && isLocal(host) && numParallel) {
    // Env only takes effect at launch, and this Ollama is already up — so its
    // parallelism is whatever it was started with, not necessarily this value.
    console.log(
      `Ollama is already running — OLLAMA_NUM_PARALLEL=${numParallel} only applies when it's (re)started. Quit Ollama and re-run to apply it.`,
    );
  }
  if (installed === null) {
    if (!isLocal(host)) {
      die(
        `Model server unreachable at ${host} (remote).`,
        'Check ./model-server is still running there and the token is right.',
      );
    }
    if (!ollamaInstalled() && !installOllama()) {
      die(
        'Couldn’t install Ollama, which does the tagging on this computer.',
        'Install it from https://ollama.com/download, then try again.',
      );
    }
    console.log(
      `Starting Ollama…${numParallel ? ` (OLLAMA_NUM_PARALLEL=${numParallel})` : ''}`,
    );
    // We started it (it wasn't already up) — record the pid so shutdown stops
    // our Ollama, and only ours.
    const ollama = spawn('ollama', ['serve'], {
      detached: true,
      stdio: 'ignore',
      env: numParallel
        ? { ...process.env, OLLAMA_NUM_PARALLEL: numParallel }
        : process.env,
    });
    if (ollama.pid) markOllama(ollama.pid);
    ollama.unref();
    for (let i = 0; i < 30 && installed === null; i++) {
      await sleep(1000);
      installed = await tags(host, key);
    }
    if (installed === null) die('Ollama did not come up after 30s.');
    console.log('Ollama is up.');
  }

  // 2. Resolve to the EXACT installed tag — Ollama only auto-resolves a bare
  // name to :latest, so `qwen3-vl` won't match an installed `qwen3-vl:8b`.
  const base = (s: string) => s.split(':')[0];
  const resolveName = (list: string[]): string | null => {
    if (list.includes(model)) return model;
    // A name with a tag means exactly that one: qwen3-vl:8b-instruct isn't
    // qwen3-vl:8b, which thinks for a minute about every photo.
    if (model.includes(':')) return null;
    if (list.includes(`${model}:latest`)) return model;
    const variants = list.filter((n) => base(n) === base(model));
    return variants.length === 1 ? variants[0] : null;
  };

  let resolved = resolveName(installed);
  if (resolved === null) {
    const variants = installed.filter((n) => base(n) === base(model));
    if (!model.includes(':') && variants.length > 1) {
      die(
        `Multiple "${base(model)}" tags installed: ${variants.join(', ')}.`,
        'Enter the exact one.',
      );
    }
    if (!isLocal(host)) {
      die(`Model "${model}" not on ${host} — pull it there: ollama pull ${model}`);
    }
    const problem = await pullModel(host, model);
    if (problem) die(`Couldn’t download the model "${model}": ${problem}`);
    resolved = resolveName((await tags(host, key)) ?? []);
    if (!resolved) die(`"${model}" still not available after pull.`);
  }

  // The tag task resolves the exact tag at call time — config stays as typed.
  // Emit as the step summary so the host/IP stays visible in the checklist.
  summary(`${resolved} online at ${host}`);
}

main();
