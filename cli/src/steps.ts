import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDeployParams } from './deployParams.js';

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
export const OP_DIR = path.join(ROOT, 'offline-processing');

export interface Spec {
  cmd: string;
  args: string[];
  cwd: string;
  /** Extra env merged over the parent's (e.g. deploy params for a script). */
  env?: Record<string, string>;
}

export interface Step {
  id: string;
  label: string;
  spec: Spec;
}

/** A pipeline task: a native subprocess in the offline-processing workspace
 * (reads config from .cli-cache there). No container. */
function task(id: string, label: string): Step {
  return { id, label, spec: { cmd: 'npm', args: ['run', id], cwd: OP_DIR } };
}

/** Runs first when tagging: ensure Ollama is up and the model is here (installs,
 * starts and downloads for a local host), failing fast before any ingest work. */
function preflightModelStep(): Step {
  return {
    id: 'preflight-model',
    label: 'Set up tagging (Ollama)',
    spec: {
      cmd: 'npx',
      args: ['tsx', path.join(ROOT, 'cli/src/preflightModel.ts')],
      cwd: ROOT,
    },
  };
}

/** The one Docker touch: bring up the Python detection sidecar, only when
 * faces/dogs are requested. */
function visionServerStep(): Step {
  return {
    id: 'vision-server',
    label: 'Start detection service (Docker)',
    spec: {
      cmd: 'npx',
      args: ['tsx', path.join(ROOT, 'cli/src/ensureVisionServer.ts')],
      cwd: ROOT,
    },
  };
}

/** One of the deploy/ scripts, run against the saved server. */
function serverScript(id: string, label: string, args: string[]): Step {
  return {
    id,
    label,
    spec: { cmd: 'bash', args, cwd: ROOT, env: loadDeployParams() },
  };
}

/** Send the published gallery to the site and restart it. */
export function pushStep(): Step {
  return serverScript('push', 'Update your site', ['deploy/push.sh']);
}

/** Move photos from an import-from folder into the staging inbox. */
export function importStep(importDir: string): Step {
  return {
    id: 'import-photos',
    label: 'Import photos into staging',
    spec: {
      cmd: 'npx',
      args: ['tsx', path.join(ROOT, 'cli/src/importPhotos.ts'), importDir],
      cwd: ROOT,
    },
  };
}

/** Copy videos queued from the photo library into the staging inbox. */
export function copyVideosStep(): Step {
  return {
    id: 'copy-videos',
    label: 'Copy videos from your library',
    spec: {
      cmd: 'npx',
      args: ['tsx', path.join(ROOT, 'cli/src/copyVideos.ts')],
      cwd: ROOT,
    },
  };
}

/** Move processed originals out of staging into _already_processed. */
export function archiveStep(): Step {
  return {
    id: 'archive',
    label: 'Archive processed originals',
    spec: {
      cmd: 'npx',
      args: ['tsx', path.join(ROOT, 'cli/src/archivePhotos.ts')],
      cwd: ROOT,
    },
  };
}

/** When the gallery here was last checked against the site, or null if it never
 * was (or hasn't finished downloading). */
export function galleryCheckedAt(): number | null {
  try {
    return statSync(path.join(ROOT, 'data', '.gallery-verified')).mtimeMs;
  } catch {
    return null;
  }
}

/** Runs at launch, unless it was done before and you skip it: the site is reachable and its whole
 * gallery is here, so ingest can tell new photos from ones it already has. */
export function gallerySteps(): Step[] {
  return [
    serverScript('check-site', 'Check your site', ['deploy/pull.sh', '--check']),
    serverScript('pull', 'Download and verify the gallery', ['deploy/pull.sh']),
  ];
}

/** Everything the run depends on, tried for real before any file is touched. */
export function checkSteps(): Step[] {
  return [
    serverScript('check-site', 'Check your site', [
      'deploy/pull.sh',
      '--check',
      '--current',
    ]),
    task('check-storage', 'Check storage'),
    preflightModelStep(),
    visionServerStep(),
    task('check-models', 'Test tagging and detection'),
  ];
}

/** The full compute pipeline — always tag + faces + dogs (no per-task picking).
 * `bringIn` are the steps that fill the staging inbox, run once the database and
 * search model are known to be fine. */
export function processSteps(bringIn: Step[]): Step[] {
  const steps: Step[] = [];
  // Seed the working DB from the published backup if missing (fresh machine that
  // pulled data/out).
  steps.push(task('restore', 'Restore database from backup'));
  steps.push(task('migrate', 'Prepare database')); // idempotent
  steps.push(task('prefetch-embedder', 'Preparing search'));
  steps.push(...bringIn);
  // Always ingest: a no-op when staging is empty (dedup by content hash), so it
  // safely picks up new photos and resumes after an interruption.
  steps.push(task('ingest', 'Ingest photos'));
  steps.push(task('tag-preview', 'Tag the first 5 for you to check'));
  steps.push(task('tag', 'Tagging photos'));
  steps.push(task('detect-faces', 'Detect faces'));
  steps.push(task('cluster-faces', 'Cluster faces'));
  steps.push(task('detect-dogs', 'Detect dogs'));
  steps.push(task('cluster-dogs', 'Cluster dogs'));
  steps.push(task('reapply-labels', 'Restoring your labels'));
  return steps;
}

/** Publish runs after labeling so newly-named clusters are included. */
export function publishStep(): Step {
  return task('publish', 'Publishing');
}

/** Push images + thumbnails to the storage backend. Runs after publish (which
 * handles the DB + labels). A near no-op when STORAGE_URL is collocated with
 * DESTINATION_DIRECTORY, but the only thing that gets media to a remote store —
 * without it, a non-collocated gallery 404s every photo. */
export function syncMediaStep(): Step {
  return task('upload-media', 'Upload photos and videos');
}
