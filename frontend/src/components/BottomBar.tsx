import { MaterialIcons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../lib/auth';
import {
  type BottomBarItem,
  useBottomBarItems,
  useBottomBarOptions,
} from '../lib/bottomBar';
import { FONT_SIZES, SPACING, TOUCH } from '../styles/styleConsts';
import type { Palette } from '../styles/usePalette';
import { useTheme } from '../styles/useTheme';
import { useMountTransition } from './AnimatedDialog';
import { MOBILE_BREAKPOINT } from './SlidePanel';
import { AppText, IconButton, Row } from './ui';

/**
 * Space the floating bar takes up above the bottom safe area. Scrolling
 * content pads by this much (plus the inset) so the bar never covers its end.
 */
export const BOTTOM_BAR_CLEARANCE = 64;

/** Widest the bar grows on large screens; it stretches to fit below that. */
const MAX_WIDTH = 350;

interface MenuNavItem {
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  label: string;
  onPress: () => void;
}

/**
 * The single bottom bar, rendered once at the app root. Screen-specific actions
 * are left-justified; the global menu button is right-justified and lives here
 * (not per screen), so it stays in a fixed position and never flashes as you
 * navigate between Gallery and Stats. Hidden on login / when unauthenticated.
 */
export default function BottomBar() {
  const theme = useTheme();
  const palette = theme.colors;
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { isAuthenticated, logout } = useAuth();
  const items = useBottomBarItems();
  const options = useBottomBarOptions();
  const { width } = useWindowDimensions();
  // Phones get a full-width docked bar with thumb-sized buttons; wider
  // screens keep the small floating one.
  const isMobile = width < MOBILE_BREAKPOINT;
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useMountTransition(
    menuOpen,
    theme.motion.base,
    theme.motion.fast,
  );

  const menuStyle = useAnimatedStyle(() => ({
    opacity: menu.progress.value,
    transform: [{ translateY: (1 - menu.progress.value) * 8 }],
  }));

  if (!isAuthenticated || pathname === '/login' || options.hidden) return null;

  const menuItems: MenuNavItem[] = [
    {
      icon: 'photo-library',
      label: 'Gallery',
      onPress: () => router.replace('/'),
    },
    { icon: 'bar-chart', label: 'Stats', onPress: () => router.push('/stats') },
    // Only on screens that have settings of their own to open.
    ...(options.onOpenSettings
      ? [
          {
            icon: 'tune' as const,
            label: 'Settings',
            onPress: options.onOpenSettings,
          },
        ]
      : []),
    { icon: 'logout', label: 'Log out', onPress: logout },
  ];

  return (
    <>
      {menuOpen ? (
        <Pressable
          // Just below the bar's wrap (zIndex 100): catches outside clicks
          // anywhere on the page without sitting under sibling stacking
          // contexts, while the bar and menu stay tappable above it.
          style={[StyleSheet.absoluteFill, { zIndex: 99 }]}
          onPress={() => setMenuOpen(false)}
          accessibilityLabel="Close menu"
        />
      ) : null}

      <View
        style={[
          styles.wrap,
          isMobile
            ? styles.wrapDocked
            : { paddingBottom: insets.bottom + SPACING.SMALL },
        ]}
        pointerEvents="box-none"
      >
        <View
          style={[
            styles.bar,
            theme.surfaces.bar,
            isMobile && [
              styles.barDocked,
              { paddingBottom: insets.bottom + 8 },
            ],
          ]}
        >
          {/* Left: screen-specific actions. */}
          <View style={[styles.leftGroup, isMobile && styles.leftGroupDocked]}>
            {items.map((item) => (
              <BarButton
                key={item.key}
                item={item}
                palette={palette}
                touch={isMobile}
              />
            ))}
          </View>

          {/* Right: the global menu, anchored so it never moves. */}
          <View>
            {menu.mounted ? (
              <Animated.View
                style={[
                  styles.popover,
                  theme.surfaces.popover,
                  isMobile && styles.popoverTouch,
                  menuStyle,
                ]}
              >
                {menuItems.map((item) =>
                  isMobile ? (
                    <Row
                      key={item.label}
                      size="touch"
                      icon={item.icon}
                      label={item.label}
                      selected={
                        (item.label === 'Gallery' && pathname === '/') ||
                        (item.label === 'Stats' && pathname === '/stats')
                      }
                      onPress={() => {
                        setMenuOpen(false);
                        item.onPress();
                      }}
                    />
                  ) : (
                    <Pressable
                      key={item.label}
                      onPress={() => {
                        setMenuOpen(false);
                        item.onPress();
                      }}
                      accessibilityLabel={item.label}
                      style={({ pressed }) => [
                        styles.popoverItem,
                        {
                          backgroundColor: pressed
                            ? palette.surfaceElevated
                            : 'transparent',
                        },
                      ]}
                    >
                      <MaterialIcons
                        name={item.icon}
                        size={20}
                        color={palette.textPrimary}
                      />
                      <Text
                        style={[
                          styles.popoverLabel,
                          { color: palette.textPrimary },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  ),
                )}
              </Animated.View>
            ) : null}

            <BarButton
              item={{
                key: '__menu',
                icon: menuOpen ? 'close' : 'menu',
                label: 'Menu',
                active: menuOpen,
                onPress: () => setMenuOpen((v) => !v),
              }}
              palette={palette}
              touch={isMobile}
            />
          </View>
        </View>
      </View>
    </>
  );
}

function BarButton({
  item,
  palette,
  touch,
}: {
  item: BottomBarItem;
  palette: Palette;
  /** Phone sizing: 52px tall with a readable caption. */
  touch: boolean;
}) {
  if (touch && item.variant === 'wide') {
    // The box holds two separate buttons side by side (open, and clear):
    // a button can't sit inside another button.
    return (
      <View
        style={[
          styles.wideButton,
          {
            backgroundColor: palette.background,
            borderColor: palette.textSecondary,
          },
        ]}
      >
        <Pressable
          onPress={item.onPress}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          style={({ pressed }) => [
            styles.wideMain,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <MaterialIcons
            name={item.icon}
            size={16}
            color={palette.textPrimary}
          />
          <AppText variant="body" numberOfLines={1} style={styles.wideLabel}>
            {item.label}
          </AppText>
        </Pressable>
        {item.onClear ? (
          <IconButton
            icon="close"
            label={`Clear ${item.label}`}
            onPress={item.onClear}
            size={TOUCH.BUTTON - 2}
            iconSize={14}
          />
        ) : null}
      </View>
    );
  }
  if (touch) {
    return (
      <Pressable
        onPress={item.onPress}
        accessibilityRole="button"
        accessibilityLabel={
          item.badge ? `${item.label}, ${item.badge} on` : item.label
        }
        accessibilityState={{ selected: !!item.active }}
        style={({ pressed }) => [
          styles.touchButton,
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <MaterialIcons
          name={item.icon}
          size={18}
          color={item.active ? palette.primary : palette.textPrimary}
        />
        <AppText variant="meta" numberOfLines={1}>
          {item.label}
        </AppText>
        {item.badge ? (
          <View style={[styles.badge, { backgroundColor: palette.primary }]}>
            <AppText variant="caption" weight="bold" tone="contrast" tabular>
              {item.badge}
            </AppText>
          </View>
        ) : null}
      </Pressable>
    );
  }
  return (
    <Pressable
      onPress={item.onPress}
      accessibilityLabel={item.label}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.6 : 1 }]}
    >
      <MaterialIcons
        name={item.icon}
        size={20}
        color={item.active ? palette.primary : palette.textPrimary}
      />
      <Text style={[styles.caption, { color: palette.textSecondary }]}>
        {item.label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SPACING.MEDIUM,
    alignItems: 'center',
    pointerEvents: 'box-none',
    zIndex: 100,
  },
  bar: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.SMALL,
    paddingVertical: SPACING.SMALL,
    elevation: 10,
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  // Phone: the bar spans the screen and sits flush with its bottom edge.
  wrapDocked: {
    paddingHorizontal: 0,
  },
  barDocked: {
    maxWidth: '100%',
    gap: 6,
    paddingHorizontal: 9,
    paddingTop: 8,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderRadius: 0,
  },
  leftGroupDocked: {
    flex: 1,
    gap: 6,
  },
  wideButton: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    height: TOUCH.BUTTON,
    borderWidth: 1,
  },
  wideMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: '100%',
    paddingHorizontal: 10,
  },
  wideLabel: {
    flex: 1,
    minWidth: 0,
  },
  // Sits on the icon's top-right corner.
  badge: {
    position: 'absolute',
    top: 0,
    right: 4,
    minWidth: 14,
    height: 14,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
  },
  touchButton: {
    minWidth: 45,
    height: TOUCH.BUTTON,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: SPACING.TINY,
  },
  button: {
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: SPACING.TINY,
  },
  caption: {
    fontSize: FONT_SIZES.TINY,
  },
  popover: {
    position: 'absolute',
    right: 0,
    bottom: '100%',
    marginBottom: SPACING.SMALL,
    minWidth: 180,
    paddingVertical: SPACING.TINY,
    overflow: 'hidden',
    elevation: 8,
  },
  popoverTouch: {
    minWidth: 200,
  },
  popoverItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.MEDIUM,
    paddingHorizontal: SPACING.MEDIUM,
    paddingVertical: SPACING.SMALL,
  },
  popoverLabel: {
    fontSize: 15,
  },
});
