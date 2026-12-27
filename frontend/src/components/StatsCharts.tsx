import { type ReactNode, useMemo, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import type { StatsResponse } from 'shared/types';

import { type StatsChartKey, useSettings } from '../lib/settings';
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

/** Always across the page; the rest pair up when there is room. */
const FULL_WIDTH: StatsChartKey[] = ['totalPhotos', 'photosOverTime'];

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

/** The charts, in the order and selection saved in the stats settings. */
export default function StatsCharts({
  stats,
  actions,
}: {
  stats: StatsResponse;
  actions: MarkActions;
}) {
  const { statsChartOrder, visibleStatsCharts } = useSettings();
  const [width, setWidth] = useState(0);
  const charts = useMemo(() => buildCharts(stats), [stats]);

  /** "3,513 photos have no date." for whatever a chart can't place. */
  const missing = (what: string, marks: Mark[]): string | undefined => {
    const count =
      stats.totalPhotos - marks.reduce((sum, mark) => sum + mark.count, 0);
    if (count <= 0) return undefined;
    return `${formatPhotoCount(count)} ${count === 1 ? 'has' : 'have'} no ${what}.`;
  };

  const renderChart = (key: StatsChartKey): ReactNode => {
    const style = FULL_WIDTH.includes(key)
      ? styles.full
      : width >= TWO_COLUMNS
        ? styles.half
        : styles.full;
    const shared = { actions, style };

    switch (key) {
      case 'totalPhotos': {
        const days = stats.photosByDate.length;
        const dated = stats.photosByDate.reduce((sum, d) => sum + d.count, 0);
        const busiest = stats.topDays[0];
        return (
          <View key={key} style={styles.full}>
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
        );
      }
      case 'photosOverTime': {
        const { unit, marks, future } = charts.time;
        const undated =
          stats.totalPhotos -
          future -
          marks.reduce((sum, mark) => sum + mark.count, 0);
        const notes = [
          undated > 0 && `${formatPhotoCount(undated)} with no date`,
          future > 0 && `${formatPhotoCount(future)} dated in the future`,
        ].filter(Boolean);
        return (
          <ColumnChart
            key={key}
            {...shared}
            title={UNIT_TITLES[unit]}
            marks={marks}
            note={
              notes.length > 0 ? `Not shown: ${notes.join(', ')}.` : undefined
            }
          />
        );
      }
      case 'calendar':
        // Within a single year the bar chart above already shows the months.
        if (charts.months.length < 2) return null;
        return (
          <HeatGrid
            key={key}
            {...shared}
            title="Month by month"
            rows={charts.months}
            columns={MONTH_INITIALS}
            labelWidth={34}
          />
        );
      case 'cameraHistory':
        if ((charts.history[0]?.cells.length ?? 0) < 2) return null;
        return (
          <HeatGrid
            key={key}
            {...shared}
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
        );
      case 'cameras':
        return (
          <BarList
            key={key}
            {...shared}
            title="Top cameras"
            marks={charts.cameras}
            note={missing('camera recorded', charts.cameras)}
          />
        );
      case 'lenses':
        return (
          <BarList
            key={key}
            {...shared}
            title="Top lenses"
            marks={charts.lenses}
            note={missing('lens recorded', charts.lenses)}
          />
        );
      case 'focalLength':
        return (
          <ColumnChart
            key={key}
            {...shared}
            title="Focal length (mm)"
            marks={charts.focalLength}
            note={missing('focal length recorded', charts.focalLength)}
          />
        );
      case 'aperture':
        return (
          <ColumnChart
            key={key}
            {...shared}
            title="Aperture"
            marks={charts.aperture}
            note={missing('aperture recorded', charts.aperture)}
          />
        );
      case 'iso':
        return (
          <ColumnChart
            key={key}
            {...shared}
            title="ISO"
            marks={charts.iso}
            note={missing('ISO recorded', charts.iso)}
          />
        );
      case 'shutterSpeed':
        return (
          <ColumnChart
            key={key}
            {...shared}
            title="Shutter speed (seconds)"
            marks={charts.shutter}
            note={missing('shutter speed recorded', charts.shutter)}
          />
        );
      default:
        return null;
    }
  };

  return (
    <View
      style={styles.charts}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      {statsChartOrder
        .filter((key) => visibleStatsCharts[key])
        .map((key) => renderChart(key))}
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
