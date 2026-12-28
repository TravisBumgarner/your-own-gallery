import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import type { StatsFilters, StatsResponse } from 'shared/types';

import { describeFilters } from '../components/ActiveFilterChips';
import { BOTTOM_BAR_CLEARANCE } from '../components/BottomBar';
import FilterSidebar from '../components/filters/FilterSidebar';
import type { SheetView } from '../components/filters/sheetData';
import FilterSheet from '../components/mobile/FilterSheet';
import SlidePanel, { MOBILE_BREAKPOINT } from '../components/SlidePanel';
import StatsCharts from '../components/StatsCharts';
import { AppText, Button, Chip } from '../components/ui';
import { useAuth } from '../lib/auth';
import {
  type BottomBarItem,
  useSetBottomBarItems,
  useSetBottomBarOptions,
} from '../lib/bottomBar';
import {
  getFilters,
  setFilters as setGalleryFilters,
} from '../lib/filterStore';
import { fetchStats } from '../lib/stats';
import { type Mark, narrowFilters } from '../lib/statsMarks';
import type { PhotoFilters } from '../lib/types';
import { useEscape } from '../lib/useEscape';
import { useMountTransition } from '../lib/useMountTransition';
import { SPACING } from '../styles/styleConsts';
import { useTheme } from '../styles/useTheme';

/** Past this the charts only get stretched. */
const MAX_CONTENT_WIDTH = 1200;

// Kept while the app is open, so coming back from the gallery returns to the
// same charts.
let lastFilters: StatsFilters = {};

export default function StatsScreen() {
  const theme = useTheme();
  const palette = theme.colors;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isAuthenticated } = useAuth();

  const isMobile = useWindowDimensions().width < MOBILE_BREAKPOINT;
  const [filtersOpen, setFiltersOpen] = useState(false);
  // As in the gallery, switching layout closes the open panel.
  const [wasMobile, setWasMobile] = useState(isMobile);
  if (wasMobile !== isMobile) {
    setWasMobile(isMobile);
    setFiltersOpen(false);
  }
  useEscape(filtersOpen, () => setFiltersOpen(false));
  // Which screen of the phone's filter panel is showing.
  const [sheetView, setSheetView] = useState<SheetView>('find');
  const sheetOpen = isMobile && filtersOpen;
  const sheet = useMountTransition(
    sheetOpen,
    theme.motion.base,
    theme.motion.fast,
  );
  const [filters, setFilters] = useState<StatsFilters>(lastFilters);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    lastFilters = filters;
  }, [filters]);

  const filtersKey = useMemo(() => JSON.stringify(filters), [filters]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: filtersKey stands for filters; attempt reruns it
  useEffect(() => {
    if (!isAuthenticated) return;
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    fetchStats(filters, ac.signal)
      .then((data) => {
        setStats(data);
      })
      .catch((e) => {
        if ((e as Error)?.name === 'AbortError') return;
        setError(e instanceof Error ? e.message : 'Failed to load stats');
      })
      .finally(() => {
        // A newer request has taken over; it is still loading.
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [isAuthenticated, filtersKey, attempt]);

  const handleChange = useCallback((changed: Partial<StatsFilters>) => {
    setFilters((prev) => ({ ...prev, ...changed }));
  }, []);

  // The filter panel works on the gallery's filters, which also hold a sort.
  const replaceFromPanel = useCallback(
    ({ sortBy, sortOrder, ...next }: PhotoFilters) => setFilters(next),
    [],
  );

  const chips = describeFilters(filters);

  const markActions = useMemo(
    () => ({
      onFilter: (mark: Mark) =>
        setFilters((prev) => narrowFilters(prev, mark.filter ?? {})),
      // The gallery shows exactly what was counted here, in its current sort.
      onView: (mark: Mark) => {
        const { sortBy, sortOrder } = getFilters();
        setGalleryFilters({
          ...narrowFilters(filters, mark.filter ?? {}),
          sortBy,
          sortOrder,
        });
        router.push('/');
      },
    }),
    [filters, router],
  );

  // Publish this screen's actions into the shared bottom bar (left-justified).
  const barItems = useMemo<BottomBarItem[]>(
    () => [
      {
        key: 'filters',
        icon: 'filter-list-alt',
        label: 'Filters',
        active: filtersOpen,
        onPress: () => {
          setSheetView('find');
          setFiltersOpen((open) => !open);
        },
      },
    ],
    [filtersOpen],
  );
  useSetBottomBarItems(barItems);
  // The phone panel covers the bar's spot, so the bar steps aside.
  useSetBottomBarOptions(useMemo(() => ({ hidden: sheetOpen }), [sheetOpen]));

  if (!isAuthenticated) return <Redirect href="/login" />;

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: palette.background }]}
    >
      <View style={styles.body}>
        <SlidePanel
          visible={filtersOpen && !isMobile}
          onClose={() => setFiltersOpen(false)}
          title="Filters"
        >
          <FilterSidebar
            start="find"
            forStats
            open={filtersOpen && !isMobile}
            filters={filters}
            onFiltersChange={replaceFromPanel}
          />
        </SlidePanel>

        <ScrollView
          style={styles.content}
          contentContainerStyle={[
            styles.scroll,
            {
              paddingBottom:
                BOTTOM_BAR_CLEARANCE + insets.bottom + SPACING.MEDIUM,
            },
          ]}
        >
          {chips.length > 0 ? (
            <View style={styles.chips}>
              {chips.map((chip) => (
                <Chip
                  key={`${chip.icon}-${chip.label}`}
                  label={chip.label}
                  icon={chip.icon}
                  size="touch"
                  onRemove={() =>
                    handleChange(chip.clear as Partial<StatsFilters>)
                  }
                />
              ))}
              <Button
                label="Clear all"
                variant="text"
                size="touch"
                onPress={() => setFilters({})}
              />
            </View>
          ) : null}

          {error ? (
            <View style={styles.message}>
              <AppText tone="error">Couldn’t load stats: {error}</AppText>
              <Button
                label="Try again"
                variant="outline"
                size="touch"
                onPress={() => setAttempt((n) => n + 1)}
              />
            </View>
          ) : !stats ? (
            <View style={styles.message}>
              <ActivityIndicator color={palette.primary} />
            </View>
          ) : stats.totalPhotos === 0 ? (
            <View style={styles.message}>
              <AppText tone="secondary">
                {chips.length > 0
                  ? 'No photos match these filters.'
                  : 'No photos yet.'}
              </AppText>
            </View>
          ) : (
            // The old charts stay up, dimmed, while new filters load.
            <View style={{ opacity: loading ? 0.5 : 1 }}>
              <StatsCharts stats={stats} actions={markActions} />
            </View>
          )}
        </ScrollView>
      </View>

      {isMobile && sheet.mounted ? (
        <FilterSheet
          forStats
          progress={sheet.progress}
          view={sheetView}
          onViewChange={setSheetView}
          onClose={() => setFiltersOpen(false)}
          onClear={() => setFilters({})}
          filters={filters}
          onFiltersChange={replaceFromPanel}
          fallbackTotal={stats?.totalPhotos ?? null}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1, flexDirection: 'row' },
  content: { flex: 1, minWidth: 0 },
  scroll: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    padding: SPACING.SMALL,
    gap: SPACING.SMALL,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  message: {
    alignItems: 'center',
    gap: SPACING.SMALL,
    paddingVertical: SPACING.LARGE,
  },
});
