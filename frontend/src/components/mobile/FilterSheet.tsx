import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalogState } from '../../lib/catalog';
import { useFilterCounts } from '../../lib/counts';
import { clearFilters, hasActiveFilters } from '../../lib/filters';
import { useKeyboardInset } from '../../lib/keyboard';
import type { PhotoFilters } from '../../lib/types';
import { TOUCH } from '../../styles/styleConsts';
import { useTheme } from '../../styles/useTheme';
import { formatPhotoCount } from '../../utils/format';
import { AppText, Button, IconButton } from '../ui';
import DatesView from './DatesView';
import FiltersView, { type FilterRowKey } from './FiltersView';
import FoldersView from './FoldersView';
import OptionListView from './OptionListView';
import RangeValueView from './RangeValueView';
import SearchView from './SearchView';
import type { SheetData, SheetView } from './sheetData';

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
}: FilterSheetProps) {
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const { catalog, status, retry } = useCatalogState();
  const { counts, stale: countsStale } = useFilterCounts(filters, true);

  const data = useMemo<SheetData | null>(
    () =>
      catalog
        ? {
            filters,
            counts,
            countsStale,
            catalog,
            apply: onFiltersChange,
            update: onFiltersUpdate,
          }
        : null,
    [filters, counts, countsStale, catalog, onFiltersChange, onFiltersUpdate],
  );

  // People starts open: it is the commonest way in.
  const [openRow, setOpenRow] = useState<FilterRowKey | null>('people');
  const panelName =
    view === 'search' ? 'Search' : view === 'folders' ? 'Folders' : 'Filters';
  const total = counts?.total ?? fallbackTotal;
  const backToFind = () => onViewChange('find');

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
      <View
        style={[
          styles.body,
          // Lists of rows start at the very top; screens that open with a
          // text box or a back button sit a little below the edge.
          view !== 'find' && view !== 'folders' && styles.bodyInset,
        ]}
      >
        {data ? (
          view === 'search' ? (
            <SearchView data={data} onDone={onClose} />
          ) : view === 'find' ? (
            <FiltersView
              data={data}
              onOpenView={onViewChange}
              openRow={openRow}
              onOpenRowChange={setOpenRow}
            />
          ) : view === 'dates' ? (
            <DatesView data={data} onBack={backToFind} />
          ) : view === 'folders' ? (
            <FoldersView data={data} />
          ) : view === 'iso' ||
            view === 'aperture' ||
            view === 'focalLength' ? (
            <RangeValueView
              // A fresh list (and scroll position) per setting.
              key={view}
              data={data}
              kind={view}
              onBack={backToFind}
            />
          ) : (
            <OptionListView data={data} kind={view} onBack={backToFind} />
          )
        ) : status === 'failed' ? (
          <View style={styles.message}>
            <AppText variant="body">
              Couldn’t load the people, keywords and cameras in your library.
            </AppText>
            <Button label="Try again" size="touch" onPress={retry} />
          </View>
        ) : (
          <View style={styles.message}>
            <AppText variant="body" tone="secondary">
              Loading…
            </AppText>
          </View>
        )}
      </View>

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
        {hasActiveFilters(filters) ? (
          <Button
            label="Clear filters"
            variant="text"
            size="touch"
            onPress={() => onFiltersChange(clearFilters(filters))}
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
  body: {
    flex: 1,
    minHeight: 0,
  },
  bodyInset: {
    paddingTop: 9,
  },
  message: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 9,
    padding: 12,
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
