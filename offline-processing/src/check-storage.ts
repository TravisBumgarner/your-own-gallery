import { createStorage } from 'shared/storage';
import { loadConfig, storageUrl } from './config.js';
import { summary } from './progress.js';

// Up-front check of the gallery folder on this computer, where a run puts its
// results before they are published: write, read back and delete a file BEFORE
// the hours-long tag/detect work, so a full or read-only disk fails fast. The
// site and the online photo storage are checked by deploy/pull.sh --check.
async function main() {
  const config = loadConfig();
  const url = storageUrl(config);

  console.log('--- Check the gallery folder on this computer ---');
  console.log(`  Folder: ${url}`);

  const storage = await createStorage(url);
  const key = '.ingest-write-check';
  const probe = Buffer.from(`write-check ${new Date().toISOString()}`);
  try {
    await storage.put(key, probe);
    const back = await storage.get(key);
    if (!back.equals(probe))
      throw new Error('read-back did not match what was written');
    await storage.delete(key);
  } catch (err) {
    console.error(
      `\nCan’t write to the gallery folder on this computer (${url}).`,
    );
    console.error(`  ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  console.log('  Writable.');
  summary('gallery folder on this computer is writable');
}

main().catch((err) => {
  console.error('Storage check failed:', err);
  process.exit(1);
});
