import { Platform } from 'react-native';

// The app talks to exactly one backend, fixed when the app is built.
//
// Production web is served BY the backend, so the backend is just this page's
// origin: relative requests ('/api/...', '/images/...') reach it and the base
// URL is ''. In web dev (`expo start --web`) and on native the backend runs
// somewhere else, so the build supplies its address in
// EXPO_PUBLIC_API_BASE_URL.
const IS_PRODUCTION_WEB = Platform.OS === 'web' && !__DEV__;

// Trailing slashes are stripped so callers can always join with a
// leading-slash path (`${getServerUrl()}/api/...`).
const SERVER_URL = IS_PRODUCTION_WEB
  ? ''
  : (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

/** The backend base URL (no trailing slash). '' means this page's origin. */
export function getServerUrl(): string {
  return SERVER_URL;
}

/** True when a native build was made without EXPO_PUBLIC_API_BASE_URL. Such a
 *  build has no backend to talk to (there is no page origin to fall back on),
 *  so it can never log in. */
export const SERVER_URL_MISSING = Platform.OS !== 'web' && SERVER_URL === '';
