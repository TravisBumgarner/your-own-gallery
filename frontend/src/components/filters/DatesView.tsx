import { ScrollView, StyleSheet } from 'react-native';

import { setDateRange } from '../../lib/filters';
import DateCalendar, { useDatePick } from '../DateCalendar';
import { Button, PanelHeader } from '../ui';
import type { SheetData } from './sheetData';

const NO_COUNTS = {};

interface DatesViewProps {
  data: SheetData;
  onBack: () => void;
}

/** The calendar as a screen of the phone's Filters panel. */
export default function DatesView({ data, onBack }: DatesViewProps) {
  const { filters, counts, catalog, apply } = data;
  const pick = useDatePick(filters.startDate, filters.endDate, (start, end) =>
    apply(setDateRange(filters, start, end)),
  );

  return (
    <>
      <PanelHeader
        title={pick.title}
        onBack={onBack}
        backLabel="Back to all filters"
        action={
          pick.start || pick.end ? (
            <Button
              label="Any date"
              variant="text"
              size="touch"
              onPress={() => pick.setRange()}
            />
          ) : null
        }
      />

      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        <DateCalendar
          pick={pick}
          dates={catalog.dates}
          dayCounts={counts?.days ?? NO_COUNTS}
        />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 12,
  },
});
