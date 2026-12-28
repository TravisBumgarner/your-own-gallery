export const SPACING = {
  TINY: 4,
  SMALL: 10,
  MEDIUM: 20,
  LARGE: 36,
} as const;

export const FONT_SIZES = {
  TINY: 10,
  SMALL: 12,
  MEDIUM: 16,
  LARGE: 24,
} as const;

// Colors, radii, borders and shadows all live in the theme system now —
// see ./theme.ts (definitions) and ./useTheme.ts (the hook).

export const FORM_MAX_WIDTH = 400;

// Heights of the shared components in components/ui, in px.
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
} as const;
