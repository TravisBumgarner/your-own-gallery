import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import React from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import SelectInput from 'ink-select-input';
import { useEffect, useMemo, useState } from 'react';
import {
  completePath,
  countStagingPhotos,
  expandHome,
  loadExistingValues,
} from './configFiles.js';
import { hasSavedDeployParams, loadDeployParams } from './deployParams.js';
import { LabelStep } from './LabelStep.js';
import { type Latest, latestInGallery } from './latestPhoto.js';
import { loadPrefs, savePrefs } from './prefs.js';
import { Runner } from './Runner.js';
import { type ExportScan, scanExport } from './scanExport.js';
import { ServerSettings } from './ServerSettings.js';
import { Setup } from './Setup.js';
import {
  archiveStep,
  checkSteps,
  copyVideosStep,
  galleryCheckedAt,
  gallerySteps,
  importStep,
  processSteps,
  publishStep,
  pushStep,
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
  | 'download-ask'
  | 'download'
  | 'download-stopped'
  | 'start'
  | 'import'
  | 'videos-since'
  | 'import-confirm'
  | 'tagging'
  | 'server'
  | 'check'
  | 'check-failed'
  | 'run-pre'
  | 'label'
  | 'run-post'
  | 'done';

/** Open a URL in the browser (best-effort; it's shown on screen anyway). */
function openUrl(url: string): void {
  try {
    spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
  } catch {
    // no opener — the URL is printed on screen
  }
}

const ago = (when: number) => {
  const minutes = Math.max(0, Math.round((Date.now() - when) / 60_000));
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return say(minutes, 'minute');
  if (minutes < 48 * 60) return say(Math.round(minutes / 60), 'hour');
  return say(Math.round(minutes / 1440), 'day');
};

const gigabytes = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;

/** One straight line: download the gallery → pick what to import → say where
 * tagging runs → check everything → process → name faces → publish → clean up.
 * An unfinished run is offered as "resume". */
export function App() {
  const { exit } = useApp();
  const prefs = useMemo(loadPrefs, []);
  const [requested, setScreen] = useState<Screen>('start');

  // The run in progress, or one an earlier session left unfinished. Remembered
  // until it's published, so a failure or a closed laptop can be resumed.
  const [unfinished, setUnfinished] = useState(prefs.unfinished);
  // Nothing else is offered until the whole gallery is here and verified. Once
  // it has been, checking again is up to you: it's slow and rarely finds much.
  const checkedAt = useMemo(galleryCheckedAt, []);
  const [recheck, setRecheck] = useState(checkedAt === null);
  const [galleryReady, setGalleryReady] = useState(false);
  const screen: Screen =
    requested === 'start' && !galleryReady
      ? hasSavedDeployParams()
        ? recheck
          ? 'download'
          : 'download-ask'
        : 'server'
      : requested;
  const [downloadError, setDownloadError] = useState('');
  const downloadSteps = useMemo(() => gallerySteps(), []);
  const [importDir, setImportDir] = useState(
    prefs.importDir || expandHome('~/Dropbox/Pictures'),
  );
  const [importing, setImporting] = useState(prefs.importing);
  // What was picked to import, held here until the checks pass. Backing out
  // before then leaves nothing behind.
  const [picked, setPicked] = useState({ photos: false, videos: [] as string[] });
  const [importDraft, setImportDraft] = useState('');
  const [checkError, setCheckError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scan, setScan] = useState<ExportScan | null>(null);
  const [since, setSince] = useState('');
  const [videoScan, setVideoScan] = useState<VideoScan | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  // Lines the run wants you to see afterwards (e.g. really large videos).
  const [notes, setNotes] = useState<string[]>([]);

  useEffect(() => {
    savePrefs({ importDir, importing, unfinished });
  }, [importDir, importing, unfinished]);

  // Esc = go back one level. Delegated screens (tagging/server) manage
  // their own Esc; run/label are live processes that don't take it.
  useInput((_input, key) => {
    if (!key.escape) return;
    if (scanning) return;
    if (screen === 'import') setScreen('start');
    else if (screen === 'videos-since') setScreen('import');
    else if (screen === 'import-confirm') setScreen('videos-since');
    else if (screen === 'check-failed') setScreen('start');
    else if (
      screen === 'start' ||
      screen === 'download-ask' ||
      screen === 'download-stopped' ||
      screen === 'done'
    )
      exit();
  });

  // Built when a run starts, so it uses the settings as they are then.
  // biome-ignore lint/correctness/useExhaustiveDependencies: rebuilt per screen on purpose
  const { checks, pre, post } = useMemo(
    () => ({
      checks: checkSteps(),
      pre: processSteps([
        ...(importing ? [importStep(importDir)] : []),
        // Whenever any are queued, so a stopped copy is finished on resume.
        ...(loadVideoCopies().length ? [copyVideosStep()] : []),
      ]),
      post: [publishStep(), syncMediaStep(), pushStep(), archiveStep()],
    }),
    [screen],
  );

  const setUpRun = (photos = false, videos: string[] = []) => {
    setNotes([]);
    setPicked({ photos, videos });
    setScreen('tagging');
  };

  // The checks passed: from here on it can be resumed.
  const beginRun = () => {
    if (picked.videos.length) queueVideos(importDir, picked.videos);
    setUnfinished(true);
    // Still owed from an earlier attempt, if that one never got to it.
    setImporting((owed) => owed || picked.photos);
    setScreen('run-pre');
  };

  const chooseFolder = (raw: string) => {
    const dir = expandHome((raw.trim() || importDir).trim());
    if (!dir || !existsSync(dir)) {
      setImportError('That folder doesn’t exist.');
      return;
    }
    setImportError(null);
    setImportDir(dir);
    setSince(latest?.videoDay ?? '');
    setScreen('videos-since');
  };

  // Look before importing: count what's new, then ask.
  const checkImport = async (raw: string) => {
    if (scanning) return;
    const day = raw.trim();
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setImportError('Dates look like 2026-06-28.');
      return;
    }
    setImportError(null);
    setScanning(true);
    try {
      const [photos, videos] = await Promise.all([
        scanExport(importDir),
        scanVideos(importDir, day),
      ]);
      setScan(photos);
      setVideoScan(videos);
      setScreen('import-confirm');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  };

  const finishRun = () => {
    setUnfinished(false);
    setImporting(false);
    setScreen('done');
  };

  // Shown on the home screen, so you know where to start the next export.
  const [latest, setLatest] = useState<Latest | null>(null);
  useEffect(() => {
    if (screen === 'start') latestInGallery().then(setLatest);
  }, [screen]);

  const newPhotos = scan ? scan.added + scan.updated : 0;
  const saved = loadExistingValues();
  const taggingHost = saved.MODEL_SERVER_HOST ?? '';
  const taggingOn = `${saved.MODEL_SERVER_MODEL} on ${
    /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(taggingHost)
      ? 'this computer'
      : taggingHost
  }`;

  const waiting = screen === 'start' ? countStagingPhotos() : 0;
  const siteUrl = (loadDeployParams().DEPLOY_SITE_URL ?? '').trim();

  return (
    <Box flexDirection="column" gap={1}>
      <Text color="magenta" bold>
        📷 Your Own Gallery
      </Text>

      {screen === 'tagging' && (
        <Setup
          onComplete={() => {
            setCheckError('');
            setScreen('check');
          }}
          onCancel={() => setScreen('start')}
        />
      )}

      {screen === 'download-ask' && checkedAt !== null && (
        <Box flexDirection="column">
          <Text>
            Your gallery was last checked against your site {ago(checkedAt)}. Check
            again?
          </Text>
          <SelectInput
            items={[
              { label: 'No, continue', value: 'no' },
              { label: 'Yes (about a minute)', value: 'yes' },
            ]}
            onSelect={(item) => {
              if (item.value === 'yes') setRecheck(true);
              else setGalleryReady(true);
            }}
          />
        </Box>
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
              { label: 'Change the server address or key', value: 'server' },
              { label: 'Quit', value: 'quit' },
            ]}
            onSelect={(item) => {
              if (item.value === 'quit') {
                exit();
                return;
              }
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
          <Text>Have you exported your photos from Lightroom?</Text>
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
              { label: 'Yes — add new photos and videos', value: 'import' },
              { label: 'Quit', value: 'quit' },
            ]}
            onSelect={(item) => {
              if (item.value === 'resume') setUpRun();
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
            <Text>Pictures folder: </Text>
            <TextField
              value={importDraft}
              onChange={setImportDraft}
              // Nothing typed yet: Tab takes the suggested folder.
              onTab={(v) => (v ? completePath(v) : importDir)}
              onSubmit={chooseFolder}
              placeholder={importDir}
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
          <Text color="yellow">
            Lightroom’s video export is currently broken, so videos are copied
            straight from this folder.
          </Text>
          <Box>
            <Text>Import videos since: </Text>
            <TextField
              value={since}
              onChange={setSince}
              onSubmit={checkImport}
              placeholder="all of them"
            />
          </Box>
          {scanning ? (
            <Text color="cyan">  Comparing with your gallery…</Text>
          ) : null}
          {importError ? <Text color="red">  ✖ {importError}</Text> : null}
          <Text dimColor>
            {'  '}Year-month-day, or empty for all · Esc to go back
          </Text>
        </Box>
      )}

      {screen === 'import-confirm' && scan && videoScan && (
        <Box flexDirection="column">
          <Text>
            Photos: <Text bold>{scan.added.toLocaleString()} new</Text>
            {` · ${scan.duplicates.toLocaleString()} duplicates (will be skipped)`}
            {scan.updated
              ? ` · ${scan.updated.toLocaleString()} changed (will replace the existing photo)`
              : ''}
          </Text>
          <Text>
            Videos:{' '}
            <Text bold>{videoScan.files.length.toLocaleString()} new</Text>
            {` · ${videoScan.duplicates.toLocaleString()} duplicates (will be skipped) · ${gigabytes(videoScan.bytes)} (${gigabytes(videoScan.free)} free on this computer)`}
          </Text>
          {!newPhotos && !videoScan.files.length ? (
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
              ...((newPhotos || videoScan.files.length) && videoScan.fits
                ? [{ label: 'Yes', value: 'go' }]
                : []),
              { label: '← Go back', value: 'back' },
            ]}
            onSelect={(item) => {
              if (item.value === 'go') {
                setUpRun(newPhotos > 0, videoScan.files);
              } else {
                setScreen('videos-since');
              }
            }}
          />
        </Box>
      )}

      {screen === 'check' && (
        <Box flexDirection="column">
          <Text dimColor>
            Making sure everything works first. Tagging runs with {taggingOn}.
          </Text>
          <Runner
            steps={checks}
            onDone={beginRun}
            onStop={() => setScreen('start')}
            onFail={(output) => {
              setCheckError(output);
              setScreen('check-failed');
            }}
          />
        </Box>
      )}

      {screen === 'check-failed' && (
        <Box flexDirection="column">
          <Text color="yellow">Not ready yet, so nothing was started.</Text>
          <Text color="red">{checkError}</Text>
          <Text dimColor>Tagging is set to run with {taggingOn}.</Text>
          <SelectInput
            items={[
              { label: 'Change where tagging runs', value: 'tagging' },
              { label: 'Try again', value: 'check' },
              { label: '← Back to the menu', value: 'start' },
            ]}
            onSelect={(item) => setScreen(item.value as Screen)}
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

      {screen === 'server' && (
        <ServerSettings
          onDone={() => setScreen('start')}
          onBack={() => setScreen('download-stopped')}
        />
      )}
    </Box>
  );
}
