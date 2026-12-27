import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { PhotoFilters } from '../lib/types';
import { SPACING } from '../styles/styleConsts';
import { useTheme } from '../styles/useTheme';
import {
  formatApertureRange,
  formatCameraName,
  formatDay,
  formatDayRange,
  formatFocalLengthRange,
  formatIsoRange,
  formatMonth,
  formatPhotoCount,
} from '../utils/format';
import Collapsible from './Collapsible';
import { AppText, Button, Chip, type IconName } from './ui';

export interface ChipDescriptor {
  label: string;
  icon?: IconName;
  /** The filter change that removes just this constraint. */
  clear: Partial<PhotoFilters>;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function splitList(value: string | undefined): string[] {
  return value ? value.split(',').filter(Boolean) : [];
}

function removeFromList(
  current: string | undefined,
  value: string,
): string | undefined {
  return (
    splitList(current)
      .filter((v) => v !== value)
      .join(',') || undefined
  );
}

function shortenFolder(folder: string): string {
  const parts = folder.split('/').filter(Boolean);
  if (parts.length <= 2) return parts.join('/');
  return `.../${parts.slice(-2).join('/')}`;
}

/**
 * Flattens the filter object into one removable chip per active constraint.
 * Labels say what the value is ("Pictured: beach", "Dec 2026"), since a
 * chip is read out of context.
 */
export function describeFilters(filters: PhotoFilters): ChipDescriptor[] {
  const chips: ChipDescriptor[] = [];

  /** One chip per entry of a comma-separated filter. */
  const each = (
    key: 'camera' | 'lens' | 'people' | 'dogs' | 'keyword',
    describe: (value: string) => { label: string; icon?: IconName },
  ) => {
    for (const value of splitList(filters[key])) {
      chips.push({
        ...describe(value),
        clear: { [key]: removeFromList(filters[key], value) },
      });
    }
  };

  if (filters.search) {
    chips.push({
      label: filters.search,
      icon: 'search',
      clear: { search: undefined },
    });
  }
  if (filters.filename) {
    chips.push({
      label: `File: ${filters.filename}`,
      icon: 'insert-drive-file',
      clear: { filename: undefined },
    });
  }
  if (filters.contentSearch) {
    chips.push({
      label: `Pictured: ${filters.contentSearch}`,
      icon: 'auto-awesome',
      clear: { contentSearch: undefined },
    });
  }
  each('people', (label) => ({ label, icon: 'person' }));
  each('dogs', (label) => ({ label, icon: 'pets' }));
  each('keyword', (label) => ({ label, icon: 'label' }));
  if (filters.folder) {
    chips.push({
      label: shortenFolder(filters.folder),
      icon: 'folder',
      clear: { folder: undefined },
    });
  }
  if (filters.startDate || filters.endDate) {
    chips.push({
      label: formatDayRange(filters.startDate, filters.endDate),
      icon: 'event',
      clear: { startDate: undefined, endDate: undefined },
    });
  }
  for (const value of splitList(filters.selectedMonths)) {
    chips.push({
      label: formatMonth(value),
      icon: 'event',
      clear: { selectedMonths: removeFromList(filters.selectedMonths, value) },
    });
  }
  for (const value of splitList(filters.selectedDates)) {
    chips.push({
      label: formatDay(value),
      icon: 'event',
      clear: { selectedDates: removeFromList(filters.selectedDates, value) },
    });
  }
  if (filters.mediaType) {
    chips.push({
      label: filters.mediaType === 'video' ? 'Videos' : 'Photos',
      icon: filters.mediaType === 'video' ? 'videocam' : 'photo',
      clear: { mediaType: undefined },
    });
  }
  for (const value of splitList(filters.orientation)) {
    chips.push({
      label: capitalize(value),
      clear: { orientation: removeFromList(filters.orientation, value) },
    });
  }
  for (const value of splitList(filters.aspectRatio)) {
    chips.push({
      label: `Ratio ${value}`,
      clear: { aspectRatio: removeFromList(filters.aspectRatio, value) },
    });
  }
  each('camera', (value) => ({
    label: formatCameraName(value),
    icon: 'camera-alt',
  }));
  each('lens', (label) => ({ label, icon: 'camera' }));
  const iso = formatIsoRange(filters.minIso, filters.maxIso);
  if (iso) {
    chips.push({ label: iso, clear: { minIso: undefined, maxIso: undefined } });
  }
  const aperture = formatApertureRange(
    filters.minAperture,
    filters.maxAperture,
  );
  if (aperture) {
    chips.push({
      label: aperture,
      clear: { minAperture: undefined, maxAperture: undefined },
    });
  }
  const focalLength = formatFocalLengthRange(
    filters.minFocalLength,
    filters.maxFocalLength,
  );
  if (focalLength) {
    chips.push({
      label: focalLength,
      clear: { minFocalLength: undefined, maxFocalLength: undefined },
    });
  }

  return chips;
}

interface ActiveFilterChipsProps {
  chips: ChipDescriptor[];
  /** Number of photos matching the current filters; null until first known. */
  total: number | null;
  /** Phones show nothing here; see the bottom bar. */
  isMobile: boolean;
  onRemove: (chip: ChipDescriptor) => void;
  onClearAll: () => void;
}

/**
 * The strip above the grid on wide screens: how many photos match, one
 * removable chip per active filter, and Clear all. It only appears while
 * filters are on. Phones don't have it: the bottom bar's Search button shows
 * the search term and its Filters button a count.
 */
export default function ActiveFilterChips({
  chips,
  total,
  isMobile,
  onRemove,
  onClearAll,
}: ActiveFilterChipsProps) {
  const theme = useTheme();
  const { colors } = theme;
  const countLabel = total === null ? '' : formatPhotoCount(total);
  const hasChips = chips.length > 0;

  // Keep the last non-empty set so the desktop strip has content to show
  // while its collapse animation runs after the final filter is cleared.
  // Render-phase state adjustment, keyed by content so it settles in one pass.
  const chipsKey = chips.map((c) => c.label).join('|');
  const [lastChips, setLastChips] = useState({ key: chipsKey, chips });
  if (hasChips && lastChips.key !== chipsKey) {
    setLastChips({ key: chipsKey, chips });
  }

  const surface = {
    backgroundColor: colors.surface,
    borderBottomWidth: theme.hairline,
    borderBottomColor: colors.divider,
  };

  // Phones have no strip: the bar's Search and Filters buttons show what's on.
  if (isMobile) return null;

  const shownChips = hasChips ? chips : lastChips.chips;
  return (
    <Collapsible expanded={hasChips} duration={theme.motion.base}>
      <View style={[styles.desktopBar, surface]}>
        <AppText variant="label" weight="medium" tabular>
          {countLabel}
        </AppText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.count}
          contentContainerStyle={styles.desktopChips}
        >
          {shownChips.map((chip, index) => (
            <Chip
              key={`${chip.label}-${index}`}
              label={chip.label}
              icon={chip.icon}
              onRemove={() => onRemove(chip)}
            />
          ))}
        </ScrollView>
        <Button
          label="Clear all"
          variant="text"
          size="compact"
          onPress={onClearAll}
        />
      </View>
    </Collapsible>
  );
}

const styles = StyleSheet.create({
  count: {
    flex: 1,
    minWidth: 0,
  },
  desktopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.SMALL,
    paddingHorizontal: SPACING.SMALL,
    paddingVertical: SPACING.TINY,
  },
  desktopChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.TINY,
  },
});
