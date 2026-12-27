import { MaterialIcons } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  type ListRenderItem,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewToken,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Photo } from '../lib/types';
import { SPACING, TOUCH } from '../styles/styleConsts';
import { useTheme } from '../styles/useTheme';
import { groupPhotosBySort } from '../utils/groupPhotos';
import { BOTTOM_BAR_CLEARANCE } from './BottomBar';
import PhotoCard from './PhotoCard';
import { Tooltip } from './Tooltip';
import { AppText } from './ui';

interface PhotoGridProps {
  photos: Photo[];
  loading: boolean;
  hasMore: boolean;
  columnCount: number;
  sortBy: string | undefined;
  collapsedSections: Set<string>;
  /**
   * Total photos in each section (not just the loaded ones), by section key.
   * Null when the outline isn't known; headers then show no count.
   */
  sectionCounts: Map<string, number> | null;
  onToggleSection: (key: string) => void;
  onLoadMore: () => void;
  onPhotoPress: (photo: Photo) => void;
  onColumnCountChange?: (count: number) => void;
  /**
   * Extra space to leave under the last row, on top of the bottom bar's,
   * e.g. the height of a sheet open over the grid.
   */
  bottomInset?: number;
  /**
   * Scroll so this section's header is at the top. Change `nonce` to scroll
   * again to the same section. Waits for the section to be loaded.
   */
  scrollTarget?: { key: string; nonce: number } | null;
  /** Called with the key of the section at the top of the view as it changes. */
  onTopSectionChange?: (sectionKey: string) => void;
}

const MIN_COLUMNS = 1;
const MAX_COLUMNS = 6;
const PINCH_STEP_OUT = 1.35; // pinch open >35% → fewer columns
const PINCH_STEP_IN = 0.74; // pinch close <26% → more columns

type Row =
  | {
      type: 'header';
      key: string;
      sectionKey: string;
      label: string;
      collapsed: boolean;
      count: number | undefined;
    }
  | { type: 'row'; key: string; sectionKey: string | null; photos: Photo[] };

function buildRows(
  photos: Photo[],
  sortBy: string | undefined,
  columns: number,
  collapsed: Set<string>,
  counts: Map<string, number> | null,
): Row[] {
  // No sort/grouping (e.g. AI content search results) → flat grid of chunks.
  if (!sortBy) {
    const rows: Row[] = [];
    for (let i = 0; i < photos.length; i += columns) {
      const chunk = photos.slice(i, i + columns);
      rows.push({
        type: 'row',
        key: `r-${chunk[0].id}`,
        sectionKey: null,
        photos: chunk,
      });
    }
    return rows;
  }

  const sections = groupPhotosBySort(photos, sortBy);
  const rows: Row[] = [];
  for (const section of sections) {
    const isCollapsed = collapsed.has(section.key);
    rows.push({
      type: 'header',
      key: `h-${section.key}`,
      sectionKey: section.key,
      label: section.label,
      collapsed: isCollapsed,
      count: counts?.get(section.key),
    });
    if (isCollapsed) continue;
    for (let i = 0; i < section.photos.length; i += columns) {
      const chunk = section.photos.slice(i, i + columns);
      rows.push({
        type: 'row',
        key: `r-${section.key}-${chunk[0].id}`,
        sectionKey: section.key,
        photos: chunk,
      });
    }
  }
  return rows;
}

/**
 * Memoized: the gallery screen re-renders on every viewer navigation
 * (selectedPhoto lives there), and re-rendering this virtualized list each
 * step is what made stepping through photos feel sluggish. Its props are all
 * stable while the viewer is open, so memo skips it entirely.
 */
export default memo(PhotoGrid);

function PhotoGrid({
  photos,
  loading,
  hasMore,
  columnCount,
  sortBy,
  collapsedSections,
  sectionCounts,
  onToggleSection,
  onLoadMore,
  onPhotoPress,
  onColumnCountChange,
  bottomInset = 0,
  scrollTarget = null,
  onTopSectionChange,
}: PhotoGridProps) {
  const theme = useTheme();
  const palette = theme.colors;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cellSize = Math.floor(width / columnCount);
  const isMobile = width < 600;

  const listRef = useRef<FlatList<Row>>(null);

  // First row currently in the viewport, tracked so collapsing knows whether
  // the user is scrolled inside the section being collapsed.
  const firstVisibleKeyRef = useRef<string | null>(null);
  const pendingScrollKeyRef = useRef<string | null>(null);
  // The viewability callback must keep one identity for the list's lifetime,
  // so it reaches the latest prop through a ref.
  const onTopSectionChangeRef = useRef(onTopSectionChange);
  onTopSectionChangeRef.current = onTopSectionChange;
  const topSectionRef = useRef<string | null>(null);
  const handleViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      firstVisibleKeyRef.current = viewableItems[0]?.key ?? null;
      const sectionKey = (viewableItems[0]?.item as Row | undefined)
        ?.sectionKey;
      if (sectionKey && sectionKey !== topSectionRef.current) {
        topSectionRef.current = sectionKey;
        onTopSectionChangeRef.current?.(sectionKey);
      }
    },
  ).current;
  const viewabilityConfig = useRef({
    viewAreaCoveragePercentThreshold: 0,
  }).current;

  const handleToggleSection = useCallback(
    (key: string, currentlyCollapsed: boolean) => {
      // Collapsing while scrolled inside the section would leave the viewport
      // on whatever content slides up into it — snap back to the section's
      // header instead, so repeated collapses don't strand the user mid-list.
      if (!currentlyCollapsed) {
        const first = firstVisibleKeyRef.current;
        if (first === `h-${key}` || first?.startsWith(`r-${key}-`)) {
          pendingScrollKeyRef.current = key;
        }
      }
      onToggleSection(key);
    },
    [onToggleSection],
  );

  // Discrete pinch-to-zoom: each gesture changes column count by at most one
  // step. Tracks whether the current gesture has already triggered a change
  // so a slow continuous pinch doesn't ratchet through every value.
  const columnCountRef = useRef(columnCount);
  columnCountRef.current = columnCount;
  const pinchAppliedRef = useRef(false);

  const applyPinchStep = useCallback(
    (direction: 'in' | 'out') => {
      if (!onColumnCountChange) return;
      if (pinchAppliedRef.current) return;
      const current = columnCountRef.current;
      const next =
        direction === 'out'
          ? Math.max(MIN_COLUMNS, current - 1)
          : Math.min(MAX_COLUMNS, current + 1);
      if (next === current) return;
      pinchAppliedRef.current = true;
      onColumnCountChange(next);
    },
    [onColumnCountChange],
  );

  const resetPinch = useCallback(() => {
    pinchAppliedRef.current = false;
  }, []);

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .onStart(() => {
          'worklet';
          runOnJS(resetPinch)();
        })
        .onUpdate((e) => {
          'worklet';
          if (e.scale >= PINCH_STEP_OUT) {
            runOnJS(applyPinchStep)('out');
          } else if (e.scale <= PINCH_STEP_IN) {
            runOnJS(applyPinchStep)('in');
          }
        })
        .onEnd(() => {
          'worklet';
          runOnJS(resetPinch)();
        }),
    [applyPinchStep, resetPinch],
  );

  const rows = useMemo(
    () =>
      buildRows(photos, sortBy, columnCount, collapsedSections, sectionCounts),
    [photos, sortBy, columnCount, collapsedSections, sectionCounts],
  );

  // After a collapse rebuilds the rows, land the viewport on the collapsed
  // section's header (queued by handleToggleSection above).
  useEffect(() => {
    const key = pendingScrollKeyRef.current;
    if (!key) return;
    pendingScrollKeyRef.current = null;
    const index = rows.findIndex(
      (r) => r.type === 'header' && r.sectionKey === key,
    );
    if (index >= 0) {
      listRef.current?.scrollToIndex({
        index,
        animated: false,
        viewPosition: 0,
      });
    }
  }, [rows]);

  // Jump requests (the date scrubber). The target may still be loading, so
  // the request waits here until its header shows up in the rows.
  const pendingJumpRef = useRef<string | null>(null);
  const jumpNonce = scrollTarget?.nonce;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new nonce is a new request, even for the same key
  useEffect(() => {
    pendingJumpRef.current = scrollTarget?.key ?? null;
  }, [jumpNonce]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-check when a request arrives as well as when rows change
  useEffect(() => {
    const key = pendingJumpRef.current;
    if (!key) return;
    const index = rows.findIndex(
      (r) => r.type === 'header' && r.sectionKey === key,
    );
    if (index < 0) return;
    pendingJumpRef.current = null;
    listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0 });
  }, [rows, jumpNonce]);

  const stickyIndices = useMemo(
    () =>
      rows.reduce<number[]>((acc, r, i) => {
        if (r.type === 'header') acc.push(i);
        return acc;
      }, []),
    [rows],
  );

  const renderItem: ListRenderItem<Row> = useCallback(
    ({ item }) => {
      if (item.type === 'header') {
        return (
          <Pressable
            onPress={() => handleToggleSection(item.sectionKey, item.collapsed)}
            accessibilityRole="button"
            accessibilityLabel={`${
              item.collapsed ? 'Expand' : 'Collapse'
            } ${item.label}`}
            style={({ pressed }) => [
              styles.sectionHeader,
              isMobile && styles.sectionHeaderTouch,
              {
                backgroundColor: palette.surface,
                borderBottomWidth: theme.hairline,
                borderBottomColor: palette.divider,
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Tooltip
              title={item.collapsed ? 'Expand section' : 'Collapse section'}
            >
              <View style={styles.sectionIconButton}>
                <MaterialIcons
                  name={item.collapsed ? 'chevron-right' : 'expand-more'}
                  size={20}
                  color={palette.textPrimary}
                />
              </View>
            </Tooltip>
            <AppText
              variant={isMobile ? 'body' : 'label'}
              weight={isMobile ? 'bold' : 'medium'}
              numberOfLines={1}
            >
              {item.label}
            </AppText>
            {item.count !== undefined ? (
              <AppText
                variant={isMobile ? 'control' : 'label'}
                tone="secondary"
                tabular
              >
                {item.count.toLocaleString('en-US')}
              </AppText>
            ) : null}
          </Pressable>
        );
      }
      return (
        <View style={styles.row}>
          {item.photos.map((p) => (
            <PhotoCard
              key={p.id}
              photo={p}
              size={cellSize}
              onPress={onPhotoPress}
            />
          ))}
        </View>
      );
    },
    [
      cellSize,
      onPhotoPress,
      palette,
      theme.hairline,
      handleToggleSection,
      isMobile,
    ],
  );

  const keyExtractor = useCallback((r: Row) => r.key, []);

  const list = (
    <FlatList
      ref={listRef}
      data={rows}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      stickyHeaderIndices={stickyIndices}
      onViewableItemsChanged={handleViewableItemsChanged}
      viewabilityConfig={viewabilityConfig}
      onEndReached={hasMore ? onLoadMore : undefined}
      onEndReachedThreshold={8}
      initialNumToRender={columnCount * 20}
      maxToRenderPerBatch={columnCount * 8}
      windowSize={21}
      onScrollToIndexFailed={(info) => {
        // FlatList hasn't measured the target yet — retry after a tick.
        setTimeout(() => {
          listRef.current?.scrollToIndex({
            index: info.index,
            animated: true,
          });
        }, 50);
      }}
      style={{ flex: 1, backgroundColor: palette.background }}
      // Room for the floating bar, so it never covers the last row.
      contentContainerStyle={{
        paddingBottom: insets.bottom + BOTTOM_BAR_CLEARANCE + bottomInset,
      }}
      ListFooterComponent={
        loading ? (
          <View style={styles.footer}>
            <ActivityIndicator color={palette.textPrimary} />
          </View>
        ) : null
      }
    />
  );

  if (!isMobile || !onColumnCountChange) return list;
  // touchAction is web-only and essential here: gesture-handler otherwise sets
  // `touch-action: none` on the wrapper, which tells mobile browsers to stop
  // handling pans — killing scroll for the whole grid. `pan-y` keeps vertical
  // scrolling native while pointer events still reach the pinch handler.
  return (
    <GestureDetector gesture={pinchGesture} touchAction="pan-y">
      {list}
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.SMALL,
    paddingVertical: SPACING.TINY,
    gap: SPACING.TINY,
  },
  sectionHeaderTouch: {
    height: TOUCH.TARGET,
    paddingVertical: 0,
  },
  sectionIconButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingVertical: SPACING.MEDIUM,
    alignItems: 'center',
  },
});
