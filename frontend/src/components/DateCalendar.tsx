import { MaterialIcons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TOUCH } from '../styles/styleConsts';
import { useTheme } from '../styles/useTheme';
import {
  daysInMonth,
  firstWeekday,
  monthRange,
  orderDays,
  parseDay,
  pickedPart,
  shiftMonth,
  sumDayCounts,
  toDay,
  yearRange,
} from '../utils/calendar';
import {
  formatDay,
  formatDayRange,
  formatMonthLong,
  formatPhotoCount,
  MONTH_ABBREVIATIONS,
  MONTH_NAMES,
} from '../utils/format';
import { AppText, Button, IconButton } from './ui';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface DatePick {
  start: string | undefined;
  end: string | undefined;
  /** What is picked, or what to tap next. */
  title: string;
  tapDay: (day: string) => void;
  /** Sets a whole range at once; nothing clears it. */
  setRange: (start?: string, end?: string) => void;
}

/**
 * Picking dates by tapping: the first tap picks a day; a second tap, earlier
 * or later, turns it into a range.
 */
export function useDatePick(
  start: string | undefined,
  end: string | undefined,
  onChange: (start: string | undefined, end: string | undefined) => void,
): DatePick {
  // The first tap of a range, waiting for its second. It only counts while its
  // day is still the date filter, which clearing the filters may have emptied.
  const [firstTap, setFirstTap] = useState<string | null>(null);
  const pending = start === firstTap && end === firstTap ? firstTap : null;
  return {
    start,
    end,
    title: pending
      ? `${formatDay(pending)} to…`
      : start || end
        ? formatDayRange(start, end)
        : 'Pick a start day',
    tapDay: (day) => {
      setFirstTap(pending ? null : day);
      onChange(...(pending ? orderDays(pending, day) : orderDays(day, day)));
    },
    setRange: (first, last) => {
      setFirstTap(null);
      onChange(first, last);
    },
  };
}

/**
 * The one calendar, on phones and desktop. Tapping the month's name swaps the
 * days for a grid of the year's months. Each day and month shows how many
 * photos it holds under every filter except the date itself.
 */
export default function DateCalendar({
  pick,
  dates,
  dayCounts,
}: {
  pick: DatePick;
  /** Days with photos, newest first: decides which month to open on. */
  dates: string[];
  dayCounts: Record<string, number>;
}) {
  const { colors } = useTheme();
  const { start, end } = pick;

  // The month on show: the chosen range's end, else the newest photo's month.
  const [shown, setShown] = useState(() => {
    const today = new Date();
    const todayKey = toDay(
      today.getFullYear(),
      today.getMonth() + 1,
      today.getDate(),
    );
    // A photo with a wrong, far-future date shouldn't decide where we open.
    const newest = dates.find((day) => day <= todayKey);
    const anchor = parseDay(end ?? start ?? newest ?? '');
    return anchor
      ? { year: anchor.year, month: anchor.month }
      : { year: today.getFullYear(), month: today.getMonth() + 1 };
  });
  const [pickingMonth, setPickingMonth] = useState(false);

  const totals = useMemo(() => sumDayCounts(dayCounts), [dayCounts]);
  const { year, month } = shown;

  const move = (by: number) =>
    setShown(
      pickingMonth ? { year: year + by, month } : shiftMonth(year, month, by),
    );

  const pickedFill = {
    edge: colors.primary,
    inside: colors.surfaceElevated,
  };

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday(year, month) }, () => null),
    ...Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1),
  ];

  return (
    <View>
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
          accessibilityLabel={pickingMonth ? 'Back to days' : 'Choose a month'}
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
            const picked = pickedPart(monthRange(year, index + 1), start, end);
            const isEdge = picked === 'edge';
            return (
              <Pressable
                key={name}
                onPress={() => {
                  setShown({ year, month: index + 1 });
                  setPickingMonth(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: !!picked }}
                accessibilityLabel={`${MONTH_NAMES[index]} ${year}, ${formatPhotoCount(count)}`}
                style={({ pressed }) => [
                  styles.month,
                  {
                    backgroundColor: picked
                      ? pickedFill[picked]
                      : colors.background,
                    borderColor: colors.divider,
                    opacity: pressed ? 0.6 : 1,
                  },
                ]}
              >
                <AppText
                  variant="body"
                  tone={isEdge ? 'contrast' : count ? 'primary' : 'secondary'}
                >
                  {name}
                </AppText>
                {count ? (
                  <AppText
                    variant="meta"
                    tone={isEdge ? 'contrast' : 'secondary'}
                    tabular
                  >
                    {count.toLocaleString('en-US')}
                  </AppText>
                ) : null}
              </Pressable>
            );
          })}
          <Button
            label={`All of ${year}`}
            variant="outline"
            size="touch"
            onPress={() => pick.setRange(...yearRange(year))}
            style={styles.wholeYear}
          />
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
              const count = dayCounts[day] ?? 0;
              const picked = pickedPart([day, day], start, end);
              const isEdge = picked === 'edge';
              return (
                <Pressable
                  key={day}
                  onPress={() => pick.tapDay(day)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !!picked }}
                  accessibilityLabel={`${MONTH_NAMES[month - 1]} ${dayNumber}, ${formatPhotoCount(count)}`}
                  style={({ pressed }) => [
                    styles.day,
                    {
                      backgroundColor: picked
                        ? pickedFill[picked]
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
            onPress={() => pick.setRange(...monthRange(year, month))}
            style={styles.wholeMonth}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
  wholeYear: {
    width: '100%',
    marginTop: 3,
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
