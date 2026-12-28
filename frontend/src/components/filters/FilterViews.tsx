import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCatalogState } from '../../lib/catalog';
import type { FilterCounts, PhotoFilters } from '../../lib/types';
import { AppText, Button } from '../ui';
import DatesView from './DatesView';
import FiltersView, { type FilterRowKey } from './FiltersView';
import FoldersView from './FoldersView';
import OptionListView from './OptionListView';
import RangeValueView from './RangeValueView';
import SearchView from './SearchView';
import type { SheetData, SheetView } from './sheetData';

export interface FilterViewsProps {
  view: SheetView;
  onViewChange: (view: SheetView) => void;
  filters: PhotoFilters;
  onFiltersChange: SheetData['apply'];
  onFiltersUpdate: SheetData['update'];
  counts: FilterCounts | null;
  countsStale: boolean;
  /** Called after a search is chosen. */
  onSearchDone?: () => void;
  /** Put the cursor in the search box when it appears. */
  autoFocus?: boolean;
  /** Show only the filters the stats page has. */
  forStats?: boolean;
}

/**
 * Search, Filters (and the lists and calendar opened from it) and Folders,
 * swapped in place by `view`. The phone's FilterSheet and the desktop's
 * FilterSidebar are both frames around this.
 */
export default function FilterViews({
  view,
  onViewChange,
  filters,
  onFiltersChange,
  onFiltersUpdate,
  counts,
  countsStale,
  onSearchDone,
  autoFocus = true,
  forStats = false,
}: FilterViewsProps) {
  const { catalog, status, retry } = useCatalogState();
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

  // The top row starts open: it is the commonest way in.
  const [openRow, setOpenRow] = useState<FilterRowKey | null>(
    forStats ? 'date' : 'people',
  );
  const backToFind = () => onViewChange('find');

  return (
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
          <SearchView data={data} onDone={onSearchDone} autoFocus={autoFocus} />
        ) : view === 'find' ? (
          <FiltersView
            data={data}
            onOpenView={onViewChange}
            openRow={openRow}
            onOpenRowChange={setOpenRow}
            forStats={forStats}
          />
        ) : view === 'dates' ? (
          <DatesView data={data} onBack={backToFind} />
        ) : view === 'folders' ? (
          <FoldersView data={data} />
        ) : view === 'iso' || view === 'aperture' || view === 'focalLength' ? (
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
  );
}

const styles = StyleSheet.create({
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
});
