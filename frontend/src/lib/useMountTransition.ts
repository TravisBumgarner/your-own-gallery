import { useEffect, useState } from 'react';
import {
  Easing,
  runOnJS,
  type SharedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/**
 * Drives enter/exit animations for conditionally-rendered chrome (menus,
 * dialogs, overlays). Keeps the element mounted until the exit animation
 * finishes; `progress` eases 0→1 on show and 1→0 on hide.
 */
export function useMountTransition(
  visible: boolean,
  durationIn = 220,
  durationOut = 140,
): { mounted: boolean; progress: SharedValue<number> } {
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  // Mount synchronously with the show flag (render-phase state adjustment),
  // so the enter animation starts from the first visible frame.
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      progress.value = withTiming(1, {
        duration: durationIn,
        easing: Easing.out(Easing.cubic),
      });
    } else {
      progress.value = withTiming(
        0,
        { duration: durationOut, easing: Easing.in(Easing.cubic) },
        (finished) => {
          if (finished) runOnJS(setMounted)(false);
        },
      );
    }
  }, [visible, durationIn, durationOut, progress]);

  return { mounted, progress };
}
