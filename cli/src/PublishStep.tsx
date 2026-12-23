import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React, { useEffect, useRef, useState } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import { useEscapeBack } from './useEscapeBack.js';
import {
  DEPLOY_PARAMS,
  hasSavedDeployParams,
  loadDeployParams,
  saveDeployParams,
} from './deployParams.js';
import { runStep } from './exec.js';
import { ParamForm } from './ParamForm.js';
import { ROOT } from './steps.js';

type Stage =
  | 'params'
  | 'checking'
  | 'choose'
  | 'needsApp'
  | 'running'
  | 'ok'
  | 'failed';

const SCRIPT = path.join(ROOT, 'deploy', 'push.sh');
const LOG_PATH = path.join(ROOT, '.deploy-logs', 'publish.log');
const TITLE = 'Publish photos to your site';

/** What's already on the host: is the app deployed (dist/boot.js) and does it have
 * a published gallery (data/out/db/latest)? One key-auth SSH round-trip, like the
 * publish. On any SSH failure we report both false — push.sh re-checks and emits
 * the precise error, so we never block on a flaky probe. */
function serverState(
  vals: Record<string, string>,
): Promise<{ app: boolean; data: boolean }> {
  return new Promise((resolve) => {
    const host = vals.DEPLOY_SSH_HOST;
    const dir = vals.DEPLOY_REMOTE_DIR || '/home/protected';
    if (!host) {
      resolve({ app: false, data: false });
      return;
    }
    let key = vals.DEPLOY_SSH_KEY || '';
    if (key.startsWith('~')) key = os.homedir() + key.slice(1);
    const args: string[] = [];
    if (key) args.push('-i', key);
    args.push(
      '-o',
      'BatchMode=yes',
      '-o',
      'ConnectTimeout=10',
      '-o',
      'StrictHostKeyChecking=accept-new',
      host,
      `test -f '${dir}/dist/boot.js' && echo APP; test -f '${dir}/data/out/db/latest' && echo DATA`,
    );
    try {
      let out = '';
      const child = spawn('ssh', args, {
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      child.stdout?.on('data', (d) => {
        out += d.toString();
      });
      child.on('error', () => resolve({ app: false, data: false }));
      child.on('close', () =>
        resolve({ app: /\bAPP\b/.test(out), data: /\bDATA\b/.test(out) }),
      );
    } catch {
      resolve({ app: false, data: false });
    }
  });
}

/** Open a file in the OS default app (best-effort). */
function openPath(p: string): void {
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['open', [p]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', p]]
        : ['xdg-open', [p]];
  try {
    spawn(cmd as string, args as string[], {
      stdio: 'ignore',
      detached: true,
    }).unref();
  } catch {
    // no opener — the path is printed anyway
  }
}

/** Edit and save the server connection without running anything — the "Server
 * settings" entry in the Serve / publish menu. Values persist
 * field-by-field, exactly like the pre-publish form. */
export function DeployParamsEditor({
  onDone,
  onBack,
}: {
  onDone: () => void;
  onBack: () => void;
}) {
  return (
    <Box flexDirection="column">
      <Text bold>Server settings</Text>
      <Text dimColor>Enter keeps each saved value.</Text>
      <ParamForm
        fields={DEPLOY_PARAMS}
        initial={loadDeployParams()}
        onPersist={saveDeployParams}
        onSubmit={(v) => {
          saveDeployParams(v);
          onDone();
        }}
        onCancel={onBack}
      />
    </Box>
  );
}

/** Publish the photos + DB to the site (push.sh), prompting for the server
 * connection first if it isn't saved yet. Runs live, tee'd to a log file. The app
 * code isn't shipped from here — merging to main deploys that. */
export function PublishStep({
  onDone,
  onBack,
}: {
  onDone: () => void;
  /** Esc on the first param field backs out to the menu. */
  onBack: () => void;
}) {
  // Saved params from a completed earlier form → skip straight to publishing
  // (edit them via the menu's settings entry, or from a failure screen).
  const skipForm = hasSavedDeployParams();
  const [stage, setStage] = useState<Stage>(skipForm ? 'checking' : 'params');
  const [detail, setDetail] = useState('');
  const tail = useRef<string[]>([]);
  const pendingVals = useRef<Record<string, string>>({});

  const siteUrl = (loadDeployParams().DEPLOY_SITE_URL ?? '').trim();

  // The params stage is handled by ParamForm; the choice screens
  // back out via Esc. Once it's running, Esc is off — use the
  // end-screen actions instead.
  useEscapeBack(
    stage === 'choose' || stage === 'needsApp' ? onBack : null,
  );

  // Run push.sh live, tee'd to the log. PUSH_REPLACE picks add-vs-replace.
  const launch = (vals: Record<string, string>, replace: boolean) => {
    setStage('running');
    tail.current = [];
    mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    writeFileSync(LOG_PATH, `# ${TITLE}\n`);
    const env = { ...vals, PUSH_REPLACE: replace ? '1' : '' };
    runStep({ cmd: 'bash', args: [SCRIPT], cwd: ROOT, env }, (line) => {
      try {
        appendFileSync(LOG_PATH, `${line}\n`);
      } catch {
        // logging is best-effort; never break the publish on a write error
      }
      tail.current.push(line);
      if (tail.current.length > 200) tail.current.shift();
      setDetail(line);
    }).then((code) => setStage(code === 0 ? 'ok' : 'failed'));
  };

  // Probe the server once, then: no app → say how to deploy it; existing gallery
  // → ask add-vs-replace; no gallery → first publish, just go.
  const run = (vals: Record<string, string>) => {
    saveDeployParams(vals);
    pendingVals.current = vals;
    setStage('checking');
    serverState(vals).then(({ app, data }) => {
      if (!app) setStage('needsApp');
      else if (data) setStage('choose');
      else launch(vals, false);
    });
  };

  // Auto-start when the form is being skipped (mount only — run() is stable
  // for the component's lifetime in all the ways that matter here).
  // biome-ignore lint/correctness/useExhaustiveDependencies: fire once on mount
  useEffect(() => {
    if (skipForm) run(loadDeployParams());
  }, []);

  // Shared end-screen actions: open the live site, the full log, or finish.
  // A failure also offers the (normally skipped) form — the saved server
  // address or key being wrong is the usual cause.
  const endActions = (
    <SelectInput
      items={[
        ...(siteUrl ? [{ label: 'Open the site', value: 'site' }] : []),
        { label: 'Open the full log', value: 'log' },
        ...(stage === 'failed'
          ? [{ label: 'Edit server settings & retry', value: 'edit' }]
          : []),
        { label: 'Finish', value: 'finish' },
      ]}
      onSelect={(item) => {
        if (item.value === 'site') openPath(siteUrl);
        else if (item.value === 'log') openPath(LOG_PATH);
        else if (item.value === 'edit') setStage('params');
        else onDone();
      }}
    />
  );

  if (stage === 'params') {
    return (
      <Box flexDirection="column">
        <Text bold>{TITLE}</Text>
        <Text dimColor>Enter keeps each saved value.</Text>
        <ParamForm
          fields={DEPLOY_PARAMS}
          initial={loadDeployParams()}
          onPersist={saveDeployParams}
          onSubmit={run}
          onCancel={onBack}
        />
      </Box>
    );
  }

  if (stage === 'checking') {
    return (
      <Box flexDirection="column">
        <Text color="cyan">Checking the server…</Text>
      </Box>
    );
  }

  if (stage === 'choose') {
    return (
      <Box flexDirection="column">
        <Text bold>{TITLE}</Text>
        <Text>Your site already has photos. What should I do?</Text>
        <SelectInput
          items={[
            { label: 'Add new + update changed (recommended)', value: 'merge' },
            { label: 'Replace everything on the server', value: 'replace' },
          ]}
          onSelect={(item) =>
            launch(pendingVals.current, item.value === 'replace')
          }
        />
        <Text dimColor>  Esc to go back</Text>
      </Box>
    );
  }

  if (stage === 'needsApp') {
    return (
      <Box flexDirection="column">
        <Text bold>{TITLE}</Text>
        <Text>
          Can’t find the app on your server. Check the server settings, or merge
          to main to deploy it.
        </Text>
        <SelectInput
          items={[
            { label: 'Edit server settings & retry', value: 'edit' },
            { label: '← Back', value: 'back' },
          ]}
          onSelect={(item) =>
            item.value === 'edit' ? setStage('params') : onBack()
          }
        />
      </Box>
    );
  }

  if (stage === 'running') {
    return (
      <Box flexDirection="column">
        <Text color="cyan">Publishing photos to your site…</Text>
        {/* Live tail — last few lines. Full output is in the log file. */}
        {tail.current.slice(-8).map((l, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: rolling tail snapshot
          <Text key={i} dimColor>
            {'  '}
            {l}
          </Text>
        ))}
        <Text dimColor>Full log: {LOG_PATH}</Text>
      </Box>
    );
  }

  if (stage === 'ok') {
    return (
      <Box flexDirection="column">
        <Text color="green" bold>
          ✓ Photos published to your site.
        </Text>
        <Text dimColor>Full log: {LOG_PATH}</Text>
        {endActions}
      </Box>
    );
  }

  // failed — show a longer tail inline plus the full-log path.
  return (
    <Box flexDirection="column">
      <Text color="red" bold>
        ✖ {TITLE} failed.
      </Text>
      {tail.current.slice(-15).map((l, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static tail snapshot
        <Text key={i} dimColor>
          {'  '}
          {l}
        </Text>
      ))}
      <Text dimColor>Full log: {LOG_PATH}</Text>
      {endActions}
    </Box>
  );
}
