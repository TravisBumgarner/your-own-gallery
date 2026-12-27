import sharp from 'sharp';
import { loadConfig } from '@/config.js';
import { status, summary } from '@/progress.js';
import { settings } from '@/settings.js';

// Send one small test picture through tagging, face detection and dog detection
// before the hours-long run. Being reachable isn't enough: a wrong token, or a
// model too big for the machine's memory, only shows up on a real request.
// Generous limit, since the first request loads the model into memory. Just under
// the 5 minutes at which Node's fetch gives up by itself.
const TIMEOUT_MS = 4.5 * 60 * 1000;

async function tryModel(
  name: string,
  url: string,
  apiKey: string | undefined,
  body: unknown,
  /** How often to ask again after no answer: the detection service keeps
   * downloading a missing model in between. */
  tries = 1,
): Promise<void> {
  status(`trying ${name} (the first time can take a few minutes)`);
  let problem: string;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    if (res.ok) return;
    problem =
      res.status === 401 || res.status === 403
        ? 'the token was refused'
        : `error ${res.status}: ${text.slice(0, 300)}`;
  } catch (err) {
    const slow = (err as Error).name === 'TimeoutError';
    if (slow && tries > 1) return tryModel(name, url, apiKey, body, tries - 1);
    problem = slow ? 'it took too long to answer' : 'it can’t be reached';
  }
  throw new Error(`${name} isn’t working at ${new URL(url).origin}: ${problem}`);
}

async function main() {
  const config = loadConfig();
  const image = (
    await sharp({
      create: { width: 256, height: 256, channels: 3, background: '#88aacc' },
    })
      .jpeg()
      .toBuffer()
  ).toString('base64');

  const model = config.MODEL_SERVER_HOST?.replace(/\/+$/, '');
  if (!model || !config.MODEL_SERVER_MODEL) {
    throw new Error('No tagging server is set up yet.');
  }
  await tryModel(
    'Tagging',
    `${model}/v1/chat/completions`,
    config.MODEL_SERVER_API_KEY,
    {
      model: await installedName(
        model,
        config.MODEL_SERVER_MODEL,
        config.MODEL_SERVER_API_KEY,
      ),
      max_tokens: 1,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: settings.tagging.prompt },
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${image}` },
            },
          ],
        },
      ],
    },
  );

  const vision = config.VISION_SERVER_HOST?.replace(/\/+$/, '');
  if (!vision) throw new Error('No face/dog detection server is set up yet.');
  const key = config.VISION_SERVER_API_KEY;
  await tryModel('Face detection', `${vision}/detect`, key, { image }, 8);
  await tryModel('Dog detection', `${vision}/detect-dogs`, key, { image }, 8);

  summary('tagging, faces and dogs all answered');
}

/** `qwen3-vl` can be installed as `qwen3-vl:8b`; tagging accepts that, so the
 * check does too. */
async function installedName(
  host: string,
  model: string,
  apiKey: string | undefined,
): Promise<string> {
  try {
    const res = await fetch(`${host}/api/tags`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
      signal: AbortSignal.timeout(4000),
    });
    const { models = [] } = (await res.json()) as {
      models?: { name: string }[];
    };
    const names = models.map((m) => m.name);
    if (names.includes(model) || names.includes(`${model}:latest`)) return model;
    const variants = names.filter((n) => n.split(':')[0] === model.split(':')[0]);
    return variants.length === 1 ? variants[0] : model;
  } catch {
    return model;
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
