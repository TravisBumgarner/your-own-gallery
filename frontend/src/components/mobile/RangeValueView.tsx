import { useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { replaceFilters } from '../../lib/filters';
import {
  extendFrom,
  indexAtOrAbove,
  inRange,
  isExact,
  type PickedRange,
  tapValue,
} from '../../lib/rangePick';
import type { PhotoFilters } from '../../lib/types';
import { TOUCH } from '../../styles/styleConsts';
import { AppText, Button, IconButton, Row } from '../ui';
import SheetTextField from './SheetTextField';
import type { SheetData } from './sheetData';

export type RangeKind = 'iso' | 'aperture' | 'focalLength';

const CONFIG: Record<
  RangeKind,
  {
    title: string;
    /** As it reads mid-sentence: "Any ISO", "Any aperture". */
    noun: string;
    jump: string;
    minKey: keyof PhotoFilters;
    maxKey: keyof PhotoFilters;
    format: (value: number) => string;
    catalogKey: 'isoValues' | 'apertureValues' | 'focalLengthValues';
  }
> = {
  iso: {
    title: 'ISO',
    noun: 'ISO',
    jump: 'Jump to an ISO',
    minKey: 'minIso',
    maxKey: 'maxIso',
    format: (v) => `ISO ${v}`,
    catalogKey: 'isoValues',
  },
  aperture: {
    title: 'Aperture',
    noun: 'aperture',
    jump: 'Jump to an aperture',
    minKey: 'minAperture',
    maxKey: 'maxAperture',
    format: (v) => `f/${v}`,
    catalogKey: 'apertureValues',
  },
  focalLength: {
    title: 'Focal length',
    noun: 'focal length',
    jump: 'Jump to a focal length',
    minKey: 'minFocalLength',
    maxKey: 'maxFocalLength',
    format: (v) => `${v}mm`,
    catalogKey: 'focalLengthValues',
  },
};

interface RangeValueViewProps {
  data: SheetData;
  kind: RangeKind;
  onBack: () => void;
}

/**
 * Every ISO, aperture or focal length in the library, smallest first, with
 * how many photos each has. Tap one for exactly that value; tap a second for
 * the range between them. With one value picked, "and higher" / "and lower"
 * open that end. Typing a number jumps the list to it.
 */
export default function RangeValueView({
  data,
  kind,
  onBack,
}: RangeValueViewProps) {
  const { filters, counts, countsStale, catalog, apply } = data;
  const config = CONFIG[kind];
  const listRef = useRef<FlatList<number>>(null);
  const [jumpText, setJumpText] = useState('');
  // The value just tapped, which a second tap stretches into a range.
  const [pending, setPending] = useState<number | null>(null);

  const range: PickedRange = {
    min: filters[config.minKey] as number | undefined,
    max: filters[config.maxKey] as number | undefined,
  };
  const hasRange = range.min !== undefined || range.max !== undefined;

  // The list is the whole library's values, so it doesn't reshuffle as other
  // filters change; the counts beside them do follow the other filters.
  const values = useMemo(
    () => [...catalog[config.catalogKey]].sort((a, b) => a - b),
    [catalog, config.catalogKey],
  );
  const valueCounts = counts?.[kind];

  const set = (next: PickedRange, nextPending: number | null) => {
    setPending(nextPending);
    apply(
      replaceFilters(filters, {
        [config.minKey]: next.min,
        [config.maxKey]: next.max,
      }),
    );
  };

  const jump = (text: string) => {
    setJumpText(text);
    const typed = Number(text);
    if (!text.trim() || !Number.isFinite(typed) || values.length === 0) return;
    listRef.current?.scrollToIndex({
      index: indexAtOrAbove(values, typed),
      animated: false,
      viewPosition: 0,
    });
  };

  const exact = isExact(range) ? (range.min as number) : null;
  const summary =
    pending !== null
      ? `${config.format(pending)} to…`
      : exact !== null
        ? config.format(exact)
        : range.min !== undefined && range.max !== undefined
          ? `${config.format(range.min)} – ${config.format(range.max)}`
          : range.min !== undefined
            ? `${config.format(range.min)} and higher`
            : range.max !== undefined
              ? `${config.format(range.max)} and lower`
              : `Any ${config.noun}`;

  return (
    <>
      <View style={styles.header}>
        <IconButton
          icon="arrow-back"
          label="Back to all filters"
          onPress={onBack}
          size={36}
        />
        <AppText variant="title" numberOfLines={1} style={styles.title}>
          {summary}
        </AppText>
        {hasRange ? (
          <Button
            label="Any"
            variant="text"
            size="touch"
            onPress={() => set({}, null)}
          />
        ) : null}
      </View>

      <View style={styles.tools}>
        <SheetTextField
          value={jumpText}
          onChangeText={jump}
          placeholder={config.jump}
          numeric
        />
        {exact !== null ? (
          <>
            <Button
              label="And lower"
              variant="outline"
              size="touch"
              onPress={() => {
                const next = extendFrom(exact, 'lower');
                set(next.range, next.pending);
              }}
              style={styles.extend}
            />
            <Button
              label="And higher"
              variant="outline"
              size="touch"
              onPress={() => {
                const next = extendFrom(exact, 'higher');
                set(next.range, next.pending);
              }}
              style={styles.extend}
            />
          </>
        ) : null}
      </View>

      <FlatList
        ref={listRef}
        data={values}
        keyExtractor={(value) => String(value)}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={16}
        getItemLayout={(_, index) => ({
          length: TOUCH.ROW,
          offset: TOUCH.ROW * index,
          index,
        })}
        style={styles.list}
        renderItem={({ item }) => {
          const selected = inRange(range, item);
          const count = valueCounts
            ? (valueCounts[String(item)] ?? 0)
            : undefined;
          return (
            <Row
              size="touch"
              icon={selected ? 'check-box' : 'check-box-outline-blank'}
              label={config.format(item)}
              meta={count?.toLocaleString('en-US')}
              selected={selected}
              disabled={!countsStale && count === 0 && !selected}
              divider
              onPress={() => {
                const next = tapValue({ range, pending }, item);
                set(next.range, next.pending);
              }}
            />
          );
        }}
        ListEmptyComponent={
          <AppText variant="body" style={styles.empty}>
            No photos record this.
          </AppText>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 36,
    paddingHorizontal: 3,
    paddingBottom: 6,
  },
  title: {
    flex: 1,
    minWidth: 0,
  },
  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingBottom: 9,
  },
  extend: {
    paddingHorizontal: 9,
  },
  list: {
    flex: 1,
  },
  empty: {
    paddingHorizontal: 12,
    paddingVertical: 18,
  },
});
