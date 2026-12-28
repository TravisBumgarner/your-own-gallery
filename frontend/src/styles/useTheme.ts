import { useColorScheme } from 'react-native';

import { THEMES, type Theme } from './theme';

/** The light or dark theme, whichever the device is set to. */
export function useTheme(): Theme {
  return THEMES[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
