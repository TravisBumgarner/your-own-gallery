import { MaterialIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from 'react-native';

import { TOUCH } from '../../styles/styleConsts';
import { useTheme } from '../../styles/useTheme';
import { Tooltip } from '../Tooltip';

export type IconName = ComponentProps<typeof MaterialIcons>['name'];

interface IconButtonProps {
  icon: IconName;
  /** Read by screen readers, and shown as the tooltip when `tooltip` is set. */
  label: string;
  onPress: () => void;
  /** Square edge in px. Defaults to the phone touch target. */
  size?: number;
  iconSize?: number;
  /** Overrides the theme text color, for icons on a non-theme background. */
  color?: string;
  disabled?: boolean;
  tooltip?: boolean;
  /** Set for buttons that open or close something. */
  expanded?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** An icon-only button. Always labelled; touch-target sized unless told otherwise. */
export function IconButton({
  icon,
  label,
  onPress,
  size = TOUCH.TARGET,
  iconSize = 16,
  color,
  disabled = false,
  tooltip = false,
  expanded,
  style,
}: IconButtonProps) {
  const { colors } = useTheme();
  const tint =
    color ?? (disabled ? colors.textSecondary : colors.textPrimary);

  const button = (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, expanded }}
      style={({ pressed }) => [
        styles.button,
        { width: size, height: size },
        { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
        style,
      ]}
    >
      <MaterialIcons name={icon} size={iconSize} color={tint} />
    </Pressable>
  );

  return tooltip ? <Tooltip title={label}>{button}</Tooltip> : button;
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
