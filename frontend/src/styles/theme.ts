import type { ViewStyle } from 'react-native';

/**
 * The app's look: one light and one dark theme, both square-cornered with
 * hairline borders and no shadows, so the photos are the color. Components
 * consume tokens (never hardcoded colors/borders).
 */

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  textPrimary: string;
  textSecondary: string;
  divider: string;
  /** The accent. Doubles as the "active/selected" color everywhere. */
  primary: string;
  primaryContrast: string;
  error: string;
}

export interface Theme {
  colors: ThemeColors;
  /** Chrome border width. */
  hairline: number;
  /**
   * Composite style fragments, MUI-`components`-style. Spread one onto the
   * matching container and it carries the theme's whole treatment (background,
   * border). Override individual keys after spreading if a
   * call site needs to (e.g. an active border color).
   */
  surfaces: {
    /** Anchored menus / popovers. */
    popover: ViewStyle;
    /** Sectioned cards: collapsible filter sections, settings lists. */
    card: ViewStyle;
    /** Small dismissible/toggle chips. */
    chip: ViewStyle;
    /** The floating bottom bar. */
    bar: ViewStyle;
  };
  /** Animation durations (ms) shared by all animated chrome. */
  motion: { fast: number; base: number };
}

const MOTION = { fast: 140, base: 220 } as const;

const LIGHT: ThemeColors = {
  background: 'hsl(0, 0%, 100%)',
  surface: 'hsl(0, 0%, 95%)',
  surfaceElevated: 'hsl(0, 0%, 90%)',
  textPrimary: 'hsl(0, 0%, 10%)',
  textSecondary: 'hsl(0, 0%, 30%)',
  divider: 'hsl(0, 0%, 80%)',
  primary: 'hsl(0, 0%, 10%)',
  primaryContrast: 'hsl(0, 0%, 100%)',
  error: 'hsl(0, 70%, 45%)',
};

const DARK: ThemeColors = {
  background: 'hsl(0, 0%, 10%)',
  surface: 'hsl(0, 0%, 20%)',
  surfaceElevated: 'hsl(0, 0%, 15%)',
  textPrimary: 'hsl(0, 0%, 90%)',
  textSecondary: 'hsl(0, 0%, 80%)',
  divider: 'hsl(0, 0%, 20%)',
  primary: 'hsl(0, 0%, 80%)',
  primaryContrast: 'hsl(0, 0%, 10%)',
  error: 'hsl(0, 70%, 50%)',
};

function buildTheme(colors: ThemeColors): Theme {
  const framed: ViewStyle = {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.divider,
  };
  return {
    colors,
    hairline: 1,
    surfaces: {
      popover: { ...framed },
      card: { ...framed },
      chip: { ...framed, backgroundColor: colors.surfaceElevated },
      bar: { ...framed },
    },
    motion: MOTION,
  };
}

export const THEMES = {
  light: buildTheme(LIGHT),
  dark: buildTheme(DARK),
};
