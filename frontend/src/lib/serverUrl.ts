// The app talks to exactly one backend, fixed when the app is built.
//
// In production the backend serves this page, so the backend is just this page's
// origin: relative requests ('/api/...', '/images/...') reach it and the base
// URL is ''. In development the backend runs on another port, given by
// EXPO_PUBLIC_API_BASE_URL.

// Trailing slashes are stripped so callers can always join with a
// leading-slash path (`${getServerUrl()}/api/...`).
const SERVER_URL = __DEV__
  ? (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').trim().replace(/\/+$/, '')
  : '';

/** The backend base URL (no trailing slash). '' means this page's origin. */
export function getServerUrl(): string {
  return SERVER_URL;
}
