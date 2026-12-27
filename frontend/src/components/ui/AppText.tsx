import type { ReactNode } from 'react';
import { type StyleProp, Text, type TextStyle } from 'react-native';

import { TEXT_SIZES } from '../../styles/styleConsts';
import type { ThemeColors } from '../../styles/theme';
import { useTheme } from '../../styles/useTheme';

export type TextVariant = keyof typeof TEXT_SIZES;
export type TextTone =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'contrast'
  | 'error';
export type TextWeight = 'regular' | 'medium' | 'bold';

const WEIGHTS: Record<TextWeight, TextStyle['fontWeight']> = {
  regular: '400',
  medium: '600',
  bold: '700',
};

const DEFAULT_WEIGHT: Partial<Record<TextVariant, TextWeight>> = {
  title: 'bold',
  heading: 'medium',
  display: 'bold',
};

const TONE_COLOR: Record<TextTone, keyof ThemeColors> = {
  primary: 'textPrimary',
  secondary: 'textSecondary',
  accent: 'primary',
  contrast: 'primaryContrast',
  error: 'error',
};

interface AppTextProps {
  children: ReactNode;
  variant?: TextVariant;
  tone?: TextTone;
  weight?: TextWeight;
  /** Overrides tone, for text that sits on a non-theme color. */
  color?: string;
  /** Small-caps style section label: uppercase with wide tracking. */
  eyebrow?: boolean;
  /** Fixed-width digits, so counts don't shift as they change. */
  tabular?: boolean;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
}

/** The only place font sizes, weights and text colors are decided. */
export function AppText({
  children,
  variant = 'body',
  tone = 'primary',
  weight,
  color,
  eyebrow = false,
  tabular = false,
  numberOfLines,
  style,
}: AppTextProps) {
  const theme = useTheme();
  const resolvedWeight = weight ?? DEFAULT_WEIGHT[variant] ?? 'regular';
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        {
          fontSize: TEXT_SIZES[variant],
          fontWeight: WEIGHTS[resolvedWeight],
          color: color ?? theme.colors[TONE_COLOR[tone]],
        },
        eyebrow && { letterSpacing: 0.5, textTransform: 'uppercase' },
        tabular && { fontVariant: ['tabular-nums'] },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
