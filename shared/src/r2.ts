import { createHash, createHmac } from 'node:crypto';

/** Cloudflare R2, where the photos and videos live. The site reads them with a
 * read-only key; publishing writes them with another that never leaves the Mac. */
export interface R2 {
  accountId: string;
  bucket: string;
  keyId: string;
  secret: string;
}

/** Null when it isn't set up. */
export function r2From(
  env: Record<string, string | undefined>,
  use: 'READ' | 'WRITE',
): R2 | null {
  const accountId = env.R2_ACCOUNT_ID;
  const bucket = env.R2_BUCKET;
  const keyId = env[`R2_${use}_KEY_ID`];
  const secret = env[`R2_${use}_SECRET`];
  return accountId && bucket && keyId && secret
    ? { accountId, bucket, keyId, secret }
    : null;
}

export const r2Host = (r2: R2) => `${r2.accountId}.r2.cloudflarestorage.com`;

const encode = (s: string) =>
  encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
const hmac = (key: string | Buffer, data: string) =>
  createHmac('sha256', key).update(data).digest();

/** A link that allows one kind of request to one file for a while (AWS
 * Signature V4). An empty key means the bucket itself, for listing. */
export function signedUrl(
  r2: R2,
  method: 'GET' | 'PUT',
  key: string,
  opts: { from?: Date; seconds?: number; query?: Record<string, string> } = {},
): string {
  const { from = new Date(), seconds = 3600, query = {} } = opts;
  const time = from.toISOString().replace(/[-:]|\.\d+/g, '');
  const scope = `${time.slice(0, 8)}/auto/s3/aws4_request`;
  const path = `/${[r2.bucket, ...key.split('/')].filter(Boolean).map(encode).join('/')}`;
  const params = Object.entries({
    ...query,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${r2.keyId}/${scope}`,
    'X-Amz-Date': time,
    'X-Amz-Expires': String(seconds),
    'X-Amz-SignedHeaders': 'host',
  })
    .map(([k, v]) => `${encode(k)}=${encode(v)}`)
    .sort()
    .join('&');
  const request = [
    method,
    path,
    params,
    `host:${r2Host(r2)}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const toSign = [
    'AWS4-HMAC-SHA256',
    time,
    scope,
    createHash('sha256').update(request).digest('hex'),
  ].join('\n');
  const signingKey = scope
    .split('/')
    .reduce<string | Buffer>((k, part) => hmac(k, part), `AWS4${r2.secret}`);
  const signature = hmac(signingKey, toSign).toString('hex');
  return `https://${r2Host(r2)}${path}?${params}&X-Amz-Signature=${signature}`;
}

const DAY = 24 * 60 * 60;

/** A link for a signed-in visitor. It stays the same for six days, so browsers
 * can keep what they've loaded, and works for at least one more. */
export function viewUrl(r2: R2, key: string, now = Date.now()): string {
  const window = 6 * DAY * 1000;
  const from = new Date(Math.floor(now / window) * window);
  return signedUrl(r2, 'GET', key, { from, seconds: 7 * DAY });
}
