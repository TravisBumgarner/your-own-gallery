export const SPACING = {
  TINY: 4,
  SMALL: 10,
  MEDIUM: 20,
  LARGE: 36,
  HUGE: 48,
} as const;

export const FONT_SIZES = {
  TINY: 10,
  SMALL: 12,
  MEDIUM: 16,
  LARGE: 24,
  HUGE: 32,
} as const;

// Colors, radii, borders and shadows all live in the theme system now —
// see ./theme.ts (definitions) and ./useTheme.ts (the hook).

export const FORM_MAX_WIDTH = 400;

// Sizes for the shared components in components/ui. The phone sizes here
// were first drawn at 44px targets and 16-17px text, then cut by a quarter
// because too little fit on screen. The compact sizes are the desktop
// sidebar's.
export const TOUCH = {
  TARGET: 33,
  ROW: 39,
  ROW_TALL: 42,
  BUTTON: 39,
} as const;

export const TEXT_SIZES = {
  caption: 10,
  label: 12,
  meta: 11,
  control: 12,
  body: 12,
  lead: 13,
  title: 14,
  heading: 24,
  display: 32,
} as const;
