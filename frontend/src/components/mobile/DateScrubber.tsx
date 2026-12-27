import { MaterialIcons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  PanResponder,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  fractionOfSection,
  type ScrubSection,
  scrubLabel,
  sectionAtFraction,
  yearTicks,
} from '../../lib/scrubber';
import { useTheme } from '../../styles/useTheme';
import { AppText } from '../ui';

const HANDLE_HEIGHT = 36;
/** The handle's width at rest: room for a year and the arrows. */
const RESTING_WIDTH = 72;
/** Holding still this long mid-drag loads that spot without letting go. */
const PAUSE_MS = 350;
/** How far one arrow-key press moves, as a share of the library. */
const KEY_STEP = 0.05;
/** Year markers closer together than this are thinned out. */
const MIN_TICK_GAP = 24;

interface DateScrubberProps {
  /** Every month in the grid's order, with its photo count. */
  sections: ScrubSection[];
  /** Index of the month at the top of the grid right now. */
  currentIndex: number;
  /** Go to a month by its index in `sections`. */
  onJump: (index: number) => void;
  /** Space to leave above and below the track, in px. */
  top: number;
  bottom: number;
}

/**
 * A handle on the right edge for jumping through the library by date. Its
 * position follows how many photos each month holds, so halfway down is
 * halfway through the photos. It shows the year; while dragged it stretches
 * across the screen with the month and year at the left, clear of the
 * finger, plus a marker for each year. The grid goes to the spot on
 * release, or after a short pause. Arrow keys move it too.
 */
export default function DateScrubber({
  sections,
  currentIndex,
  onJump,
  top,
  bottom,
}: DateScrubberProps) {
  const theme = useTheme();
  const { colors } = theme;
  const [trackHeight, setTrackHeight] = useState(0);
  const [trackWidth, setTrackWidth] = useState(0);
  // Where the finger has the handle, 0-1; null when not dragging.
  const [dragFraction, setDragFraction] = useState<number | null>(null);

  const trackRef = useRef<View>(null);
  // The pan handlers are created once, so they read the latest values here.
  const live = useRef({ sections, onJump, trackHeight, trackTop: 0 });
  live.current.sections = sections;
  live.current.onJump = onJump;
  live.current.trackHeight = trackHeight;
  const pauseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastJump = useRef(-1);
  // Where the last key press asked to go. The grid takes a moment to get
  // there, and further presses should build on the request, not start over.
  const requested = useRef<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: clears once the grid reports a new position
  useEffect(() => {
    requested.current = null;
  }, [currentIndex]);

  useEffect(
    () => () => {
      if (pauseTimer.current) clearTimeout(pauseTimer.current);
    },
    [],
  );

  const pan = useMemo(() => {
    const jumpTo = (fraction: number) => {
      const index = sectionAtFraction(live.current.sections, fraction);
      if (index === -1 || index === lastJump.current) return;
      lastJump.current = index;
      live.current.onJump(index);
    };
    const fractionAt = (pageY: number) => {
      const usable = live.current.trackHeight - HANDLE_HEIGHT;
      if (usable <= 0) return 0;
      const offset = pageY - live.current.trackTop - HANDLE_HEIGHT / 2;
      return Math.max(0, Math.min(1, offset / usable));
    };
    const moveTo = (pageY: number) => {
      const fraction = fractionAt(pageY);
      setDragFraction(fraction);
      if (pauseTimer.current) clearTimeout(pauseTimer.current);
      pauseTimer.current = setTimeout(() => jumpTo(fraction), PAUSE_MS);
    };
    const finish = (pageY: number) => {
      if (pauseTimer.current) clearTimeout(pauseTimer.current);
      pauseTimer.current = null;
      jumpTo(fractionAt(pageY));
      setDragFraction(null);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        lastJump.current = -1;
        const pageY = event.nativeEvent.pageY;
        trackRef.current?.measureInWindow((_x, y) => {
          live.current.trackTop = y;
          moveTo(pageY);
        });
      },
      onPanResponderMove: (event) => moveTo(event.nativeEvent.pageY),
      onPanResponderRelease: (event) => finish(event.nativeEvent.pageY),
      onPanResponderTerminate: (event) => finish(event.nativeEvent.pageY),
    });
  }, []);

  // While dragged the handle stretches across the screen, so the date reads
  // on the left, clear of the finger on the right.
  const dragging = dragFraction !== null;
  const stretch = useSharedValue(0);
  useEffect(() => {
    stretch.value = withTiming(dragging ? 1 : 0, {
      duration: theme.motion.fast,
    });
  }, [dragging, stretch, theme.motion.fast]);
  const stretchStyle = useAnimatedStyle(() => ({
    width: RESTING_WIDTH + (trackWidth - RESTING_WIDTH) * stretch.value,
  }));

  if (sections.length < 2) return null;

  const restingFraction = fractionOfSection(
    sections,
    Math.max(0, currentIndex),
  );
  const fraction = dragFraction ?? restingFraction;
  const shownIndex = dragging
    ? sectionAtFraction(sections, fraction)
    : Math.max(0, currentIndex);
  const label = scrubLabel(sections[shownIndex]?.key ?? '', dragging);
  const usable = Math.max(0, trackHeight - HANDLE_HEIGHT);

  const stepBy = (amount: number) => {
    const from = requested.current ?? Math.max(0, currentIndex);
    const next = Math.max(
      0,
      Math.min(1, fractionOfSection(sections, from) + amount),
    );
    const index = sectionAtFraction(sections, next);
    // Always move at least one month, even where months are sparse.
    const target =
      index === from
        ? Math.max(0, Math.min(sections.length - 1, from + Math.sign(amount)))
        : index;
    if (target === from) return;
    requested.current = target;
    onJump(target);
  };

  // Year markers, thinned so their labels never overlap.
  const ticks: { year: string; y: number }[] = [];
  if (dragging) {
    for (const tick of yearTicks(sections)) {
      const y = tick.fraction * usable + HANDLE_HEIGHT / 2;
      const previous = ticks[ticks.length - 1];
      if (!previous || y - previous.y >= MIN_TICK_GAP) {
        ticks.push({ year: tick.year, y });
      }
    }
  }

  const webKeys = {
    // Web only: react-native-web passes key events through on focusable views.
    onKeyDown: (event: { key: string; preventDefault: () => void }) => {
      const amount = { ArrowDown: KEY_STEP, ArrowUp: -KEY_STEP }[event.key];
      if (!amount) return;
      event.preventDefault();
      stepBy(amount);
    },
  };

  return (
    <View
      ref={trackRef}
      pointerEvents="box-none"
      onLayout={(event: LayoutChangeEvent) => {
        setTrackHeight(event.nativeEvent.layout.height);
        setTrackWidth(event.nativeEvent.layout.width);
      }}
      style={[styles.track, { top, bottom }]}
    >
      {ticks.map((tick) => (
        <View
          key={tick.year}
          pointerEvents="none"
          style={[
            styles.tick,
            {
              top: tick.y - 11,
              backgroundColor: colors.background,
              borderColor: colors.textPrimary,
            },
          ]}
        >
          <AppText variant="meta" weight="medium">
            {tick.year}
          </AppText>
        </View>
      ))}
      <Animated.View
        {...pan.panHandlers}
        {...webKeys}
        focusable
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Jump to a date, now at ${scrubLabel(sections[shownIndex]?.key ?? '', true)}`}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event: AccessibilityActionEvent) =>
          stepBy(
            event.nativeEvent.actionName === 'increment' ? KEY_STEP : -KEY_STEP,
          )
        }
        style={[
          styles.handle,
          Platform.OS === 'web' && styles.handleWeb,
          { top: fraction * usable, backgroundColor: colors.primary },
          stretchStyle,
        ]}
      >
        <AppText
          variant={dragging ? 'title' : 'meta'}
          weight="bold"
          tone="contrast"
          numberOfLines={1}
        >
          {label}
        </AppText>
        <MaterialIcons
          name="unfold-more"
          size={15}
          color={colors.primaryContrast}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    position: 'absolute',
    // Spans the screen so the handle can stretch across it while dragged;
    // only the handle itself takes touches (pointerEvents: box-none).
    left: 0,
    right: 0,
    zIndex: 20,
  },
  handle: {
    position: 'absolute',
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    // Label at the left end, arrows at the right, at any width.
    justifyContent: 'space-between',
    gap: 3,
    height: HANDLE_HEIGHT,
    overflow: 'hidden',
    paddingLeft: 12,
    paddingRight: 4,
    userSelect: 'none',
  },
  // Web only: stop the page scrolling under a drag, and show it can be grabbed.
  handleWeb: {
    touchAction: 'none',
    cursor: 'grab',
  } as object,
  tick: {
    position: 'absolute',
    // In a column under the handle's own label.
    left: 9,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderWidth: 1,
  },
});
