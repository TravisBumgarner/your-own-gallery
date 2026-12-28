import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  addFilterValue,
  type ListFilterKey,
  replaceFilters,
} from '../../lib/filters';
import {
  rankMatches,
  type SearchCandidate,
  type SearchKind,
} from '../../lib/search';
import { formatCameraName } from '../../utils/format';
import { AppText, type IconName, Row } from '../ui';
import SheetTextField from './SheetTextField';
import type { SheetData } from './sheetData';

/** How many name matches to list under the search row. */
const MAX_MATCHES = 12;

const KIND: Record<
  SearchKind,
  { filterKey: ListFilterKey; icon: IconName; what: string }
> = {
  person: { filterKey: 'people', icon: 'person', what: 'Person' },
  dog: { filterKey: 'dogs', icon: 'pets', what: 'Dog' },
  keyword: { filterKey: 'keyword', icon: 'label', what: 'Keyword' },
  camera: { filterKey: 'camera', icon: 'camera-alt', what: 'Camera' },
};

interface SearchViewProps {
  data: SheetData;
  /** Called after a search or match is chosen, to go back to the photos. */
  onDone?: () => void;
  /** Put the cursor in the box as soon as it appears. */
  autoFocus?: boolean;
}

/**
 * Search, for the phone's full-screen panel and the desktop sidebar: one text
 * box and one list. The first row searches photos for what was typed (by what
 * is pictured) and is what Enter does. Under it are the people, dogs, keywords
 * and cameras whose names match, and a last row to look in file names.
 */
export default function SearchView({
  data,
  onDone,
  autoFocus = true,
}: SearchViewProps) {
  const { filters, catalog, apply } = data;
  const [text, setText] = useState('');
  const typed = text.trim();

  const candidates = useMemo<SearchCandidate[]>(
    () => [
      ...catalog.people.map((p) => ({
        kind: 'person' as const,
        value: p.label,
        label: p.label,
        count: p.count,
      })),
      ...catalog.dogs.map((d) => ({
        kind: 'dog' as const,
        value: d.label,
        label: d.label,
        count: d.count,
      })),
      ...catalog.keywords.map((k) => ({
        kind: 'keyword' as const,
        value: k,
        label: k,
        count: catalog.keywordCounts[k] ?? 0,
      })),
      ...catalog.cameras.map((c) => ({
        kind: 'camera' as const,
        value: c,
        label: formatCameraName(c),
        count: catalog.cameraCounts[c] ?? 0,
      })),
    ],
    [catalog],
  );
  const matches = useMemo(
    () => rankMatches(typed, candidates).slice(0, MAX_MATCHES),
    [typed, candidates],
  );

  const searchPhotos = () => {
    if (!typed) return;
    apply(
      replaceFilters(filters, {
        contentSearch: typed,
        search: undefined,
        filename: undefined,
      }),
    );
    onDone?.();
  };

  return (
    <>
      <View style={styles.searchRow}>
        <SheetTextField
          value={text}
          onChangeText={setText}
          onSubmit={searchPhotos}
          placeholder="Search photos"
          searchIcon
          autoFocus={autoFocus}
        />
      </View>

      <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
        {typed ? (
          <>
            <Row
              size="touch"
              icon="search"
              label={`Search photos for “${typed}”`}
              highlighted
              divider
              onPress={searchPhotos}
            />
            {matches.map((match) => {
              const kind = KIND[match.kind];
              return (
                <Row
                  key={`${match.kind}:${match.value}`}
                  size="touch"
                  icon={kind.icon}
                  label={match.label}
                  match={[match.start, match.end]}
                  meta={kind.what}
                  divider
                  onPress={() => {
                    apply(addFilterValue(filters, kind.filterKey, match.value));
                    // The sidebar stays open, ready for another name.
                    setText('');
                    onDone?.();
                  }}
                />
              );
            })}
            <Row
              size="touch"
              icon="insert-drive-file"
              label={`File names containing “${typed}”`}
              divider
              onPress={() => {
                apply(
                  replaceFilters(filters, {
                    filename: typed,
                    contentSearch: undefined,
                    search: undefined,
                  }),
                );
                onDone?.();
              }}
            />
          </>
        ) : (
          <AppText variant="body" tone="secondary" style={styles.hint}>
            Type what’s in the photo, or a person, dog, place or camera.
          </AppText>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingBottom: 9,
  },
  body: {
    flex: 1,
  },
  hint: {
    paddingHorizontal: 12,
    paddingTop: 9,
  },
});
