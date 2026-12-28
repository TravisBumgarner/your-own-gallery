import { describe, expect, it } from 'vitest';
import { r2From, signedUrl, viewUrl } from './r2.js';

const r2 = { accountId: 'acct', bucket: 'photos', keyId: 'id', secret: 'shh' };

describe('r2', () => {
  it('is off unless every setting is there', () => {
    const env = {
      R2_ACCOUNT_ID: 'acct',
      R2_BUCKET: 'photos',
      R2_READ_KEY_ID: 'id',
      R2_READ_SECRET: 'shh',
    };
    expect(r2From(env, 'READ')).toEqual(r2);
    expect(r2From(env, 'WRITE')).toBeNull();
  });

  it('gives the same link for days, then a new one', () => {
    const start = Date.UTC(2026, 0, 1);
    const window = 6 * 24 * 60 * 60 * 1000;
    const from = Math.ceil(start / window) * window;
    const link = viewUrl(r2, 'images/a.jpg', from);
    expect(viewUrl(r2, 'images/a.jpg', from + window - 1)).toBe(link);
    expect(viewUrl(r2, 'images/a.jpg', from + window)).not.toBe(link);
  });

  it('gives a signature Cloudflare accepts', () => {
    // Worked out by a separate script that also reproduces the example
    // signature in the AWS Signature V4 documentation.
    const from = new Date('2026-01-01T00:00:00Z');
    expect(signedUrl(r2, 'GET', 'images/a (1).jpg', { from })).toBe(
      'https://acct.r2.cloudflarestorage.com/photos/images/a%20%281%29.jpg' +
        '?X-Amz-Algorithm=AWS4-HMAC-SHA256' +
        '&X-Amz-Credential=id%2F20260101%2Fauto%2Fs3%2Faws4_request' +
        '&X-Amz-Date=20260101T000000Z&X-Amz-Expires=3600' +
        '&X-Amz-SignedHeaders=host' +
        '&X-Amz-Signature=de4a7f22fd4ff3a693a39980cdc0aa14aaa2370634a5d01e62195c369efdf866',
    );
  });

  it('signs the method and the file, and escapes odd names', () => {
    const from = new Date('2026-01-01T00:00:00Z');
    const sig = (url: string) =>
      new URL(url).searchParams.get('X-Amz-Signature');
    const get = signedUrl(r2, 'GET', 'images/a (1).jpg', { from });
    expect(get).toContain('/photos/images/a%20%281%29.jpg?');
    expect(sig(get)).not.toBe(
      sig(signedUrl(r2, 'PUT', 'images/a (1).jpg', { from })),
    );
    expect(sig(get)).not.toBe(
      sig(signedUrl(r2, 'GET', 'images/b.jpg', { from })),
    );
  });
});
