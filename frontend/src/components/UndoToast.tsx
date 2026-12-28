import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TOUCH } from '../styles/styleConsts';
import { useTheme } from '../styles/useTheme';
import { BOTTOM_BAR_CLEARANCE } from './BottomBar';
import { AppText, Button } from './ui';

interface UndoToastProps {
  /** What just happened, e.g. "Beach removed". Null hides the toast. */
  message: string | null;
  onUndo: () => void;
}

/** A short-lived notice above the bottom bar with an Undo button. */
export default function UndoToast({ message, onUndo }: UndoToastProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  if (!message) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.toast,
        theme.surfaces.popover,
        { bottom: insets.bottom + BOTTOM_BAR_CLEARANCE },
      ]}
    >
      <AppText variant="control" numberOfLines={1} style={styles.message}>
        {message}
      </AppText>
      <Button label="Undo" variant="text" size="touch" onPress={onUndo} />
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 9,
    right: 9,
    zIndex: 50,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH.ROW,
    paddingLeft: 12,
  },
  message: {
    flex: 1,
    minWidth: 0,
  },
});
