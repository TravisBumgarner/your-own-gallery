import { MaterialIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from 'react-native';

import { SPACING, TOUCH } from '../../styles/styleConsts';
import { useTheme } from '../../styles/useTheme';
import { AppText, type TextVariant } from './AppText';
import type { IconName } from './IconButton';

type RowSize = 'compact' | 'regular' | 'touch' | 'touchTall';

const SIZES: Record<
  RowSize,
  { layout: ViewStyle; icon: number; text: TextVariant; meta: TextVariant }
> = {
  compact: {
    layout: {
      minHeight: 28,
      gap: SPACING.TINY,
      paddingHorizontal: SPACING.SMALL,
      paddingVertical: SPACING.TINY,
    },
    icon: 14,
    text: 'label',
    meta: 'caption',
  },
  regular: {
    layout: {
      gap: SPACING.SMALL,
      paddingHorizontal: SPACING.MEDIUM,
      paddingVertical: SPACING.SMALL,
    },
    icon: 16,
    text: 'label',
    meta: 'caption',
  },
  touch: {
    layout: { height: TOUCH.ROW, gap: 10, paddingHorizontal: 12 },
    icon: 16,
    text: 'lead',
    meta: 'control',
  },
  touchTall: {
    layout: { height: TOUCH.ROW_TALL, gap: 10, paddingHorizontal: 12 },
    icon: 16,
    text: 'lead',
    meta: 'control',
  },
};

interface RowProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  /** Part of the label to bold, as [start, end): the text a search matched. */
  match?: [number, number];
  /** Right-aligned secondary text, e.g. a count or the current value. */
  meta?: string | number;
  /** Anything placed after the label and meta, e.g. a check or chevron. */
  trailing?: ReactNode;
  /** The current choice: tinted background, accent label. */
  selected?: boolean;
  /** Keyboard highlight: tinted background plus an accent bar on the left. */
  highlighted?: boolean;
  disabled?: boolean;
  /** Draws a hairline under the row. */
  divider?: boolean;
  /** Extra left padding in px, for nested rows such as subfolders. */
  indent?: number;
  size?: RowSize;
  accessibilityLabel?: string;
  /** Set for rows that open or close something. */
  expanded?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** One tappable line in a list: search results, sort options, folders, menus. */
export function Row({
  label,
  onPress,
  icon,
  match,
  meta,
  trailing,
  selected = false,
  highlighted = false,
  disabled = false,
  divider = false,
  indent = 0,
  size = 'regular',
  accessibilityLabel,
  expanded,
  style,
}: RowProps) {
  const { colors } = useTheme();
  const preset = SIZES[size];
  const basePadding = Number(preset.layout.paddingHorizontal ?? 0);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled, expanded }}
      style={({ pressed }) => [
        styles.row,
        preset.layout,
        {
          paddingLeft: basePadding + indent,
          backgroundColor:
            pressed || selected || highlighted
              ? colors.surfaceElevated
              : 'transparent',
          borderLeftColor: highlighted ? colors.primary : 'transparent',
        },
        divider && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        style,
      ]}
    >
      {icon ? (
        <MaterialIcons
          name={icon}
          size={preset.icon}
          color={
            selected
              ? colors.primary
              : disabled
                ? colors.textSecondary
                : colors.textPrimary
          }
        />
      ) : null}
      <AppText
        variant={preset.text}
        tone={disabled ? 'secondary' : selected ? 'accent' : 'primary'}
        weight={selected ? 'medium' : 'regular'}
        numberOfLines={1}
        style={styles.label}
      >
        {match ? (
          <>
            {label.slice(0, match[0])}
            <AppText
              variant={preset.text}
              tone={disabled ? 'secondary' : selected ? 'accent' : 'primary'}
              weight="bold"
            >
              {label.slice(match[0], match[1])}
            </AppText>
            {label.slice(match[1])}
          </>
        ) : (
          label
        )}
      </AppText>
      {meta !== undefined ? (
        <AppText variant={preset.meta} tone="secondary" tabular>
          {meta}
        </AppText>
      ) : null}
      {trailing}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    // Always reserved, so highlighting a row doesn't shift its text sideways.
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
  },
  label: {
    flex: 1,
    minWidth: 0,
  },
});
