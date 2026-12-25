import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import React from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import SelectInput from 'ink-select-input';
import { useEffect, useMemo, useState } from 'react';
import {
  blastRadius,
  completePath,
  countLightroomExports,
  countStagingPhotos,
  expandHome,
  needsSetup,
} from './configFiles.js';
import { ConfigStep } from './ConfigStep.js';
import { hasSavedDeployParams, loadDeployParams } from './deployParams.js';
import { LabelStep } from './LabelStep.js';
import { type Latest, latestInGallery } from './latestPhoto.js';
import { loadPrefs, savePrefs } from './prefs.js';
import { Runner } from './Runner.js';
import { type ExportScan, scanExport } from './scanExport.js';
import { ServerSettings } from './ServerSettings.js';
import { ServeStep } from './ServeStep.js';
import { Setup } from './Setup.js';
import {
  archiveStep,
  clearStartOverMarker,
  copyVideosStep,
  gallerySteps,
  importStep,
  processSteps,
  publishStep,
  pushStep,
  type RunMode,
  storageCheckStep,
  syncMediaStep,
} from './steps.js';
import { TextField } from './TextField.js';
import {
  loadVideoCopies,
  queueVideos,
  scanVideos,
  type VideoScan,
} from './videoImport.js';

type Screen =
  | 'firstRun'
  | 'setup'
  | 'download'
  | 'download-stopped'
  | 'start'
  | 'import'
  | 'import-confirm'
  | 'videos'
  | 'videos-since'
  | 'videos-confirm'
  | 'server'
  | 'run-pre'
  | 'label'
  | 'run-post'
  | 'done'
  | 'settings'
  | 'serve'
  | 'config'
  | 'create-confirm';

/** Open a URL in the browser (best-effort; it's shown on screen anyway). */
function openUrl(url: string): void {
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]];
  try {
    spawn(cmd as string, args as string[], {
      stdio: 'ignore',
      detached: true,
    }).unref();
  } catch {
    // no opener — the URL is printed on screen
  }
}

const gigabytes = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;

/** One straight line: download the gallery → import a Lightroom export → check
 * everything → process → name faces → publish → clean up. An unfinished run is offered as "resume".
 * Everything else lives under Settings. */
export function App({ forceSetup = false }: { forceSetup?: boolean }) {
  const { exit } = useApp();
  const prefs = useMemo(loadPrefs, []);
  // --setup forces the wizard. With no config (fresh machine), offer a choice
  // first — set up, or restore a backup — instead of forcing the wizard.
  const [requested, setScreen] = useState<Screen>(
    forceSetup ? 'setup' : needsSetup() ? 'firstRun' : 'start',
  );

  // The run in progress, or one an earlier session left unfinished. Remembered
  // until it's published, so a failure or a closed laptop can be resumed.
  const [unfinished, setUnfinished] = useState<RunMode | ''>(prefs.unfinished);
  // Nothing else is offered until the whole gallery is here and verified. A
  // half-done "start over" is the exception: it has wiped it on purpose.
  const [galleryReady, setGalleryReady] = useState(
    prefs.unfinished === 'create',
  );
  const screen: Screen =
    requested === 'start' && !galleryReady
      ? hasSavedDeployParams()
        ? 'download'
        : 'server'
      : requested;
  const [downloadError, setDownloadError] = useState('');
  const downloadSteps = useMemo(() => gallerySteps(), []);
  const [importDir, setImportDir] = useState(prefs.importDir);
  const [importing, setImporting] = useState(false);
  const [importDraft, setImportDraft] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scan, setScan] = useState<ExportScan | null>(null);
  const [videoDir, setVideoDir] = useState(
    prefs.videoDir || expandHome('~/Dropbox/Pictures'),
  );
  const [since, setSince] = useState('');
  const [videoScan, setVideoScan] = useState<VideoScan | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  // Lines the run wants you to see afterwards (e.g. really large videos).
  const [notes, setNotes] = useState<string[]>([]);
  // Where setup/server/config return when they're done.
  const [returnTo, setReturnTo] = useState<Screen>('start');
  // First run opens straight on restore; Settings gets the full menu.
  const [configInitial, setConfigInitial] = useState<'restore' | undefined>(
    undefined,
  );
  const [blast, setBlast] = useState<ReturnType<typeof blastRadius> | null>(
    null,
  );

  useEffect(() => {
    savePrefs({ importDir, videoDir, unfinished });
  }, [importDir, videoDir, unfinished]);

  // Esc = go back one level. Delegated screens (setup/server/config) manage
  // their own Esc; run/label/serve are live processes that don't take it.
  useInput((_input, key) => {
    if (!key.escape) return;
    if (scanning) return;
    if (screen === 'import' || screen === 'videos' || screen === 'settings')
      setScreen('start');
    else if (screen === 'videos-since') setScreen('videos');
    else if (screen === 'videos-confirm') setScreen('videos-since');
    else if (screen === 'import-confirm') setScreen('import');
    else if (screen === 'create-confirm') setScreen('settings');
    else if (
      screen === 'start' ||
      screen === 'firstRun' ||
      screen === 'download-stopped' ||
      screen === 'done'
    )
      exit();
  });

  // Built when a run starts, so it uses the settings as they are then.
  // biome-ignore lint/correctness/useExhaustiveDependencies: rebuilt per screen on purpose
  const { pre, post } = useMemo(
    () => ({
      pre: [
        ...(importing ? [importStep(importDir)] : []),
        // Whenever any are queued, so a stopped copy is finished on resume.
        ...(loadVideoCopies().length ? [copyVideosStep()] : []),
        storageCheckStep(),
        ...processSteps(unfinished || 'process'),
      ],
      post: [publishStep(), syncMediaStep(), pushStep(), archiveStep()],
    }),
    [screen],
  );

  const startRun = (mode: RunMode, fromImport = false) => {
    setNotes([]);
    setUnfinished(mode);
    setImporting(fromImport);
    setScreen('run-pre');
  };

  // Look before importing: count what's new, then ask.
  const checkImport = async (raw: string) => {
    if (scanning) return;
    const dir = expandHome((raw.trim() || importDir).trim());
    if (!dir || !existsSync(dir)) {
      setImportError('That folder doesn’t exist.');
      return;
    }
    if (countLightroomExports(dir) === 0) {
      setImportError(
        'No exported photos there — export with the “To Mobile Photo Gallery” preset first.',
      );
      return;
    }
    setImportError(null);
    setImportDir(dir);
    setScanning(true);
    try {
      setScan(await scanExport(dir));
      setScreen('import-confirm');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  };

  const checkVideos = async (raw: string) => {
    if (scanning) return;
    const day = raw.trim();
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setImportError('Dates look like 2026-06-28.');
      return;
    }
    setImportError(null);
    setScanning(true);
    try {
      setVideoScan(await scanVideos(videoDir, day));
      setScreen('videos-confirm');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  };

  const finishRun = () => {
    clearStartOverMarker();
    setUnfinished('');
    setScreen('done');
  };

  // Shown on the home screen, so you know where to start the next export.
  const [latest, setLatest] = useState<Latest | null>(null);
  useEffect(() => {
    if (screen === 'start') latestInGallery().then(setLatest);
  }, [screen]);

  const waiting = screen === 'start' ? countStagingPhotos() : 0;
  const siteUrl = (loadDeployParams().DEPLOY_SITE_URL ?? '').trim();

  return (
    <Box flexDirection="column" gap={1}>
      <Text color="magenta" bold>
        📷 Your Own Gallery
      </Text>

      {screen === 'firstRun' && (
        <Box flexDirection="column">
          <Text bold>Let's get set up.</Text>
          <SelectInput
            items={[
              { label: 'Set up from scratch', value: 'setup' },
              { label: 'Restore from a backup', value: 'config' },
              { label: 'Quit', value: 'quit' },
            ]}
            onSelect={(item) => {
              if (item.value === 'quit') {
                exit();
                return;
              }
              // First run lands on the home menu once done, either way.
              setReturnTo('start');
              // "Restore from a backup" → straight to the restore prompt, not
              // the full backup/restore menu.
              if (item.value === 'config') setConfigInitial('restore');
              setScreen(item.value as Screen);
            }}
          />
        </Box>
      )}

      {screen === 'setup' && (
        <Setup
          onComplete={() => setScreen(returnTo)}
          // Cancel returns to where setup was opened from — unless there's still
          // no usable config, in which case back to the first-run choice.
          onCancel={() => setScreen(needsSetup() ? 'firstRun' : returnTo)}
        />
      )}

      {screen === 'download' && (
        <Runner
          steps={downloadSteps}
          onDone={() => {
            setGalleryReady(true);
            setScreen('start');
          }}
          onStop={() => {
            setDownloadError('');
            setScreen('download-stopped');
          }}
          onFail={(output) => {
            setDownloadError(output);
            setScreen('download-stopped');
          }}
        />
      )}

      {screen === 'download-stopped' && (
        <Box flexDirection="column">
          <Text color="yellow">The gallery isn’t fully downloaded yet.</Text>
          {downloadError ? <Text color="red">{downloadError}</Text> : null}
          <SelectInput
            items={[
              { label: 'Continue the download', value: 'start' },
              { label: 'Server settings (address, key…)', value: 'server' },
              { label: 'Quit', value: 'quit' },
            ]}
            onSelect={(item) => {
              if (item.value === 'quit') {
                exit();
                return;
              }
              setReturnTo('start');
              setScreen(item.value as Screen);
            }}
          />
        </Box>
      )}

      {screen === 'start' && (
        <Box flexDirection="column">
          {unfinished ? (
            <Text color="yellow">
              Found an unfinished run — finished photos are saved, so it picks up
              where it stopped.
            </Text>
          ) : null}
          <Text>What do you want to add?</Text>
          {latest?.photo ? (
            <Text dimColor>Most recent photo imported: {latest.photo}</Text>
          ) : null}
          {latest?.video ? (
            <Text dimColor>Most recent video: {latest.video}</Text>
          ) : null}
          <SelectInput
            items={[
              ...(unfinished
                ? [{ label: 'Resume the unfinished run', value: 'resume' }]
                : waiting
                  ? [
                      {
                        label: `Process the ${waiting} file(s) already waiting`,
                        value: 'resume',
                      },
                    ]
                  : []),
              { label: 'Import photos exported from Lightroom', value: 'import' },
              { label: 'Import videos from my library', value: 'videos' },
              { label: 'Settings', value: 'settings' },
              { label: 'Quit', value: 'quit' },
            ]}
            onSelect={(item) => {
              if (item.value === 'resume') startRun(unfinished || 'process');
              else if (item.value === 'quit') exit();
              else {
                setImportDraft('');
                setImportError(null);
                setScreen(item.value as Screen);
              }
            }}
          />
        </Box>
      )}

      {screen === 'import' && (
        <Box flexDirection="column">
          <Box>
            <Text>Export folder: </Text>
            <TextField
              value={importDraft}
              onChange={setImportDraft}
              onTab={completePath}
              onSubmit={checkImport}
              placeholder={importDir || undefined}
            />
          </Box>
          {scanning ? (
            <Text color="cyan">  Comparing with your gallery…</Text>
          ) : null}
          {importError ? <Text color="red">  ✖ {importError}</Text> : null}
          <Text dimColor>
            {'  '}Tab completes paths · Esc to go back
          </Text>
        </Box>
      )}

      {screen === 'import-confirm' && scan && (
        <Box flexDirection="column">
          <Text>
            <Text bold>{scan.added.toLocaleString()} new</Text>
            {' · '}
            {scan.duplicates.toLocaleString()} duplicates (will be skipped)
            {scan.updated
              ? ` · ${scan.updated.toLocaleString()} changed (will replace the existing photo)`
              : ''}
          </Text>
          <Text>
            {scan.added + scan.updated ? 'Continue?' : 'Nothing new to import.'}
          </Text>
          <SelectInput
            items={[
              ...(scan.added + scan.updated
                ? [{ label: 'Yes — start processing', value: 'go' }]
                : []),
              { label: '← Pick another folder', value: 'back' },
            ]}
            onSelect={(item) =>
              item.value === 'go'
                ? startRun(unfinished || 'process', true)
                : setScreen('import')
            }
          />
        </Box>
      )}

      {screen === 'videos' && (
        <Box flexDirection="column">
          <Text color="yellow">
            Lightroom’s video export is currently broken, so videos are copied
            straight from your library.
          </Text>
          <Box>
            <Text>Library folder: </Text>
            <TextField
              value={importDraft}
              onChange={setImportDraft}
              onTab={completePath}
              onSubmit={(raw) => {
                const dir = expandHome((raw.trim() || videoDir).trim());
                if (!existsSync(dir)) {
                  setImportError('That folder doesn’t exist.');
                  return;
                }
                setImportError(null);
                setVideoDir(dir);
                setSince(latest?.videoDay ?? '');
                setScreen('videos-since');
              }}
              placeholder={videoDir}
            />
          </Box>
          {importError ? <Text color="red">  ✖ {importError}</Text> : null}
          <Text dimColor>
            {'  '}Tab completes paths · Esc to go back
          </Text>
        </Box>
      )}

      {screen === 'videos-since' && (
        <Box flexDirection="column">
          <Box>
            <Text>Import videos since: </Text>
            <TextField
              value={since}
              onChange={setSince}
              onSubmit={checkVideos}
              placeholder="all of them"
            />
          </Box>
          {scanning ? (
            <Text color="cyan">  Looking through your library…</Text>
          ) : null}
          {importError ? <Text color="red">  ✖ {importError}</Text> : null}
          <Text dimColor>
            {'  '}Year-month-day, or empty for all · Esc to go back
          </Text>
        </Box>
      )}

      {screen === 'videos-confirm' && videoScan && (
        <Box flexDirection="column">
          <Text>
            <Text bold>{videoScan.files.length.toLocaleString()} new</Text>
            {` · ${videoScan.duplicates.toLocaleString()} duplicates (will be skipped) · ${gigabytes(videoScan.bytes)} (${gigabytes(videoScan.free)} free on this computer)`}
          </Text>
          {videoScan.files.length === 0 ? (
            <Text>Nothing new to import.</Text>
          ) : videoScan.fits ? (
            <Text>Continue?</Text>
          ) : (
            <Text color="red">
              Not enough free space. Free some up, or pick a later date.
            </Text>
          )}
          <SelectInput
            items={[
              ...(videoScan.files.length && videoScan.fits
                ? [{ label: 'Yes — start processing', value: 'go' }]
                : []),
              { label: '← Change the date', value: 'back' },
            ]}
            onSelect={(item) => {
              if (item.value === 'go') {
                queueVideos(videoDir, videoScan.files);
                startRun(unfinished || 'process');
              } else {
                setScreen('videos-since');
              }
            }}
          />
        </Box>
      )}

      {screen === 'create-confirm' && (
        <Box flexDirection="column">
          <Text color="red" bold>
            ⚠ Start over reprocesses everything
          </Text>
          <Text>
            This wipes the database and reprocesses every photo from scratch
            (tagging and detection re-run). Your photo files are kept. Videos have
            to be imported from your library again.
          </Text>
          <Text color="yellow">
            It can only rebuild from originals on this computer:{' '}
            {blast?.originals.toLocaleString()} here, for a gallery of{' '}
            {blast?.photos.toLocaleString()}. Anything missing disappears from your
            site.
          </Text>
          <SelectInput
            items={[
              ...(blast?.originals
                ? [{ label: 'Yes, start over', value: 'yes' }]
                : []),
              { label: '← No, go back', value: 'no' },
            ]}
            onSelect={(item) => {
              if (item.value === 'yes') {
                clearStartOverMarker();
                startRun('create');
              } else {
                setScreen('settings');
              }
            }}
          />
        </Box>
      )}

      {screen === 'settings' && (
        <Box flexDirection="column">
          <Text bold>Settings</Text>
          <SelectInput
            items={[
              { label: 'Edit settings (tagging server, model, password)', value: 'edit' },
              { label: 'Back up / restore (settings + gallery)', value: 'config' },
              { label: 'Server settings (address, key…)', value: 'server' },
              { label: 'Preview the gallery on this computer', value: 'serve' },
              { label: 'Start over (wipe & reprocess everything)', value: 'start-over' },
              { label: '← Back', value: 'back' },
            ]}
            onSelect={(item) => {
              if (item.value === 'edit') {
                setReturnTo('settings');
                setScreen('setup');
              } else if (item.value === 'config') {
                setConfigInitial(undefined); // full backup/restore menu
                setReturnTo('settings');
                setScreen('config');
              } else if (item.value === 'server') {
                setReturnTo('settings');
                setScreen('server');
              } else if (item.value === 'serve') {
                setScreen('serve');
              } else if (item.value === 'start-over') {
                setBlast(blastRadius());
                setScreen('create-confirm');
              } else {
                setScreen('start');
              }
            }}
          />
        </Box>
      )}

      {screen === 'run-pre' && (
        <Box flexDirection="column">
          <Text dimColor>
            This can take hours. Keep your laptop awake and plugged in.
          </Text>
          <Runner
            steps={pre}
            onNote={(line) => setNotes((prev) => [...prev, line])}
            onDone={() => setScreen('label')}
            onStop={() => setScreen('start')}
          />
        </Box>
      )}

      {notes.length > 0 && (screen === 'label' || screen === 'done') && (
        <Box flexDirection="column">
          {notes.map((line) => (
            <Text key={line} color="yellow">
              {line}
            </Text>
          ))}
        </Box>
      )}

      {screen === 'label' && <LabelStep onDone={() => setScreen('run-post')} />}

      {screen === 'run-post' && (
        <Runner
          steps={post}
          onDone={finishRun}
          onStop={() => setScreen('start')}
        />
      )}

      {screen === 'done' && (
        <Box flexDirection="column">
          <Text color="green" bold>
            ✓ Your photos are live{siteUrl ? `: ${siteUrl}` : '.'}
          </Text>
          <SelectInput
            items={[
              ...(siteUrl ? [{ label: 'Open the site', value: 'open' }] : []),
              { label: 'Finish', value: 'finish' },
            ]}
            onSelect={(item) => {
              if (item.value === 'open') openUrl(siteUrl);
              else exit();
            }}
          />
        </Box>
      )}

      {screen === 'serve' && <ServeStep onDone={() => exit()} />}

      {screen === 'server' && (
        <ServerSettings
          onDone={() => setScreen(returnTo)}
          onBack={() =>
            returnTo === 'settings'
              ? setScreen('settings')
              : setScreen('download-stopped')
          }
        />
      )}

      {screen === 'config' && (
        <ConfigStep
          initial={configInitial}
          onDone={() => setScreen(needsSetup() ? 'firstRun' : returnTo)}
        />
      )}
    </Box>
  );
}
