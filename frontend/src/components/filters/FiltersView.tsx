import { MaterialIcons } from '@expo/vector-icons';
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import {
  type LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  ASPECT_RATIO_OPTIONS,
  ORIENTATION_OPTIONS,
  type Orientation,
} from 'shared/types';

import {
  type ListFilterKey,
  listValues,
  ORIENTATION_LABELS,
  replaceFilters,
  setDateRange,
  toggleFilterValue,
} from '../../lib/filters';
import { useTheme } from '../../styles/useTheme';
import { sumDayCounts, yearRange } from '../../utils/calendar';
import {
  formatApertureRange,
  formatCameraName,
  formatDayRange,
  formatFocalLengthRange,
  formatIsoRange,
} from '../../utils/format';
import Collapsible from '../Collapsible';
import { Button, Chip, type IconName, Row } from '../ui';
import { optionState, type SheetData, type SheetView } from './sheetData';

/** How many people and keywords show before "All N ...". */
const TOP_OPTIONS = 5;
/** How many recent years get their own Date chip. */
const RECENT_YEARS = 6;

export type FilterRowKey =
  | 'people'
  | 'dogs'
  | 'keyword'
  | 'date'
  | 'type'
  | 'shape'
  | 'settings';

interface FiltersViewProps {
  data: SheetData;
  onOpenView: (view: SheetView) => void;
  /**
   * Which row is open (one at a time). Held by the panel, so the row is
   * still open on coming back from a list or the calendar.
   */
  openRow: FilterRowKey | null;
  onOpenRowChange: (row: FilterRowKey | null) => void;
  /** Only the filters the stats page has: Date, Type, Camera and Lens. */
  forStats?: boolean;
}

/**
 * The Filters screen: People, Dogs, Keywords, Date, Type, Shape,
 * Camera, Lens and Camera settings as rows that open in place, each showing
 * its current choice. Text search is a separate screen (SearchView).
 */
export default function FiltersView({
  data,
  onOpenView,
  openRow,
  onOpenRowChange,
  forStats = false,
}: FiltersViewProps) {
  const { filters, counts, countsStale, catalog, apply } = data;
  const theme = useTheme();
  const { colors } = theme;

  // ── Chip sections ─────────────────────────────────────────────────────────

  const chipsFor = (
    filterKey: ListFilterKey,
    countsKey: 'people' | 'dogs' | 'keywords',
    values: string[],
  ) => {
    const selected = listValues(filters, filterKey);
    return values.map((value) => {
      const isSelected = selected.includes(value);
      const state = optionState(
        counts?.[countsKey],
        value,
        isSelected,
        countsStale,
      );
      return (
        <Chip
          key={value}
          size="touch"
          label={value}
          count={state.count}
          active={isSelected}
          disabled={state.disabled}
          onPress={() => apply(toggleFilterValue(filters, filterKey, value))}
        />
      );
    });
  };

  /** The most common options, plus any picked ones that aren't among them. */
  const topPlusPicked = (all: string[], filterKey: ListFilterKey) => {
    const top = all.slice(0, TOP_OPTIONS);
    const picked = listValues(filters, filterKey).filter(
      (value) => !top.includes(value),
    );
    return [...top, ...picked];
  };

  const peopleNames = useMemo(
    () => catalog.people.map((p) => p.label),
    [catalog],
  );
  const dogNames = useMemo(() => catalog.dogs.map((d) => d.label), [catalog]);
  const keywordNames = useMemo(
    () =>
      [...catalog.keywords].sort(
        (a, b) =>
          (catalog.keywordCounts[b] ?? 0) - (catalog.keywordCounts[a] ?? 0) ||
          a.localeCompare(b),
      ),
    [catalog],
  );

  const years = useMemo(
    () =>
      [...new Set(catalog.dates.map((day) => day.slice(0, 4)))]
        .sort((a, b) => b.localeCompare(a))
        .slice(0, RECENT_YEARS),
    [catalog],
  );
  const yearTotals = useMemo(
    () => (counts ? sumDayCounts(counts.days).years : undefined),
    [counts],
  );
  const dateSummary = formatDayRange(filters.startDate, filters.endDate);
  const hasDate = dateSummary !== '';
  const isYear = (year: string) => {
    const [first, last] = yearRange(Number(year));
    return filters.startDate === first && filters.endDate === last;
  };
  const dateIsAShownYear = years.some(isYear);

  // ── Row summaries ─────────────────────────────────────────────────────────

  const listSummary = (
    key: ListFilterKey,
    noun: string,
    format: (value: string) => string = (v) => v,
  ) => {
    const picked = listValues(filters, key);
    if (picked.length === 0) return 'Any';
    return picked.length === 1 ? format(picked[0]) : `${picked.length} ${noun}`;
  };

  const shape = filters.aspectRatio?.split(',')[0] ?? filters.orientation;
  const shapeSummary = shape
    ? (ORIENTATION_LABELS[shape as Orientation] ?? shape)
    : 'Any';

  const isoSummary = formatIsoRange(filters.minIso, filters.maxIso);
  const apertureSummary = formatApertureRange(
    filters.minAperture,
    filters.maxAperture,
  );
  const focalLengthSummary = formatFocalLengthRange(
    filters.minFocalLength,
    filters.maxFocalLength,
  );
  const settingsSummary =
    [isoSummary, apertureSummary, focalLengthSummary]
      .filter(Boolean)
      .join(', ') || 'Any';

  // Opening a row brings it fully into view. Its size, and its position if a
  // row above it closed, only settle a layout pass or two after the tap, so
  // the row is checked on each of its layouts for a moment after opening.
  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const viewportHeight = useRef(0);
  // Starts as the open row, so coming back to this screen scrolls to it.
  const revealing = useRef<FilterRowKey | null>(openRow);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The row grows over the length of its opening animation, laying out many
  // times; scroll once it has stopped changing, not on every step.
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (revealTimer.current) clearTimeout(revealTimer.current);
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );
  const toggleRow = (key: FilterRowKey) => {
    const opening = openRow !== key;
    onOpenRowChange(opening ? key : null);
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealing.current = opening ? key : null;
    revealTimer.current = setTimeout(() => {
      revealing.current = null;
    }, 700);
  };
  const revealRow = (key: FilterRowKey, event: LayoutChangeEvent) => {
    if (revealing.current !== key) return;
    const { y, height } = event.nativeEvent.layout;
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      const top = scrollY.current;
      const bottom = top + viewportHeight.current;
      // Already fully in view: leave the scroll position alone.
      if (y >= top && y + height <= bottom) return;
      // Show the whole row if it fits; otherwise put its header at the top.
      const target =
        y < top || height > viewportHeight.current
          ? y
          : y + height - viewportHeight.current;
      scrollRef.current?.scrollTo({ y: Math.max(0, target), animated: true });
    }, 60);
  };

  const moreRow = (
    key: FilterRowKey,
    title: string,
    summary: string,
    content: ReactNode,
  ) => {
    const isOpen = openRow === key;
    return (
      <View
        style={[styles.moreRow, { borderBottomColor: colors.divider }]}
        key={key}
        onLayout={(event) => revealRow(key, event)}
      >
        <Row
          size="touch"
          label={title}
          meta={summary}
          expanded={isOpen}
          trailing={<Chevron icon={isOpen ? 'expand-less' : 'expand-more'} />}
          onPress={() => toggleRow(key)}
          style={styles.moreRowHeader}
        />
        <Collapsible expanded={isOpen} duration={theme.motion.base}>
          <View style={styles.moreRowBody}>{content}</View>
        </Collapsible>
      </View>
    );
  };

  const linkRow = (title: string, summary: string, view: SheetView) => (
    <View
      style={[styles.moreRow, { borderBottomColor: colors.divider }]}
      key={view}
    >
      <Row
        size="touch"
        label={title}
        meta={summary}
        trailing={<Chevron icon="chevron-right" />}
        onPress={() => onOpenView(view)}
        style={styles.moreRowHeader}
      />
    </View>
  );

  return (
    <ScrollView
      ref={scrollRef}
      onScroll={(event) => {
        scrollY.current = event.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={32}
      onLayout={(event) => {
        viewportHeight.current = event.nativeEvent.layout.height;
      }}
      style={styles.body}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <View style={styles.rows}>
        {forStats
          ? null
          : moreRow(
              'people',
              'People',
              listSummary('people', 'people'),
              <View style={styles.stack}>
                <View style={styles.chips}>
                  {chipsFor(
                    'people',
                    'people',
                    topPlusPicked(peopleNames, 'people'),
                  )}
                </View>
                {peopleNames.length > TOP_OPTIONS ? (
                  <Button
                    label={`All ${peopleNames.length} people`}
                    variant="outline"
                    size="touch"
                    onPress={() => onOpenView('people')}
                  />
                ) : null}
              </View>,
            )}

        {dogNames.length > 0 && !forStats
          ? moreRow(
              'dogs',
              'Dogs',
              listSummary('dogs', 'dogs'),
              <View style={styles.chips}>
                {chipsFor('dogs', 'dogs', dogNames)}
              </View>,
            )
          : null}

        {forStats
          ? null
          : moreRow(
              'keyword',
              'Keywords',
              listSummary('keyword', 'keywords'),
              <View style={styles.stack}>
                <View style={styles.chips}>
                  {chipsFor(
                    'keyword',
                    'keywords',
                    topPlusPicked(keywordNames, 'keyword'),
                  )}
                </View>
                {keywordNames.length > TOP_OPTIONS ? (
                  <Button
                    label={`All ${keywordNames.length} keywords`}
                    variant="outline"
                    size="touch"
                    onPress={() => onOpenView('keyword')}
                  />
                ) : null}
              </View>,
            )}

        {moreRow(
          'date',
          'Date',
          dateSummary || 'Any',
          <View style={styles.stack}>
            <View style={styles.chips}>
              {hasDate && !dateIsAShownYear ? (
                <Chip
                  size="touch"
                  label={dateSummary}
                  count={counts?.total}
                  active
                  onPress={() =>
                    apply(setDateRange(filters, undefined, undefined))
                  }
                />
              ) : null}
              {years.map((year) => {
                const selected = isYear(year);
                const state = optionState(
                  yearTotals,
                  year,
                  selected,
                  countsStale,
                );
                return (
                  <Chip
                    key={year}
                    size="touch"
                    label={year}
                    count={state.count}
                    active={selected}
                    disabled={state.disabled}
                    onPress={() =>
                      apply(
                        selected
                          ? setDateRange(filters, undefined, undefined)
                          : setDateRange(filters, ...yearRange(Number(year))),
                      )
                    }
                  />
                );
              })}
            </View>
            <Button
              label="Exact dates"
              variant="outline"
              size="touch"
              onPress={() => onOpenView('dates')}
            />
          </View>,
        )}

        {moreRow(
          'type',
          'Type',
          filters.mediaType === 'video'
            ? 'Videos'
            : filters.mediaType === 'photo'
              ? 'Photos'
              : 'Any',
          <View style={styles.chips}>
            {(
              [
                ['photo', 'Photos'],
                ['video', 'Videos'],
              ] as const
            ).map(([value, label]) => {
              const selected = filters.mediaType === value;
              const state = optionState(
                counts?.mediaTypes,
                value,
                selected,
                countsStale,
              );
              return (
                <Chip
                  key={value}
                  size="touch"
                  label={label}
                  count={state.count}
                  active={selected}
                  disabled={state.disabled}
                  onPress={() =>
                    apply(
                      replaceFilters(filters, {
                        mediaType: selected ? undefined : value,
                      }),
                    )
                  }
                />
              );
            })}
          </View>,
        )}

        {forStats
          ? null
          : moreRow(
              'shape',
              'Shape',
              shapeSummary,
              <View style={styles.stack}>
                <View style={styles.chips}>
                  {ORIENTATION_OPTIONS.map((value) => {
                    const selected =
                      !filters.aspectRatio && filters.orientation === value;
                    const state = optionState(
                      counts?.orientations,
                      value,
                      selected,
                      countsStale,
                    );
                    return (
                      <Chip
                        key={value}
                        size="touch"
                        label={ORIENTATION_LABELS[value]}
                        count={state.count}
                        active={selected}
                        disabled={state.disabled}
                        onPress={() =>
                          apply(
                            replaceFilters(filters, {
                              orientation: selected ? undefined : value,
                              aspectRatio: undefined,
                            }),
                          )
                        }
                      />
                    );
                  })}
                </View>
                <View style={styles.chips}>
                  {ASPECT_RATIO_OPTIONS.map((ratio) => {
                    const selected = filters.aspectRatio === ratio;
                    const state = optionState(
                      counts?.aspectRatios,
                      ratio,
                      selected,
                      countsStale,
                    );
                    return (
                      <Chip
                        key={ratio}
                        size="touch"
                        label={ratio}
                        count={state.count}
                        active={selected}
                        disabled={state.disabled}
                        onPress={() =>
                          apply(
                            replaceFilters(filters, {
                              aspectRatio: selected ? undefined : ratio,
                              orientation: undefined,
                            }),
                          )
                        }
                      />
                    );
                  })}
                </View>
              </View>,
            )}

        {linkRow(
          'Camera',
          listSummary('camera', 'cameras', formatCameraName),
          'camera',
        )}
        {linkRow('Lens', listSummary('lens', 'lenses'), 'lens')}

        {forStats
          ? null
          : moreRow(
              'settings',
              'Camera settings',
              settingsSummary,
              <View>
                {(
                  [
                    ['iso', 'ISO', isoSummary],
                    ['aperture', 'Aperture', apertureSummary],
                    ['focalLength', 'Focal length', focalLengthSummary],
                  ] as const
                ).map(([view, title, summary]) => (
                  <Row
                    key={view}
                    size="touch"
                    label={title}
                    meta={summary || 'Any'}
                    trailing={<Chevron icon="chevron-right" />}
                    onPress={() => onOpenView(view)}
                  />
                ))}
              </View>,
            )}
      </View>
    </ScrollView>
  );
}

function Chevron({ icon }: { icon: IconName }) {
  const { colors } = useTheme();
  return <MaterialIcons name={icon} size={16} color={colors.textPrimary} />;
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  rows: {
    paddingBottom: 14,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  stack: {
    gap: 10,
  },
  moreRow: {
    borderBottomWidth: 1,
  },
  moreRowHeader: {
    paddingRight: 9,
  },
  moreRowBody: {
    paddingHorizontal: 12,
    paddingTop: 2,
    paddingBottom: 12,
  },
});
