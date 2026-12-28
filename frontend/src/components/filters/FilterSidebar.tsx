import { useState } from 'react';

import { useFilterCounts } from '../../lib/counts';
import FilterViews, { type FilterViewsProps } from './FilterViews';
import type { SheetView } from './sheetData';

interface FilterSidebarProps
  extends Pick<
    FilterViewsProps,
    'filters' | 'onFiltersChange' | 'onFiltersUpdate' | 'forStats'
  > {
  /** The screen it opens on. */
  start: 'search' | 'find' | 'folders';
  /** Whether the sidebar is open; it stays mounted while closed. */
  open: boolean;
}

/** The filter screens inside the desktop's sliding sidebar. */
export default function FilterSidebar(props: FilterSidebarProps) {
  const { start, open } = props;
  // Start afresh on each opening, but not on closing, where the content is
  // still sliding out of view.
  const [seen, setSeen] = useState({ open, openings: 0 });
  if (seen.open !== open) {
    setSeen({ open, openings: seen.openings + (open ? 1 : 0) });
  }
  return <Content key={`${start}:${seen.openings}`} {...props} />;
}

function Content({ start, open, ...rest }: FilterSidebarProps) {
  const [view, setView] = useState<SheetView>(start);
  const { counts, stale } = useFilterCounts(rest.filters, open);
  return (
    <FilterViews
      {...rest}
      view={view}
      onViewChange={setView}
      counts={counts}
      countsStale={stale}
      autoFocus={open}
    />
  );
}
