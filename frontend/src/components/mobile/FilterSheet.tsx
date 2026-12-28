import { StyleSheet, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFilterCounts } from '../../lib/counts';
import { clearFilterRows, countFilterRows } from '../../lib/filters';
import { useKeyboardInset } from '../../lib/keyboard';
import type { PhotoFilters } from '../../lib/types';
import { TOUCH } from '../../styles/styleConsts';
import { useTheme } from '../../styles/useTheme';
import { formatPhotoCount } from '../../utils/format';
import { Button, IconButton } from '../ui';
import FilterViews from '../filters/FilterViews';
import type { SheetView } from '../filters/sheetData';

interface FilterSheetProps {
  view: SheetView;
  onViewChange: (view: SheetView) => void;
  onClose: () => void;
  filters: PhotoFilters;
  onFiltersChange: (
    next: PhotoFilters,
    options?: { history?: 'push' | 'replace' },
  ) => void;
  onFiltersUpdate: (
    change: (current: PhotoFilters) => PhotoFilters,
    options?: { history?: 'push' | 'replace' },
  ) => void;
  /**
   * 0 (closed) to 1 (open), from the screen's mount transition: the panel
   * rises and fades in as it opens and reverses as it closes.
   */
  progress: SharedValue<number>;
  /** The grid's own count, shown until the sheet's counts arrive. */
  fallbackTotal: number | null;
  /** Show only the filters the stats page has. */
  forStats?: boolean;
}

/**
 * The phone's full-screen panels: Search, Filters (and the lists and
 * calendar opened from it) and Folders, swapped in place by `view`. The
 * footer holds a button saying how many photos match (which closes it),
 * Clear filters when any are on, and a close button.
 */
export default function FilterSheet({
  view,
  onViewChange,
  onClose,
  filters,
  onFiltersChange,
  onFiltersUpdate,
  progress,
  fallbackTotal,
  forStats = false,
}: FilterSheetProps) {
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const { counts, stale: countsStale } = useFilterCounts(filters, true);

  const panelName =
    view === 'search' ? 'Search' : view === 'folders' ? 'Folders' : 'Filters';
  const total = counts?.total ?? fallbackTotal;

  const motionStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 40 }],
  }));

  return (
    <Animated.View
      accessibilityLabel={panelName}
      style={[
        styles.sheet,
        motionStyle,
        {
          // Pinned to both edges (less the keyboard), so the footer can
          // never end up below the visible area.
          top: insets.top,
          bottom: keyboard,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <FilterViews
        view={view}
        onViewChange={onViewChange}
        filters={filters}
        onFiltersChange={onFiltersChange}
        onFiltersUpdate={onFiltersUpdate}
        counts={counts}
        countsStale={countsStale}
        onSearchDone={onClose}
        forStats={forStats}
      />

      <View
        style={[
          styles.footer,
          {
            borderTopColor: colors.divider,
            paddingBottom: keyboard > 0 ? 10 : Math.max(insets.bottom, 10) + 6,
          },
        ]}
      >
        <Button
          label={
            total === null
              ? 'Show photos'
              : total > 0
                ? `Show ${formatPhotoCount(total)}`
                : 'No photos match'
          }
          size="touch"
          stretch
          onPress={onClose}
        />
        {countFilterRows(filters) > 0 ? (
          <Button
            label="Clear filters"
            variant="text"
            size="touch"
            onPress={() => onFiltersChange(clearFilterRows(filters))}
          />
        ) : null}
        <IconButton
          icon="close"
          label={`Close ${panelName.toLowerCase()}`}
          onPress={onClose}
          size={TOUCH.BUTTON}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 200,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 12,
    paddingRight: 4,
    paddingTop: 8,
    borderTopWidth: 1,
  },
});
