import type { ViewStyle } from 'react-native';

/**
 * The app's look: one light and one dark theme, both square-cornered with
 * hairline borders and no shadows, so the photos are the color. Components
 * consume tokens (never hardcoded radii/borders).
 */

export type ColorSchemeName = 'light' | 'dark';

export interface ThemeColors {
  background: string;
  backgroundSubtle: string;
  surface: string;
  surfaceElevated: string;
  textPrimary: string;
  textSecondary: string;
  divider: string;
  /** The accent. Doubles as the "active/selected" color everywhere. */
  primary: string;
  primaryContrast: string;
  error: string;
  /** Modal backdrop color. */
  scrim: string;
}

export interface Theme {
  scheme: ColorSchemeName;
  colors: ThemeColors;
  radius: {
    /** Buttons, inputs, steppers. */
    control: number;
    /** Small chips / pills / toggles. */
    chip: number;
    /** Sectioned cards (collapsible sections, settings lists). */
    card: number;
    /** Sidebars, dialogs, large containers. */
    panel: number;
  };
  /** Chrome border width. */
  hairline: number;
  /**
   * Composite style fragments, MUI-`components`-style. Spread one onto the
   * matching container and it carries the theme's whole treatment (background,
   * border, radius, shadow). Override individual keys after spreading if a
   * call site needs to (e.g. an active border color).
   */
  surfaces: {
    /** Centered modal dialogs. */
    dialog: ViewStyle;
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
  backgroundSubtle: 'hsl(0, 0%, 90%)',
  surface: 'hsl(0, 0%, 95%)',
  surfaceElevated: 'hsl(0, 0%, 90%)',
  textPrimary: 'hsl(0, 0%, 10%)',
  textSecondary: 'hsl(0, 0%, 30%)',
  divider: 'hsl(0, 0%, 80%)',
  primary: 'hsl(0, 0%, 10%)',
  primaryContrast: 'hsl(0, 0%, 100%)',
  error: 'hsl(0, 70%, 45%)',
  scrim: 'rgba(0, 0, 0, 0.45)',
};

const DARK: ThemeColors = {
  background: 'hsl(0, 0%, 10%)',
  backgroundSubtle: 'hsl(0, 0%, 15%)',
  surface: 'hsl(0, 0%, 20%)',
  surfaceElevated: 'hsl(0, 0%, 15%)',
  textPrimary: 'hsl(0, 0%, 90%)',
  textSecondary: 'hsl(0, 0%, 80%)',
  divider: 'hsl(0, 0%, 20%)',
  primary: 'hsl(0, 0%, 80%)',
  primaryContrast: 'hsl(0, 0%, 10%)',
  error: 'hsl(0, 70%, 50%)',
  scrim: 'rgba(0, 0, 0, 0.6)',
};

function buildTheme(scheme: ColorSchemeName): Theme {
  const colors = scheme === 'dark' ? DARK : LIGHT;
  const framed: ViewStyle = {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: 0,
  };
  return {
    scheme,
    colors,
    radius: { control: 0, chip: 0, card: 0, panel: 0 },
    hairline: 1,
    surfaces: {
      dialog: { ...framed },
      popover: { ...framed },
      card: { ...framed },
      chip: { ...framed, backgroundColor: colors.surfaceElevated },
      bar: { ...framed },
    },
    motion: MOTION,
  };
}

export const THEMES: Record<ColorSchemeName, Theme> = {
  light: buildTheme('light'),
  dark: buildTheme('dark'),
};
