import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from './AppText';
import { IconButton } from './IconButton';

interface PanelHeaderProps {
  /** Text, or something else to fill the space, such as a search box. */
  title: ReactNode;
  onBack: () => void;
  backLabel: string;
  /** Extra controls after the title. */
  action?: ReactNode;
}

/** The top of a screen opened from another one: a back arrow and a title. */
export function PanelHeader({
  title,
  onBack,
  backLabel,
  action,
}: PanelHeaderProps) {
  return (
    <View style={styles.header}>
      <IconButton
        icon="arrow-back"
        label={backLabel}
        onPress={onBack}
        size={36}
      />
      {typeof title === 'string' ? (
        <AppText variant="title" numberOfLines={1} style={styles.title}>
          {title}
        </AppText>
      ) : (
        <View style={[styles.title, styles.filled]}>{title}</View>
      )}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 36,
    paddingHorizontal: 3,
    paddingBottom: 8,
  },
  title: {
    flex: 1,
    minWidth: 0,
  },
  filled: {
    flexDirection: 'row',
    paddingRight: 9,
  },
});
