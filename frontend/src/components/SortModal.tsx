import { MaterialIcons } from '@expo/vector-icons';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { SORT_OPTIONS } from '../lib/filters';
import {
  getAutoColumnCount,
  MAX_COLUMNS,
  MIN_COLUMNS,
  setColumnCount,
  useSetting,
} from '../lib/settings';
import type { PhotoFilters } from '../lib/types';
import { FONT_SIZES, SPACING } from '../styles/styleConsts';
import { useTheme } from '../styles/useTheme';
import { AppText, Button, IconButton, Row } from './ui';

interface SortModalProps {
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  onChange: (changed: Partial<PhotoFilters>) => void;
}

export default function SortModal({
  sortBy,
  sortOrder,
  onChange,
}: SortModalProps) {
  const theme = useTheme();
  const palette = theme.colors;

  return (
    <>
      <Text style={[styles.eyebrow, { color: palette.textSecondary }]}>
        SORT BY
      </Text>
      <View style={styles.section}>
        {SORT_OPTIONS.map((option) => {
          const selected = sortBy === option.value;
          return (
            <Row
              key={option.value}
              label={option.label}
              selected={selected}
              trailing={
                selected ? (
                  <MaterialIcons
                    name="check"
                    size={16}
                    color={palette.primary}
                  />
                ) : null
              }
              onPress={() => onChange({ sortBy: option.value })}
              style={ROW_PADDING}
            />
          );
        })}
      </View>

      <View style={[styles.footer, { borderTopColor: palette.divider }]}>
        <Text style={[styles.eyebrow, { color: palette.textSecondary }]}>
          DIRECTION
        </Text>
        <View style={styles.directionRow}>
          <DirectionButton
          label="Descending"
          icon="arrow-downward"
          active={sortOrder === 'desc'}
          onPress={() => onChange({ sortOrder: 'desc' })}
          theme={theme}
        />
        <DirectionButton
            label="Ascending"
            icon="arrow-upward"
            active={sortOrder === 'asc'}
            onPress={() => onChange({ sortOrder: 'asc' })}
            theme={theme}
          />
        </View>
      </View>

      <View style={[styles.footer, { borderTopColor: palette.divider }]}>
        <Text style={[styles.eyebrow, { color: palette.textSecondary }]}>
          COLUMNS
        </Text>
        <ColumnControl />
      </View>
    </>
  );
}

/** How many photos across. Phones pinch the grid instead. */
function ColumnControl() {
  const { width } = useWindowDimensions();
  const chosen = useSetting((s) => s.columnCount);
  const columns = chosen ?? getAutoColumnCount(width);
  return (
    <View style={styles.columnRow}>
      <IconButton
        icon="remove"
        label="Fewer columns"
        onPress={() => setColumnCount(columns - 1)}
        disabled={columns <= MIN_COLUMNS}
      />
      <AppText>{columns}</AppText>
      <IconButton
        icon="add"
        label="More columns"
        onPress={() => setColumnCount(columns + 1)}
        disabled={columns >= MAX_COLUMNS}
      />
      {chosen !== null ? (
        <Button
          label="Auto"
          variant="text"
          onPress={() => setColumnCount(null)}
        />
      ) : null}
    </View>
  );
}

function DirectionButton({
  label,
  icon,
  active,
  onPress,
  theme,
}: {
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  active: boolean;
  onPress: () => void;
  theme: ReturnType<typeof useTheme>;
}) {
  const palette = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.directionButton,
        {
          borderRadius: theme.radius.control,
          backgroundColor: active ? palette.primary : palette.surfaceElevated,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <MaterialIcons
        name={icon}
        size={14}
        color={active ? palette.primaryContrast : palette.textPrimary}
      />
      <Text
        style={[
          styles.directionLabel,
          {
            color: active ? palette.primaryContrast : palette.textPrimary,
            fontWeight: active ? '600' : 'normal',
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// Lines the rows up with the headings, less the row's own 3px edge. A plain
// object, because on web the row's own padding beats a StyleSheet one.
const ROW_PADDING = {
  paddingLeft: SPACING.MEDIUM - 3,
  paddingRight: SPACING.MEDIUM,
};

const styles = StyleSheet.create({
  eyebrow: {
    fontSize: FONT_SIZES.TINY,
    fontWeight: '600',
    letterSpacing: 0.5,
    paddingHorizontal: SPACING.MEDIUM,
    paddingTop: SPACING.SMALL,
  },
  section: {
    paddingVertical: SPACING.TINY,
    paddingBottom: SPACING.SMALL,
  },
  footer: {
    borderTopWidth: 1,
    paddingBottom: SPACING.MEDIUM,
  },
  directionRow: {
    flexDirection: 'row',
    gap: SPACING.SMALL,
    paddingHorizontal: SPACING.MEDIUM,
    paddingTop: SPACING.SMALL,
  },
  columnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.SMALL,
    paddingHorizontal: SPACING.MEDIUM,
    paddingTop: SPACING.SMALL,
  },
  directionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.TINY,
    paddingVertical: SPACING.SMALL,
  },
  directionLabel: {
    fontSize: FONT_SIZES.SMALL,
  },
});
