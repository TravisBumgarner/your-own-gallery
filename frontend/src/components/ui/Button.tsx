import {
  Pressable,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from 'react-native';

import { SPACING, TOUCH } from '../../styles/styleConsts';
import { useTheme } from '../../styles/useTheme';
import { AppText, type TextVariant, type TextWeight } from './AppText';

type ButtonVariant = 'filled' | 'outline' | 'text';
type ButtonSize = 'compact' | 'regular' | 'touch';

const SIZES: Record<
  ButtonSize,
  { layout: ViewStyle; text: TextVariant; weight: TextWeight }
> = {
  compact: {
    layout: { paddingHorizontal: SPACING.SMALL, paddingVertical: SPACING.TINY },
    text: 'label',
    weight: 'medium',
  },
  regular: {
    layout: {
      paddingHorizontal: SPACING.MEDIUM,
      paddingVertical: SPACING.SMALL,
    },
    text: 'meta',
    weight: 'bold',
  },
  touch: {
    layout: { height: TOUCH.BUTTON, paddingHorizontal: 14 },
    text: 'lead',
    weight: 'bold',
  },
};

interface ButtonProps {
  label: string;
  onPress: () => void;
  /**
   * `filled` is the main action, `outline` a bordered choice, and `text` an underlined link-style action (Clear all, Undo).
   */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** For a pair of choices: shows this one as the picked one. */
  selected?: boolean;
  /** Grow to fill the row. */
  stretch?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** A labelled button. */
export function Button({
  label,
  onPress,
  variant = 'filled',
  size = 'regular',
  selected,
  stretch = false,
  accessibilityLabel,
  style,
}: ButtonProps) {
  const theme = useTheme();
  const { colors } = theme;
  const preset = SIZES[size];
  const filled = variant === 'filled' || selected === true;

  const foreground = filled ? colors.primaryContrast : colors.textPrimary;
  const surface: ViewStyle =
    variant === 'text' && !filled
      ? {}
      : {
          borderRadius: theme.radius.control,
          backgroundColor: filled ? colors.primary : colors.background,
          ...(variant === 'outline' && {
            borderWidth: 1,
            borderColor: colors.textPrimary,
          }),
        };

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.button,
        preset.layout,
        variant === 'text' && styles.textOnly,
        variant === 'text' && size === 'touch' && { height: TOUCH.TARGET },
        surface,
        stretch && styles.stretch,
        { opacity: pressed ? 0.6 : 1 },
        style,
      ]}
    >
      <AppText
        variant={
          variant === 'text' && size === 'touch' ? 'control' : preset.text
        }
        weight={variant === 'text' ? 'regular' : preset.weight}
        color={foreground}
        style={variant === 'text' && styles.underline}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stretch: {
    flex: 1,
  },
  textOnly: {
    paddingHorizontal: 9,
  },
  underline: {
    textDecorationLine: 'underline',
  },
});
