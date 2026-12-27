import { MaterialIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import type { PhotoFilters } from '../../lib/types';
import { useTheme } from '../../styles/useTheme';
import { Button, Row } from '../ui';

const FIELDS = [
  { value: 'dateCaptured', label: 'Date taken' },
  { value: 'createdAt', label: 'Date added' },
  { value: 'filename', label: 'File name' },
  { value: 'iso', label: 'ISO' },
  { value: 'aperture', label: 'Aperture' },
  { value: 'camera', label: 'Camera' },
];

const isDateField = (sortBy: string) =>
  sortBy === 'dateCaptured' || sortBy === 'createdAt';

/** The sort button's text: the direction for dates, otherwise the field. */
export function sortButtonLabel(
  sortBy: string,
  sortOrder: 'asc' | 'desc',
): string {
  if (sortBy === 'dateCaptured')
    return sortOrder === 'asc' ? 'Oldest' : 'Newest';
  return FIELDS.find((f) => f.value === sortBy)?.label ?? 'Sort';
}

interface SortMenuProps {
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  onChange: (changes: Partial<PhotoFilters>) => void;
  onClose: () => void;
  /** Distance from the bottom of the screen: just above the bar. */
  bottom: number;
}

/**
 * The small sort menu that rises from the bar's Sort button on phones. One tap
 * picks a field or a direction and closes it; tapping outside closes it too.
 */
export default function SortMenu({
  sortBy,
  sortOrder,
  onChange,
  onClose,
  bottom,
}: SortMenuProps) {
  const theme = useTheme();
  const { colors } = theme;
  const dates = isDateField(sortBy);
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
      <View style={[styles.menu, theme.surfaces.popover, { bottom }]}>
        {FIELDS.map((field) => {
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
      </View>
    </>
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
    right: 6,
    width: 186,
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
  direction: {
    height: 33,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
});
