import { MaterialIcons } from '@expo/vector-icons';
import { type ReactNode, useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { FONT_SIZES, SPACING } from '../styles/styleConsts';
import { useTheme } from '../styles/useTheme';
import { Tooltip } from './Tooltip';

const DESKTOP_WIDTH = 350;
/** Below this the phone layout is used, which has no sidebar. */
export const MOBILE_BREAKPOINT = 600;

interface SlidePanelProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Optional element rendered in the header, before the close button. */
  headerAction?: ReactNode;
  /** Desktop panel width in px. Defaults to 350. */
  desktopWidth?: number;
}

/**
 * The desktop sidebar that holds Search, Filters, Sort or Folders. It slides in
 * from the left and pushes the content aside. Phones use FilterSheet instead.
 */
export default function SlidePanel({
  visible,
  onClose,
  title,
  children,
  headerAction,
  desktopWidth = DESKTOP_WIDTH,
}: SlidePanelProps) {
  const theme = useTheme();
  const palette = theme.colors;
  const { width: windowWidth } = useWindowDimensions();
  const isMobile = windowWidth < MOBILE_BREAKPOINT;
  // Slide progress: drives both width and content fade.
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, {
      duration: theme.motion.base,
      easing: Easing.inOut(Easing.cubic),
    });
  }, [visible, progress, theme.motion.base]);

  const outerStyle = useAnimatedStyle(() => ({
    width: progress.value * desktopWidth,
  }));
  const innerStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  if (isMobile) return null;

  return (
    <Animated.View
      style={[
        outerStyle,
        { overflow: 'hidden' },
        {
          backgroundColor: palette.background,
          borderRightWidth: theme.hairline,
          borderRightColor: palette.divider,
        },
      ]}
    >
      <Animated.View style={[innerStyle, { width: desktopWidth, flex: 1 }]}>
        <View
          style={[
            styles.header,
            {
              backgroundColor: palette.surface,
              borderBottomWidth: theme.hairline,
              borderBottomColor: palette.divider,
            },
          ]}
        >
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            {title}
          </Text>
          {headerAction}
          <Tooltip title={`Close ${title}`}>
            <Pressable
              onPress={onClose}
              accessibilityLabel={`Close ${title}`}
              style={({ pressed }) => [
                styles.closeButton,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <MaterialIcons
                name="close"
                size={20}
                color={palette.textPrimary}
              />
            </Pressable>
          </Tooltip>
        </View>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.MEDIUM,
    paddingVertical: SPACING.SMALL,
    gap: SPACING.MEDIUM,
  },
  title: {
    flex: 1,
    fontSize: FONT_SIZES.MEDIUM,
    fontWeight: '600',
  },
  closeButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
