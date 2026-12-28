import { useMemo, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import type { StatsResponse } from 'shared/types';

import {
  apertureMarks,
  cameraMarks,
  cameraYearGrid,
  focalLengthMarks,
  isoMarks,
  lensMarks,
  type Mark,
  monthGrid,
  shutterMarks,
  timeline,
} from '../lib/statsMarks';
import { SPACING } from '../styles/styleConsts';
import { formatDay, formatPhotoCount } from '../utils/format';
import {
  BarList,
  ColumnChart,
  HeatGrid,
  type MarkActions,
  StatTiles,
} from './StatChart';

/** Wide enough for two charts side by side. */
const TWO_COLUMNS = 720;
const HISTORY_CAMERAS = 12;

const MONTH_INITIALS = 'J F M A M J J A S O N D'.split(' ');

const UNIT_TITLES = {
  day: 'Photos per day',
  month: 'Photos per month',
  year: 'Photos per year',
};

function buildCharts(stats: StatsResponse) {
  const now = new Date();
  // The device's own day; toISOString would give tomorrow's in the evening.
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
  return {
    time: timeline(stats.photosByDate, today),
    months: monthGrid(stats.photosOverTime, today),
    history: cameraYearGrid(stats.cameraUsageOverTime, today, HISTORY_CAMERAS),
    cameras: cameraMarks(stats.cameraDistribution),
    lenses: lensMarks(stats.lensDistribution),
    focalLength: focalLengthMarks(stats.focalLengthDistribution),
    aperture: apertureMarks(stats.apertureDistribution),
    iso: isoMarks(stats.isoDistribution),
    shutter: shutterMarks(stats.shutterSpeedDistribution),
  };
}

export default function StatsCharts({
  stats,
  actions,
}: {
  stats: StatsResponse;
  actions: MarkActions;
}) {
  const [width, setWidth] = useState(0);
  const charts = useMemo(() => buildCharts(stats), [stats]);

  /** "3,513 photos have no date." for whatever a chart can't place. */
  const missing = (what: string, marks: Mark[]): string | undefined => {
    const count =
      stats.totalPhotos - marks.reduce((sum, mark) => sum + mark.count, 0);
    if (count <= 0) return undefined;
    return `${formatPhotoCount(count)} ${count === 1 ? 'has' : 'have'} no ${what}.`;
  };

  const wide = { actions, style: styles.full };
  // These pair up when there is room.
  const paired = {
    actions,
    style: width >= TWO_COLUMNS ? styles.half : styles.full,
  };

  const days = stats.photosByDate.length;
  const dated = stats.photosByDate.reduce((sum, d) => sum + d.count, 0);
  const busiest = stats.topDays[0];

  const { unit, marks, future } = charts.time;
  const undated =
    stats.totalPhotos -
    future -
    marks.reduce((sum, mark) => sum + mark.count, 0);
  const notShown = [
    undated > 0 && `${formatPhotoCount(undated)} with no date`,
    future > 0 && `${formatPhotoCount(future)} dated in the future`,
  ].filter(Boolean);

  return (
    <View
      style={styles.charts}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      <View style={styles.full}>
        <StatTiles
          tiles={[
            {
              label: 'Photos',
              value: stats.totalPhotos.toLocaleString('en-US'),
            },
            {
              label: 'Days with photos',
              value: days.toLocaleString('en-US'),
            },
            {
              label: 'Photos per day out',
              value: days ? String(Math.round(dated / days)) : '–',
            },
            {
              label: busiest
                ? `Busiest: ${formatDay(busiest.date)}`
                : 'Busiest day',
              value: busiest ? busiest.count.toLocaleString('en-US') : '–',
              onPress: busiest
                ? () =>
                    actions.onView({
                      key: busiest.date,
                      label: busiest.date,
                      title: formatDay(busiest.date),
                      count: busiest.count,
                      filter: {
                        startDate: busiest.date,
                        endDate: busiest.date,
                      },
                    })
                : undefined,
            },
          ]}
        />
      </View>
      <ColumnChart
        {...wide}
        title={UNIT_TITLES[unit]}
        marks={marks}
        note={
          notShown.length > 0 ? `Not shown: ${notShown.join(', ')}.` : undefined
        }
      />
      {/* Within a single year the bar chart above already shows the months. */}
      {charts.months.length > 1 ? (
        <HeatGrid
          {...paired}
          title="Month by month"
          rows={charts.months}
          columns={MONTH_INITIALS}
          labelWidth={34}
        />
      ) : null}
      {(charts.history[0]?.cells.length ?? 0) > 1 ? (
        <HeatGrid
          {...paired}
          title="Cameras by year"
          rows={charts.history}
          columns={charts.history[0]?.cells.map((c) => c.label) ?? []}
          labelWidth={116}
          note={
            charts.cameras.length > HISTORY_CAMERAS
              ? `Your ${HISTORY_CAMERAS} most used cameras, oldest first.`
              : undefined
          }
        />
      ) : null}
      <BarList
        {...paired}
        title="Top cameras"
        marks={charts.cameras}
        note={missing('camera recorded', charts.cameras)}
      />
      <BarList
        {...paired}
        title="Top lenses"
        marks={charts.lenses}
        note={missing('lens recorded', charts.lenses)}
      />
      <ColumnChart
        {...paired}
        title="Focal length (mm)"
        marks={charts.focalLength}
        note={missing('focal length recorded', charts.focalLength)}
      />
      <ColumnChart
        {...paired}
        title="Aperture"
        marks={charts.aperture}
        note={missing('aperture recorded', charts.aperture)}
      />
      <ColumnChart
        {...paired}
        title="ISO"
        marks={charts.iso}
        note={missing('ISO recorded', charts.iso)}
      />
      <ColumnChart
        {...paired}
        title="Shutter speed (seconds)"
        marks={charts.shutter}
        note={missing('shutter speed recorded', charts.shutter)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  charts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.SMALL,
  },
  full: {
    width: '100%',
  },
  // Just under half leaves room for the gap; a chart left alone grows to fill.
  half: {
    flexBasis: '48%',
    flexGrow: 1,
    minWidth: 0,
  },
});
