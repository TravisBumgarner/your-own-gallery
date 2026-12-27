import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import {
  type ListFilterKey,
  listValues,
  toggleFilterValue,
} from '../../lib/filters';
import { formatCameraName } from '../../utils/format';
import { AppText, IconButton, Row } from '../ui';
import SheetTextField from './SheetTextField';
import { optionState, type SheetData } from './sheetData';

export type OptionListKind = 'people' | 'keyword' | 'camera' | 'lens';

const CONFIG: Record<
  OptionListKind,
  {
    filterKey: ListFilterKey;
    counts: 'people' | 'keywords' | 'cameras' | 'lenses';
    placeholder: string;
  }
> = {
  people: {
    filterKey: 'people',
    counts: 'people',
    placeholder: 'Find a person',
  },
  keyword: {
    filterKey: 'keyword',
    counts: 'keywords',
    placeholder: 'Find a keyword',
  },
  camera: {
    filterKey: 'camera',
    counts: 'cameras',
    placeholder: 'Find a camera',
  },
  lens: { filterKey: 'lens', counts: 'lenses', placeholder: 'Find a lens' },
};

interface Option {
  value: string;
  label: string;
  /** Photos in the whole library: sets the order, most first. */
  base: number;
}

const byBase = (a: Option, b: Option) =>
  b.base - a.base || a.label.localeCompare(b.label);

interface OptionListViewProps {
  data: SheetData;
  kind: OptionListKind;
  onBack: () => void;
}

/**
 * Every person, keyword, camera or lens as one searchable checklist, opened
 * from "All N ..." in the sheet. Ticking a row applies it straight away.
 */
export default function OptionListView({
  data,
  kind,
  onBack,
}: OptionListViewProps) {
  const { filters, counts, countsStale, catalog, apply } = data;
  const config = CONFIG[kind];
  const [text, setText] = useState('');

  const options = useMemo<Option[]>(() => {
    switch (kind) {
      case 'people':
        return catalog.people
          .map((p) => ({ value: p.label, label: p.label, base: p.count }))
          .sort(byBase);
      case 'keyword':
        return catalog.keywords
          .map((k) => ({
            value: k,
            label: k,
            base: catalog.keywordCounts[k] ?? 0,
          }))
          .sort(byBase);
      case 'camera':
        return catalog.cameras
          .map((c) => ({
            value: c,
            label: formatCameraName(c),
            base: catalog.cameraCounts[c] ?? 0,
          }))
          .sort(byBase);
      case 'lens':
        return catalog.lenses
          .map((l) => ({
            value: l,
            label: l,
            base: catalog.lensCounts[l] ?? 0,
          }))
          .sort(byBase);
    }
  }, [kind, catalog]);

  const needle = text.trim().toLowerCase();
  const shown = needle
    ? options.filter((o) => o.label.toLowerCase().includes(needle))
    : options;
  const selected = new Set(listValues(filters, config.filterKey));

  return (
    <>
      <View style={styles.header}>
        <IconButton
          icon="arrow-back"
          label="Back to all filters"
          onPress={onBack}
          size={36}
          iconSize={16}
        />
        <SheetTextField
          value={text}
          onChangeText={setText}
          placeholder={config.placeholder}
        />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(option) => option.value}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        style={styles.list}
        renderItem={({ item }) => {
          const isSelected = selected.has(item.value);
          const { count, disabled } = optionState(
            counts?.[config.counts],
            item.value,
            isSelected,
            countsStale,
          );
          return (
            <Row
              size="touchTall"
              icon={isSelected ? 'check-box' : 'check-box-outline-blank'}
              label={item.label}
              meta={count?.toLocaleString('en-US')}
              selected={isSelected}
              disabled={disabled}
              divider
              onPress={() =>
                apply(toggleFilterValue(filters, config.filterKey, item.value))
              }
            />
          );
        }}
        ListEmptyComponent={
          <AppText variant="body" style={styles.empty}>
            No matches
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
    paddingLeft: 3,
    paddingRight: 12,
    paddingBottom: 9,
  },
  list: {
    flex: 1,
  },
  empty: {
    paddingHorizontal: 12,
    paddingVertical: 18,
  },
});
