import fs, { openAsBlob } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { type R2, r2From, signedUrl } from 'shared/r2';
import { fmtDuration, status, summary } from '@/progress.js';

// Photos, videos and thumbnails live in Cloudflare R2:
//   media.ts check           the bucket answers
//   media.ts push            upload what's new or changed (never deletes)
//   media.ts pull [--exact]  download what's missing. --exact also replaces
//                            files whose size differs (an unfinished gallery).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'data/out');
const FOLDERS = ['images', 'thumbnails'];
const AT_ONCE = 16;
const TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.mp4': 'video/mp4',
};

/** File sizes by name, e.g. "images/abc.jpg". */
type Files = Map<string, number>;

/** Tries again after a dropped connection or a busy server. */
async function request(url: () => string, init?: () => Promise<RequestInit>) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url(), {
        ...(await init?.()),
        signal: AbortSignal.timeout(15 * 60_000),
      });
      if (res.ok) return res;
      const code = (await res.text()).match(/<Code>(.*?)<\/Code>/)?.[1];
      const error = new Error(`R2 answered ${res.status} ${code ?? ''}`.trim());
      if (res.status < 500 && res.status !== 429) {
        throw Object.assign(error, { final: true });
      }
      throw error;
    } catch (err) {
      if (attempt === 5 || (err as { final?: boolean }).final) throw err;
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
}

async function remoteFiles(r2: R2): Promise<Files> {
  const files: Files = new Map();
  for (const folder of FOLDERS) {
    let next: string | undefined;
    do {
      const query: Record<string, string> = {
        'list-type': '2',
        prefix: `${folder}/`,
        ...(next ? { 'continuation-token': next } : {}),
      };
      const xml = await (
        await request(() => signedUrl(r2, 'GET', '', { query }))
      ).text();
      for (const [, item] of xml.matchAll(/<Contents>(.*?)<\/Contents>/gs)) {
        const key = item.match(/<Key>(.*?)<\/Key>/s)?.[1] ?? '';
        files.set(unescapeXml(key), Number(item.match(/<Size>(\d+)</)?.[1]));
      }
      const token = xml.match(/<NextContinuationToken>(.*?)</)?.[1];
      next = token && unescapeXml(token);
      status(`listing your photos (${files.size.toLocaleString()} so far)`);
    } while (next);
  }
  return files;
}

const unescapeXml = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');

function localFiles(): Files {
  const files: Files = new Map();
  for (const folder of FOLDERS) {
    const dir = path.join(OUT, folder);
    if (!fs.existsSync(dir)) continue;
    for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!e.isFile() || e.name.startsWith('.') || e.name.endsWith('.part')) continue;
      const file = path.join(e.parentPath, e.name);
      files.set(path.relative(OUT, file), fs.statSync(file).size);
    }
  }
  return files;
}

/** Do `work` on every file, a few at a time, showing overall progress. */
async function each(
  todo: [string, number][],
  work: (key: string) => Promise<void>,
): Promise<void> {
  const bytes = todo.reduce((sum, [, size]) => sum + size, 0);
  const began = Date.now();
  let files = 0;
  let done = 0;
  const show = () => {
    const secs = (Date.now() - began) / 1000;
    const rate = done / secs;
    const left =
      secs > 5 && rate > 0
        ? ` · ${(rate / 1e6).toFixed(1)} MB/s · ${fmtDuration((bytes - done) / rate)} left`
        : '';
    status(
      `${Math.floor((100 * done) / (bytes || 1))}% · ${files.toLocaleString()} / ${todo.length.toLocaleString()} files · ${(done / 1e9).toFixed(2)} / ${(bytes / 1e9).toFixed(2)} GB${left}`,
    );
  };
  const timer = setInterval(show, 1000);
  const queue = todo.values();
  try {
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        for (const [key, size] of queue) {
          await work(key);
          files++;
          done += size;
        }
      }),
    );
  } finally {
    clearInterval(timer);
  }
}

async function push(r2: R2): Promise<void> {
  const remote = await remoteFiles(r2);
  const todo = [...localFiles()].filter(([key, size]) => remote.get(key) !== size);
  await each(todo, async (key) => {
    const file = path.join(OUT, key);
    await request(
      () => signedUrl(r2, 'PUT', key),
      async () => ({
        method: 'PUT',
        body: await openAsBlob(file),
        headers: {
          'content-type':
            TYPES[path.extname(key).toLowerCase()] ?? 'application/octet-stream',
          'cache-control': 'private, max-age=31536000, immutable',
        },
      }),
    );
  });
  // Ask again rather than trust the uploads: the site is about to rely on them.
  const after = await remoteFiles(r2);
  const missing = [...localFiles()].filter(([key, size]) => after.get(key) !== size);
  if (missing.length) {
    throw new Error(`${missing.length} files didn’t arrive. Run it again.`);
  }
  summary(
    `${todo.length.toLocaleString()} uploaded · all ${after.size.toLocaleString()} there`,
  );
}

async function pull(r2: R2, exact: boolean): Promise<void> {
  const remote = await remoteFiles(r2);
  if (exact && remote.size === 0) {
    throw new Error('The site has a gallery, but there are no photos in R2.');
  }
  const missing = () => {
    const local = localFiles();
    return [...remote].filter(([key, size]) =>
      exact ? local.get(key) !== size : !local.get(key) && size > 0,
    );
  };
  const todo = missing();
  await each(todo, async (key) => {
    const file = path.join(OUT, key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const res = await request(() => signedUrl(r2, 'GET', key));
    if (!res.body) throw new Error(`${key} came back empty`);
    // Renamed once complete, so a half-downloaded file never looks finished.
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(`${file}.part`));
    fs.renameSync(`${file}.part`, file);
  });
  const left = missing().length;
  if (left) throw new Error(`${left} files are still missing. Run it again.`);
  summary(
    `all ${remote.size.toLocaleString()} files here (${todo.length.toLocaleString()} downloaded)`,
  );
}

async function main() {
  dotenv.config({ path: path.join(ROOT, '.r2.env'), quiet: true });
  const r2 = r2From(process.env, 'WRITE');
  if (!r2) {
    throw new Error('The R2 keys are missing from .r2.env (see deploy/README.md).');
  }
  const [command, flag] = process.argv.slice(2);
  if (command === 'push') await push(r2);
  else if (command === 'pull') await pull(r2, flag === '--exact');
  else if (command === 'check') {
    const query = { 'list-type': '2', 'max-keys': '1' };
    await request(() => signedUrl(r2, 'GET', '', { query }));
  } else throw new Error('Usage: media.ts check | push | pull [--exact]');
}

main().catch((err) => {
  console.error(`✖ ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
