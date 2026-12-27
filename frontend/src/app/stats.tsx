import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import type { StatsFilters, StatsResponse } from 'shared/types';

import { describeFilters } from '../components/ActiveFilterChips';
import { BOTTOM_BAR_CLEARANCE } from '../components/BottomBar';
import SlidePanel from '../components/SlidePanel';
import StatsCharts from '../components/StatsCharts';
import StatsFiltersBar from '../components/StatsFilters';
import StatsSettingsPanel from '../components/StatsSettingsPanel';
import { AppText, Button, Chip } from '../components/ui';
import { useAuth } from '../lib/auth';
import { type BottomBarItem, useSetBottomBarItems } from '../lib/bottomBar';
import { getFilters, setFilters as setGalleryFilters } from '../lib/filterStore';
import { fetchStats } from '../lib/stats';
import { type Mark, narrowFilters } from '../lib/statsMarks';
import { SPACING } from '../styles/styleConsts';
import { usePalette } from '../styles/usePalette';

/** Past this the charts only get stretched. */
const MAX_CONTENT_WIDTH = 1200;

// Kept while the app is open, so coming back from the gallery returns to the
// same charts.
let lastFilters: StatsFilters = {};

export default function StatsScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isAuthenticated } = useAuth();

  // `panel` keeps its last value while the sidebar animates closed, so the
  // exit doesn't flash the other panel's content; only `open` flips on close.
  const [panelState, setPanelState] = useState<{
    panel: 'filters' | 'settings';
    open: boolean;
  }>({ panel: 'filters', open: false });
  const activePanel = panelState.open ? panelState.panel : null;
  const [filters, setFilters] = useState<StatsFilters>(lastFilters);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    lastFilters = filters;
  }, [filters]);

  const filtersKey = useMemo(() => JSON.stringify(filters), [filters]);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, filtersKey, attempt]);

  const handleChange = useCallback((changed: Partial<StatsFilters>) => {
    setFilters((prev) => ({ ...prev, ...changed }));
  }, []);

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

  const togglePanel = useCallback(
    (next: 'filters' | 'settings') =>
      setPanelState((s) =>
        s.open && s.panel === next
          ? { ...s, open: false }
          : { panel: next, open: true },
      ),
    [],
  );

  // Publish this screen's actions into the shared bottom bar (left-justified).
  const barItems = useMemo<BottomBarItem[]>(
    () => [
      {
        key: 'filters',
        icon: 'filter-list-alt',
        label: 'Filters',
        active: activePanel === 'filters',
        onPress: () => togglePanel('filters'),
      },
      {
        key: 'settings',
        icon: 'settings',
        label: 'Settings',
        active: activePanel === 'settings',
        onPress: () => togglePanel('settings'),
      },
    ],
    [activePanel, togglePanel],
  );
  useSetBottomBarItems(barItems);

  if (!isAuthenticated) return <Redirect href="/login" />;

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: palette.background }]}
    >
      <View style={styles.body}>
        <SlidePanel
          visible={panelState.open}
          onClose={() => setPanelState((s) => ({ ...s, open: false }))}
          title={panelState.panel === 'settings' ? 'Stats settings' : 'Filters'}
        >
          {panelState.panel === 'settings' ? (
            <StatsSettingsPanel />
          ) : (
            <ScrollView style={{ flex: 1 }}>
              <StatsFiltersBar
                filters={filters}
                onChange={handleChange}
                palette={palette}
              />
            </ScrollView>
          )}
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
