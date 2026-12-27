import { MaterialIcons } from '@expo/vector-icons';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { SPACING, TOUCH } from '../../styles/styleConsts';
import { useTheme } from '../../styles/useTheme';
import { AppText } from './AppText';
import { IconButton, type IconName } from './IconButton';

interface ChipProps {
  label: string;
  /** Shown after the label, e.g. the number of results the option gives. */
  count?: number;
  /** Selected. Filled with the accent color. */
  active?: boolean;
  /** Tapping the chip body. Omit for a chip that is only removable. */
  onPress?: () => void;
  /** Adds a separate X button; only the X removes. */
  onRemove?: () => void;
  icon?: IconName;
  disabled?: boolean;
  /** `touch` is 44px tall for phones; `compact` is the desktop sidebar size. */
  size?: 'compact' | 'touch';
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** A selectable or removable pill: filter options and active filters. */
export function Chip({
  label,
  count,
  active = false,
  onPress,
  onRemove,
  icon,
  disabled = false,
  size = 'compact',
  accessibilityLabel,
  style,
}: ChipProps) {
  const theme = useTheme();
  const { colors } = theme;
  const touch = size === 'touch';

  const foreground = active
    ? colors.primaryContrast
    : disabled
      ? colors.textSecondary
      : colors.textPrimary;
  const countColor = active ? colors.primaryContrast : colors.textSecondary;

  const surface: ViewStyle = {
    ...theme.surfaces.chip,
    ...(active && { backgroundColor: colors.primary }),
    ...(disabled && !active && { backgroundColor: colors.surface }),
    ...(theme.hairline > 0 && {
      borderColor: active ? colors.primary : colors.divider,
    }),
  };

  const body = (
    <>
      {icon ? <MaterialIcons name={icon} size={12} color={countColor} /> : null}
      <AppText
        variant={touch ? 'body' : 'label'}
        color={foreground}
        numberOfLines={1}
      >
        {label}
      </AppText>
      {count !== undefined ? (
        <AppText
          variant={touch ? 'meta' : 'caption'}
          color={countColor}
          tabular
        >
          {count}
        </AppText>
      ) : null}
    </>
  );

  const layout = [
    styles.chip,
    touch ? styles.touch : styles.compact,
    onRemove && styles.withRemove,
    surface,
    style,
  ];

  if (!onPress) {
    return (
      <View style={layout}>
        {body}
        {onRemove ? (
          <RemoveButton
            label={label}
            color={foreground}
            touch={touch}
            onRemove={onRemove}
          />
        ) : null}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => [layout, { opacity: pressed ? 0.6 : 1 }]}
    >
      {body}
      {onRemove ? (
        <RemoveButton
          label={label}
          color={foreground}
          touch={touch}
          onRemove={onRemove}
        />
      ) : null}
    </Pressable>
  );
}

function RemoveButton({
  label,
  color,
  touch,
  onRemove,
}: {
  label: string;
  color: string;
  touch: boolean;
  onRemove: () => void;
}) {
  return (
    <IconButton
      icon="close"
      label={`Remove ${label}`}
      onPress={onRemove}
      size={touch ? TOUCH.TARGET : 24}
      iconSize={12}
      color={color}
    />
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  compact: {
    gap: SPACING.TINY,
    paddingHorizontal: SPACING.SMALL,
    paddingVertical: SPACING.TINY,
  },
  touch: {
    gap: 5,
    height: TOUCH.TARGET,
    paddingHorizontal: 10,
  },
  // The X button supplies the right-hand padding itself.
  withRemove: {
    paddingRight: 0,
  },
});
