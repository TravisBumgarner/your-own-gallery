#!/usr/bin/env tsx
import React from 'react';
import { render } from 'ink';
import { App } from './App.js';
import { resetCleanup, stopServices } from './cleanup.js';
import { ensureConfig, migrateConfig, nukeEverything } from './configFiles.js';
import { killAll } from './exec.js';

// TEMPORARY testing flag (remove later): reset to a fresh-checkout state, then
// continue into a clean first-run setup. Handled before anything reads config.
if (process.argv.includes('--nuke-everything')) {
  const removed = nukeEverything();
  console.log('🧨  --nuke-everything: reset to a fresh state (temporary flag).');
  if (removed.length) for (const p of removed) console.log(`   removed ${p}`);
  else console.log('   (nothing to remove — already clean)');
  console.log('');
}

// Tell pipeline tasks they're driven by this UI, so progress.ts emits structured
// status/summary lines the Runner renders (instead of plain-text logging).
process.env.PG_UI = '1';

// Fix configs written under the old Docker model (host.docker.internal → localhost).
if (migrateConfig()) {
  console.log('Updated config: host.docker.internal → localhost (now native).');
}

ensureConfig();

// Clear any stale services marker so shutdown only stops what THIS run starts.
resetCleanup();

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`ingest-and-sync — Your Own Gallery orchestrator

Usage:
  ./ingest-and-sync            Run the Source → Process → Sync wizard
  ./ingest-and-sync --nuke-everything   TEMP: wipe all local state, start fresh
  ./ingest-and-sync --help     Show this help

Your answers are remembered — just press enter through them.`);
  process.exit(0);
}

// Graceful shutdown: whatever ends the app — a finished run, a failed step, a
// signal, or an uncaught error — first tears down every spawned task (the
// running pipeline step and/or the label-app server) so nothing is orphaned.
// Idempotent: only the first call does the teardown.
let app: ReturnType<typeof render> | null = null;
let shuttingDown = false;
function shutdown(code: number, headline: string): void {
  if (!shuttingDown) {
    shuttingDown = true;
    // Stop Ink's render loop first (it freezes the last frame), otherwise the
    // messages below get overdrawn by the next redraw.
    app?.unmount();
    console.log(headline);
    killAll(); // running step + label-app server (whole process trees)
    stopServices(); // vision-server + our Ollama; prints a line per service it stops
    console.log('Shutdown complete.');
  }
  process.exit(code);
}

app = render(<App />);

// Register AFTER render: Ink clears existing signal listeners while it mounts, so
// handlers added before render() get silently wiped. A safety net for signals
// outside Ink's own handling — when it's in raw mode (any menu, or the Runner's
// q-to-stop input) it intercepts Ctrl-C and exits via the waitUntilExit path.
process.once('SIGINT', () => shutdown(130, '\n⏹  Cancelled (Ctrl-C) — cleaning up…'));
process.once('SIGTERM', () => shutdown(143, '\n⏹  Terminated — cleaning up…'));
process.once('SIGHUP', () => shutdown(129, '\n⏹  Hang-up — cleaning up…'));
process.on('uncaughtException', (err) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  shutdown(1, '\n✖  Unexpected error — cleaning up…');
});
process.on('unhandledRejection', (err) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  shutdown(1, '\n✖  Unexpected error — cleaning up…');
});

app
  .waitUntilExit()
  .then(() => shutdown(0, '\n✓  Done — cleaning up…'))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    shutdown(1, '\n✖  A step failed — cleaning up…');
  });
