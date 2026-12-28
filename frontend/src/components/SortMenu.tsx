import { MaterialIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SORT_OPTIONS } from '../lib/filters';
import {
  getAutoColumnCount,
  MAX_COLUMNS,
  MIN_COLUMNS,
  setColumnCount,
  useSetting,
} from '../lib/settings';
import type { PhotoFilters } from '../lib/types';
import { useTheme } from '../styles/useTheme';
import { BOTTOM_BAR_CLEARANCE, BOTTOM_BAR_MAX_WIDTH } from './BottomBar';
import { AppText, Button, IconButton, Row } from './ui';

const isDateField = (sortBy: string) =>
  sortBy === 'dateCaptured' || sortBy === 'createdAt';

/** The sort button's text: the direction for dates, otherwise the field. */
export function sortButtonLabel(
  sortBy: string,
  sortOrder: 'asc' | 'desc',
): string {
  if (sortBy === 'dateCaptured')
    return sortOrder === 'asc' ? 'Oldest' : 'Newest';
  return SORT_OPTIONS.find((f) => f.value === sortBy)?.label ?? 'Sort';
}

interface SortMenuProps {
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  onChange: (changes: Partial<PhotoFilters>) => void;
  onClose: () => void;
  /** Phones dock the bar and pinch the grid to change columns. */
  isMobile: boolean;
}

/**
 * The small sort menu that rises from the bar's Sort button. One tap picks a
 * field or a direction and closes it; tapping outside closes it too. Wider
 * screens also set the number of columns here.
 */
export default function SortMenu({
  sortBy,
  sortOrder,
  onChange,
  onClose,
  isMobile,
}: SortMenuProps) {
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dates = isDateField(sortBy);
  // Just above the bar, lined up with its right end.
  const place = isMobile
    ? {
        bottom: insets.bottom + BOTTOM_BAR_CLEARANCE - 6,
        right: 6,
        width: 186,
      }
    : {
        bottom: insets.bottom + BOTTOM_BAR_CLEARANCE + 6,
        right: (width - BOTTOM_BAR_MAX_WIDTH) / 2,
        width: 230,
      };
  const pick = (changes: Partial<PhotoFilters>) => {
    onChange(changes);
    onClose();
  };

  return (
    <>
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close sort menu"
        style={styles.backdrop}
      />
      <View style={[styles.menu, theme.surfaces.popover, place]}>
        {SORT_OPTIONS.map((field) => {
          const selected = field.value === sortBy;
          return (
            <Row
              key={field.value}
              size="touch"
              label={field.label}
              selected={selected}
              trailing={
                selected ? (
                  <MaterialIcons
                    name="check"
                    size={16}
                    color={colors.primary}
                  />
                ) : null
              }
              onPress={() => pick({ sortBy: field.value })}
            />
          );
        })}
        <View style={[styles.directions, { borderTopColor: colors.divider }]}>
          <Button
            label={dates ? 'Newest' : 'Descending'}
            variant="outline"
            selected={sortOrder === 'desc'}
            stretch
            onPress={() => pick({ sortOrder: 'desc' })}
            style={styles.direction}
          />
          <Button
            label={dates ? 'Oldest' : 'Ascending'}
            variant="outline"
            selected={sortOrder === 'asc'}
            stretch
            onPress={() => pick({ sortOrder: 'asc' })}
            style={styles.direction}
          />
        </View>
        {isMobile ? null : <ColumnControl />}
      </View>
    </>
  );
}

/** How many photos across. Phones pinch the grid instead. */
function ColumnControl() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const chosen = useSetting((s) => s.columnCount);
  const columns = chosen ?? getAutoColumnCount(width);
  return (
    <View style={[styles.columns, { borderTopColor: colors.divider }]}>
      <AppText style={styles.columnsLabel}>Columns</AppText>
      {chosen !== null ? (
        <Button
          label="Auto"
          variant="text"
          size="compact"
          onPress={() => setColumnCount(null)}
        />
      ) : null}
      <IconButton
        icon="remove"
        label="Fewer columns"
        onPress={() => setColumnCount(columns - 1)}
        disabled={columns <= MIN_COLUMNS}
      />
      <AppText tabular>{columns}</AppText>
      <IconButton
        icon="add"
        label="More columns"
        onPress={() => setColumnCount(columns + 1)}
        disabled={columns >= MAX_COLUMNS}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 60,
  },
  menu: {
    position: 'absolute',
    zIndex: 61,
    overflow: 'hidden',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.22)',
  },
  directions: {
    flexDirection: 'row',
    gap: 6,
    padding: 9,
    borderTopWidth: 1,
  },
  columns: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderTopWidth: 1,
  },
  columnsLabel: {
    flex: 1,
  },
  direction: {
    height: 33,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
});
