import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { status } from '@/progress.js';

/** How many are tagged before asking whether the tags look right. */
export const PREVIEW_COUNT = 5;
/** Exit code for "you chose to stop", which isn't a failure. Mirrored in
 * cli/src/Runner.tsx. */
export const STOPPED_EXIT_CODE = 75;

export interface Preview {
  filename: string;
  /** Exactly what the model was shown, as a base64 JPEG. */
  image: string;
  tags: string;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(items: Preview[], model: string, remaining: number): string {
  const cards = items
    .map(
      (p) => `<article><img src="data:image/jpeg;base64,${p.image}" alt="">
<div><h2>${escapeHtml(p.filename)}</h2><p>${p.tags
        .split(', ')
        .map((t) => `<span>${escapeHtml(t)}</span>`)
        .join(' ')}</p></div></article>`,
    )
    .join('\n');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Check the tags</title>
<style>
:root{color-scheme:light dark}
body{font:16px/1.5 system-ui;max-width:1000px;margin:0 auto;padding:24px 24px 110px}
article{display:flex;gap:24px;padding:24px 0;border-top:1px solid #8884}
img{width:380px;max-width:45%;max-height:420px;object-fit:contain;object-position:top}
h1{margin:0}h2{font-size:15px;margin:0 0 8px;overflow-wrap:anywhere}
span{display:inline-block;background:#8883;border-radius:6px;padding:2px 9px;margin:3px 0}
footer{position:fixed;inset:auto 0 0;display:flex;gap:12px;justify-content:center;padding:16px;background:Canvas;border-top:1px solid #8884}
button{font:inherit;font-weight:600;padding:10px 26px;border-radius:8px;border:1px solid #888;cursor:pointer;background:none;color:inherit}
button.go{background:#1a7f37;border-color:#1a7f37;color:#fff}
</style>
<h1>Do these tags look right?</h1>
<p>Tagged with ${escapeHtml(model)}. ${remaining.toLocaleString()} more to go.</p>
${cards}
<footer><button data-a="stop">Stop</button><button class="go" data-a="continue">Continue</button></footer>
<script>
for (const b of document.querySelectorAll('button')) b.onclick = async () => {
  const go = b.dataset.a === 'continue';
  let text = go ? 'Carrying on. You can close this tab.' : 'Stopped. You can close this tab.';
  try { if (!(await fetch(location.pathname + '/' + b.dataset.a, { method: 'POST' })).ok) throw 0; }
  catch { text = 'The script isn’t waiting for an answer any more.'; }
  document.querySelector('footer').textContent = text;
};
</script></html>`;
}

/** Show the first few tagged photos in the browser and wait for an answer. */
export function askInBrowser(
  items: Preview[],
  model: string,
  remaining: number,
): Promise<'continue' | 'stop'> {
  const html = page(items, model, remaining);
  // Unguessable, so no other web page can answer.
  const root = `/${randomUUID()}`;
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const answer = (['continue', 'stop'] as const).find(
        (a) => req.method === 'POST' && req.url === `${root}/${a}`,
      );
      if (answer) {
        res.end('ok', () => resolve(answer));
      } else if (req.method === 'GET' && req.url === root) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(html);
      } else {
        res.writeHead(404).end();
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${root}`;
      status(`waiting for you to check the tags in your browser: ${url}`);
      const [cmd, args] =
        process.platform === 'darwin'
          ? ['open', [url]]
          : process.platform === 'win32'
            ? ['cmd', ['/c', 'start', '', url]]
            : ['xdg-open', [url]];
      spawn(cmd as string, args as string[], { stdio: 'ignore' }).on(
        'error',
        () => {}, // no opener — the address is on screen
      );
    });
  });
}
