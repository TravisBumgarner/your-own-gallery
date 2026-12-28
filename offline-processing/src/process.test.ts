import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { endExiftool } from '@/exif.js';
import { processImage } from '@/process.js';

let dir: string;
const at = (...parts: string[]) => path.join(dir, ...parts);

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gallery-import-test-'));
  for (const name of ['in/a', 'in/b', 'images', 'thumbnails']) {
    await fs.mkdir(at(name), { recursive: true });
  }
});

afterAll(async () => {
  await endExiftool();
  await fs.rm(dir, { recursive: true });
});

const run = (file: string, known: Set<string>) =>
  processImage(at('in', file), at('in'), at('images'), at('thumbnails'), known);

describe('processImage', () => {
  it('adds a photo once when an import holds two copies', async () => {
    const image = (background: string) =>
      sharp({ create: { width: 60, height: 40, channels: 3, background } })
        .jpeg()
        .toBuffer();
    const red = await image('red');
    await fs.writeFile(at('in/a/one.jpg'), red);
    await fs.writeFile(at('in/b/copy.jpg'), red);
    await fs.writeFile(at('in/b/later.jpg'), red);
    await fs.writeFile(at('in/b/other.jpg'), await image('blue'));

    const known = new Set<string>();
    // The first three at the same time, as in an import batch.
    const batch = await Promise.all(
      ['a/one.jpg', 'b/copy.jpg', 'b/other.jpg'].map((f) => run(f, known)),
    );
    expect(batch.slice(0, 2).filter(Boolean)).toHaveLength(1);
    expect(batch[2]?.filename).toBe('other.jpg');
    expect(await run('b/later.jpg', known)).toBeNull();
    expect(await fs.readdir(at('images'))).toHaveLength(2);
  });

  it('does not count a photo that failed as known', async () => {
    await fs.writeFile(at('in/a/broken.jpg'), 'not a photo');
    const known = new Set<string>();
    await expect(run('a/broken.jpg', known)).rejects.toThrow();
    expect(known.size).toBe(0);
  });
});
