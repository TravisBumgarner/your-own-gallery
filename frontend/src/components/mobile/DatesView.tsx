import { MaterialIcons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { setDateRange } from '../../lib/filters';
import { TOUCH } from '../../styles/styleConsts';
import { useTheme } from '../../styles/useTheme';
import {
  daysInMonth,
  firstWeekday,
  monthRange,
  orderDays,
  parseDay,
  shiftMonth,
  sumDayCounts,
  toDay,
} from '../../utils/calendar';
import {
  formatDay,
  formatDayRange,
  formatMonthLong,
  formatPhotoCount,
  MONTH_ABBREVIATIONS,
  MONTH_NAMES,
} from '../../utils/format';
import { AppText, Button, IconButton } from '../ui';
import type { SheetData } from './sheetData';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface DatesViewProps {
  data: SheetData;
  onBack: () => void;
}

/**
 * The one calendar. The first tap picks a day; a second tap, earlier or
 * later, turns it into a range. Tapping the month's name swaps the days for
 * a grid of the year's months. Each day and month shows how many photos it
 * holds under every filter except the date itself.
 */
export default function DatesView({ data, onBack }: DatesViewProps) {
  const { filters, counts, catalog, apply } = data;
  const { colors } = useTheme();
  const start = filters.startDate;
  const end = filters.endDate;
  const hasDate = !!start || !!end;

  // The month on show: the chosen range's end, else the newest photo's month.
  const [shown, setShown] = useState(() => {
    const today = new Date();
    const todayKey = toDay(
      today.getFullYear(),
      today.getMonth() + 1,
      today.getDate(),
    );
    // A photo with a wrong, far-future date shouldn't decide where we open.
    const newest = catalog.dates.find((day) => day <= todayKey);
    const anchor = parseDay(end ?? start ?? newest ?? '');
    return anchor
      ? { year: anchor.year, month: anchor.month }
      : { year: today.getFullYear(), month: today.getMonth() + 1 };
  });
  const [pickingMonth, setPickingMonth] = useState(false);
  // The first tap of a range, waiting for its second.
  const [pending, setPending] = useState<string | null>(null);

  const totals = useMemo(() => sumDayCounts(counts?.days ?? {}), [counts]);
  const { year, month } = shown;

  const pickDay = (day: string) => {
    if (pending) {
      const [first, last] = orderDays(pending, day);
      setPending(null);
      apply(setDateRange(filters, first, last));
    } else {
      setPending(day);
      apply(setDateRange(filters, day, day));
    }
  };

  const title = pending
    ? `${formatDay(pending)} to…`
    : hasDate
      ? formatDayRange(start, end)
      : 'Pick a start day';

  const move = (by: number) =>
    setShown(
      pickingMonth ? { year: year + by, month } : shiftMonth(year, month, by),
    );

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday(year, month) }, () => null),
    ...Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1),
  ];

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
        <AppText variant="title" numberOfLines={1} style={styles.title}>
          {title}
        </AppText>
        {hasDate ? (
          <Button
            label="Any date"
            variant="text"
            size="touch"
            onPress={() => {
              setPending(null);
              apply(setDateRange(filters, undefined, undefined));
            }}
          />
        ) : null}
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        <View style={styles.nav}>
          <IconButton
            icon="chevron-left"
            label={pickingMonth ? 'Previous year' : 'Previous month'}
            onPress={() => move(-1)}
            size={36}
            iconSize={18}
          />
          <Pressable
            onPress={() => setPickingMonth((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: pickingMonth }}
            accessibilityLabel={
              pickingMonth ? 'Back to days' : 'Choose a month'
            }
            style={({ pressed }) => [
              styles.navTitle,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <AppText variant="lead" weight="bold">
              {pickingMonth ? year : formatMonthLong(year, month)}
            </AppText>
            <MaterialIcons
              name={pickingMonth ? 'expand-less' : 'expand-more'}
              size={15}
              color={colors.textPrimary}
            />
          </Pressable>
          <IconButton
            icon="chevron-right"
            label={pickingMonth ? 'Next year' : 'Next month'}
            onPress={() => move(1)}
            size={36}
            iconSize={18}
          />
        </View>

        {pickingMonth ? (
          <View style={styles.months}>
            {MONTH_ABBREVIATIONS.map((name, index) => {
              const count =
                totals.months[toDay(year, index + 1, 1).slice(0, 7)] ?? 0;
              return (
                <Pressable
                  key={name}
                  onPress={() => {
                    setShown({ year, month: index + 1 });
                    setPickingMonth(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${MONTH_NAMES[index]} ${year}, ${formatPhotoCount(count)}`}
                  style={({ pressed }) => [
                    styles.month,
                    {
                      backgroundColor: colors.background,
                      borderColor:
                        index + 1 === month
                          ? colors.textPrimary
                          : colors.divider,
                      opacity: pressed ? 0.6 : 1,
                    },
                  ]}
                >
                  <AppText
                    variant="body"
                    tone={count ? 'primary' : 'secondary'}
                  >
                    {name}
                  </AppText>
                  {count ? (
                    <AppText variant="meta" tone="secondary" tabular>
                      {count.toLocaleString('en-US')}
                    </AppText>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : (
          <>
            <View style={styles.week}>
              {WEEKDAYS.map((name) => (
                <AppText
                  key={name}
                  variant="meta"
                  tone="secondary"
                  style={styles.weekday}
                >
                  {name}
                </AppText>
              ))}
            </View>
            <View style={styles.days}>
              {cells.map((dayNumber, index) => {
                if (dayNumber === null) {
                  // biome-ignore lint/suspicious/noArrayIndexKey: leading blanks have no identity
                  return <View key={`blank-${index}`} style={styles.day} />;
                }
                const day = toDay(year, month, dayNumber);
                const count = counts?.days[day] ?? 0;
                const inRange = !!start && !!end && day >= start && day <= end;
                const isEdge = inRange && (day === start || day === end);
                return (
                  <Pressable
                    key={day}
                    onPress={() => pickDay(day)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: inRange }}
                    accessibilityLabel={`${MONTH_NAMES[month - 1]} ${dayNumber}, ${formatPhotoCount(count)}`}
                    style={({ pressed }) => [
                      styles.day,
                      {
                        backgroundColor: isEdge
                          ? colors.primary
                          : inRange
                            ? colors.surfaceElevated
                            : 'transparent',
                        opacity: pressed ? 0.6 : 1,
                      },
                    ]}
                  >
                    <AppText
                      variant="lead"
                      weight={isEdge ? 'bold' : 'regular'}
                      tone={isEdge ? 'contrast' : 'primary'}
                    >
                      {dayNumber}
                    </AppText>
                    <AppText
                      variant="caption"
                      tone={isEdge ? 'contrast' : 'secondary'}
                      tabular
                      style={styles.dayCount}
                    >
                      {count ? count.toLocaleString('en-US') : ''}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <Button
              label={`All of ${formatMonthLong(year, month)}`}
              variant="outline"
              size="touch"
              onPress={() => {
                setPending(null);
                apply(setDateRange(filters, ...monthRange(year, month)));
              }}
              style={styles.wholeMonth}
            />
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 36,
    paddingLeft: 3,
    paddingRight: 3,
    paddingBottom: 8,
  },
  title: {
    flex: 1,
    minWidth: 0,
  },
  body: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 12,
  },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    height: TOUCH.ROW,
  },
  navTitle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
  },
  week: {
    flexDirection: 'row',
  },
  weekday: {
    width: `${100 / 7}%`,
    height: 18,
    textAlign: 'center',
  },
  days: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  day: {
    width: `${100 / 7}%`,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCount: {
    height: 12,
    lineHeight: 12,
  },
  wholeMonth: {
    marginTop: 9,
  },
  months: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  month: {
    // Three across, allowing for the two 8px gaps.
    width: '31.5%',
    flexGrow: 1,
    height: TOUCH.ROW_TALL,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
  },
});
