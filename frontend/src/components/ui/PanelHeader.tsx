import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { SPACING, TOUCH } from '../../styles/styleConsts';
import { useTheme } from '../../styles/useTheme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';

interface PanelHeaderProps {
  title: string;
  /** Shows a back arrow before the title. */
  onBack?: () => void;
  backLabel?: string;
  /** Shows a close button at the far right. */
  onClose?: () => void;
  /** Extra controls placed between the title and the close button. */
  action?: ReactNode;
  /** `touch` uses 44px buttons for phones; `compact` is the desktop size. */
  size?: 'compact' | 'touch';
}

/** The title bar of a panel, sheet or dialog. */
export function PanelHeader({
  title,
  onBack,
  backLabel = 'Back',
  onClose,
  action,
  size = 'compact',
}: PanelHeaderProps) {
  const theme = useTheme();
  const touch = size === 'touch';
  const buttonSize = touch ? TOUCH.ROW : 32;

  return (
    <View
      style={[
        styles.header,
        touch ? styles.touch : styles.compact,
        {
          borderBottomWidth: theme.hairline,
          borderBottomColor: theme.colors.divider,
        },
      ]}
    >
      {onBack ? (
        <IconButton
          icon="arrow-back"
          label={backLabel}
          onPress={onBack}
          size={buttonSize}
        />
      ) : null}
      <AppText
        variant={touch ? 'title' : 'body'}
        weight={touch ? 'bold' : 'medium'}
        numberOfLines={1}
        style={styles.title}
      >
        {title}
      </AppText>
      {action}
      {onClose ? (
        <IconButton
          icon="close"
          label={`Close ${title}`}
          onPress={onClose}
          size={buttonSize}
          tooltip
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  compact: {
    gap: SPACING.MEDIUM,
    paddingHorizontal: SPACING.MEDIUM,
    paddingVertical: SPACING.SMALL,
  },
  touch: {
    gap: SPACING.TINY,
    minHeight: TOUCH.ROW,
    paddingLeft: 12,
    paddingRight: SPACING.TINY,
  },
  title: {
    flex: 1,
    minWidth: 0,
  },
});
