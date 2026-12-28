import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { replaceFilters } from '../../lib/filters';
import { useTheme } from '../../styles/useTheme';
import { compareFolderPaths } from '../../utils/folders';
import { IconButton, Row } from '../ui';
import { optionState, type SheetData } from './sheetData';

interface FolderNode {
  name: string;
  path: string;
  depth: number;
  hasChildren: boolean;
}

/** Folder paths ("Trips/Mexico") as a flat list in tree order, with depths. */
function buildNodes(paths: string[]): FolderNode[] {
  const sorted = [...paths].sort(compareFolderPaths);
  const parents = new Set<string>();
  for (const path of sorted) {
    const at = path.lastIndexOf('/');
    if (at !== -1) parents.add(path.slice(0, at));
  }
  return sorted.map((path) => {
    const segments = path.split('/');
    return {
      name: segments[segments.length - 1],
      path,
      depth: segments.length - 1,
      hasChildren: parents.has(path),
    };
  });
}

/** Every folder above a path: "A/B/C" -> ["A", "A/B"]. */
function ancestors(path: string): string[] {
  const segments = path.split('/');
  return segments
    .slice(0, -1)
    .map((_, i) => segments.slice(0, i + 1).join('/'));
}

/**
 * The folder tree, in the sheet. Tapping a folder's name filters to it and
 * leaves the sheet open; the separate arrow button opens or closes it.
 */
export default function FoldersView({ data }: { data: SheetData }) {
  const { filters, counts, countsStale, catalog, apply } = data;
  const { colors } = useTheme();
  const current = filters.folder ?? '';
  const nodes = useMemo(() => buildNodes(catalog.folders), [catalog.folders]);
  // Start with the chosen folder's parents open, so it is in view.
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(current ? ancestors(current) : []),
  );

  const toggle = (path: string) =>
    setOpen((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const visible = nodes.filter((node) =>
    ancestors(node.path).every((parent) => open.has(parent)),
  );

  return (
    <ScrollView style={styles.list}>
      <Row
        size="touchTall"
        icon="folder"
        label="All folders"
        meta={counts?.allFolders.toLocaleString('en-US')}
        selected={!current}
        divider
        onPress={() => apply(replaceFilters(filters, { folder: undefined }))}
      />
      {visible.map((node) => {
        const selected = current === node.path;
        const { count, disabled } = optionState(
          counts?.folders,
          node.path,
          selected,
          countsStale,
        );
        const isOpen = open.has(node.path);
        return (
          <View
            key={node.path}
            style={[styles.row, { borderBottomColor: colors.divider }]}
          >
            <Row
              size="touchTall"
              icon={selected ? 'folder-open' : 'folder'}
              label={node.name}
              meta={count?.toLocaleString('en-US')}
              selected={selected}
              disabled={disabled}
              indent={node.depth * 21}
              style={styles.rowMain}
              onPress={() =>
                apply(replaceFilters(filters, { folder: node.path }))
              }
            />
            {node.hasChildren ? (
              <IconButton
                icon={isOpen ? 'expand-less' : 'expand-more'}
                label={`${isOpen ? 'Collapse' : 'Expand'} ${node.name}`}
                expanded={isOpen}
                onPress={() => toggle(node.path)}
                size={42}
                iconSize={16}
                style={[styles.expand, { borderLeftColor: colors.divider }]}
              />
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
  },
  expand: {
    borderLeftWidth: 1,
  },
});
