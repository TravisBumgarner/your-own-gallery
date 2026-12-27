import { type ReactNode, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import {
  type Mark,
  type MarkRow,
  niceMax,
  SHADES,
  shadeOf,
} from '../lib/statsMarks';
import { SPACING, TOUCH } from '../styles/styleConsts';
import { useTheme } from '../styles/useTheme';
import { formatPhotoCount } from '../utils/format';
import { AppText, Button } from './ui';

/**
 * The stats charts, drawn with plain views in the theme's accent color.
 * Hovering or tapping a mark names it in the line under the chart's title;
 * tapping also offers to narrow the page to it or open its photos.
 */

const PLOT_HEIGHT = 160;
const AXIS_WIDTH = 34;
const MAX_BAR_WIDTH = 36;
const CELL_HEIGHT = 16;
const GAP = 2;
const BAR_ROWS = 8;

export interface MarkActions {
  /** Narrow the stats page to this mark. */
  onFilter: (mark: Mark) => void;
  /** Open this mark's photos in the gallery. */
  onView: (mark: Mark) => void;
}

interface Selection {
  shown: string | null;
  bind: (mark: Mark) => {
    onPress: () => void;
    onHoverIn: () => void;
    onHoverOut: () => void;
    accessibilityRole: 'button';
    accessibilityLabel: string;
    accessibilityState: { selected: boolean };
  };
}

const compact = (value: number) =>
  value >= 1000 ? `${Number((value / 1000).toFixed(1))}k` : String(value);

const percent = (part: number, whole: number) => {
  const value = (part / whole) * 100;
  return value > 0 && value < 1 ? '<1%' : `${Math.round(value)}%`;
};

export function StatCard({
  title,
  children,
  style,
}: {
  title: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.card, theme.surfaces.card, style]}>
      <AppText variant="title">{title}</AppText>
      {children}
    </View>
  );
}

interface MarkCardProps {
  title: string;
  marks: Mark[];
  /** Said under the chart: what it leaves out or how to read it. */
  note?: string;
  actions: MarkActions;
  style?: StyleProp<ViewStyle>;
  children: (selection: Selection) => ReactNode;
}

/** A chart's card: title, the readout line, the chart, and a note. */
function MarkCard({
  title,
  marks,
  note,
  actions,
  style,
  children,
}: MarkCardProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const total = marks.reduce((sum, mark) => sum + mark.count, 0);
  if (total === 0) {
    return (
      <StatCard title={title} style={style}>
        <AppText tone="secondary">Nothing recorded for these photos.</AppText>
      </StatCard>
    );
  }

  const find = (key: string | null) => marks.find((mark) => mark.key === key);
  const picked = find(selected);
  const current = find(hovered) ?? picked;
  const top = marks.reduce((a, b) => (b.count > a.count ? b : a));
  const canOpen = current && current === picked && current.count > 0;

  const selection: Selection = {
    shown: current?.key ?? null,
    bind: (mark) => ({
      onPress: () =>
        setSelected((prev) => (prev === mark.key ? null : mark.key)),
      onHoverIn: () => setHovered(mark.key),
      onHoverOut: () =>
        setHovered((prev) => (prev === mark.key ? null : prev)),
      accessibilityRole: 'button',
      accessibilityLabel: `${mark.title}, ${formatPhotoCount(mark.count)}`,
      accessibilityState: { selected: mark.key === selected },
    }),
  };

  return (
    <StatCard title={title} style={style}>
      <View style={styles.readout}>
        <View style={styles.readoutText}>
          <AppText
            tone={current ? 'primary' : 'secondary'}
            weight={current ? 'medium' : 'regular'}
            numberOfLines={1}
          >
            {current ? current.title : `Most: ${top.title}`}
          </AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1} tabular>
            {formatPhotoCount((current ?? top).count)} ·{' '}
            {percent((current ?? top).count, total)}
          </AppText>
        </View>
        {canOpen && current.filter ? (
          <>
            <Button
              label="Filter"
              variant="text"
              size="touch"
              accessibilityLabel={`Show stats for ${current.title} only`}
              onPress={() => {
                setSelected(null);
                setHovered(null);
                actions.onFilter(current);
              }}
            />
            <Button
              label="View"
              variant="text"
              size="touch"
              accessibilityLabel={`View photos: ${current.title}`}
              onPress={() => actions.onView(current)}
            />
          </>
        ) : null}
      </View>
      {children(selection)}
      {note ? (
        <AppText variant="meta" tone="secondary">
          {note}
        </AppText>
      ) : null}
    </StatCard>
  );
}

type ChartProps = Omit<MarkCardProps, 'children'>;

/**
 * A centered axis label. The outer view is what may be wider than its bar;
 * text on its own would be cut to the bar's width on the web.
 */
function AxisLabel({
  text,
  width,
  active = false,
}: {
  text: string;
  width: number;
  active?: boolean;
}) {
  return (
    <View style={{ width, alignItems: 'center' }}>
      <AppText
        variant="caption"
        tone={active ? 'primary' : 'secondary'}
        numberOfLines={1}
      >
        {text}
      </AppText>
    </View>
  );
}

/** Upright bars in a fixed order: time, or a scale such as ISO. */
export function ColumnChart(props: ChartProps) {
  const theme = useTheme();
  const { colors } = theme;
  const [width, setWidth] = useState(0);
  const { marks } = props;
  const top = niceMax(Math.max(...marks.map((mark) => mark.count), 0));
  const radius = Math.min(theme.radius.control, 4);

  // Skip labels rather than let them run together.
  const longest = Math.max(...marks.map((mark) => mark.label.length), 1);
  const labelWidth = longest * 6 + 6;
  const slot = width / Math.max(marks.length, 1);
  const every = slot > 0 ? Math.max(1, Math.ceil(labelWidth / slot)) : 1;

  return (
    <MarkCard {...props}>
      {({ shown, bind }) => (
        <View style={styles.plotRow}>
          <View style={styles.axis}>
            {[top, top / 2, 0].map((tick) => (
              <AppText
                key={tick}
                variant="caption"
                tone="secondary"
                tabular
                style={[
                  styles.tick,
                  { bottom: (tick / top) * PLOT_HEIGHT - 6 },
                ]}
              >
                {compact(tick)}
              </AppText>
            ))}
          </View>
          <View
            style={styles.plot}
            onLayout={(e: LayoutChangeEvent) =>
              setWidth(e.nativeEvent.layout.width)
            }
          >
            {[top, top / 2, 0].map((tick) => (
              <View
                key={tick}
                style={[
                  styles.gridline,
                  {
                    top: PLOT_HEIGHT - (tick / top) * PLOT_HEIGHT,
                    backgroundColor: colors.textSecondary,
                  },
                ]}
              />
            ))}
            <View style={styles.columns}>
              {marks.map((mark, i) => (
                <Pressable key={mark.key} style={styles.column} {...bind(mark)}>
                  <View style={styles.columnPlot}>
                    <View
                      style={{
                        width: '100%',
                        maxWidth: MAX_BAR_WIDTH,
                        height:
                          mark.count > 0
                            ? Math.max(2, (mark.count / top) * PLOT_HEIGHT)
                            : 0,
                        borderTopLeftRadius: radius,
                        borderTopRightRadius: radius,
                        backgroundColor: colors.primary,
                        opacity: shown && shown !== mark.key ? 0.35 : 1,
                      }}
                    />
                  </View>
                  <View style={styles.columnLabel}>
                    {i % every === 0 ? (
                      <AxisLabel
                        text={mark.label}
                        width={labelWidth}
                        active={shown === mark.key}
                      />
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      )}
    </MarkCard>
  );
}

/** Ranked bars lying down, with room for long names. */
export function BarList(props: ChartProps) {
  const theme = useTheme();
  const { colors } = theme;
  const [expanded, setExpanded] = useState(false);
  const { marks } = props;
  const max = Math.max(...marks.map((mark) => mark.count), 1);
  const radius = Math.min(theme.radius.control, 4);
  const rows = expanded ? marks : marks.slice(0, BAR_ROWS);

  return (
    <MarkCard {...props}>
      {({ shown, bind }) => (
        <View>
          {rows.map((mark) => (
            <Pressable key={mark.key} style={styles.barRow} {...bind(mark)}>
              <View style={styles.barText}>
                <AppText numberOfLines={1} style={styles.fill}>
                  {mark.label}
                </AppText>
                <AppText tone="secondary" tabular>
                  {mark.count.toLocaleString('en-US')}
                </AppText>
              </View>
              <View
                style={{
                  width: `${(mark.count / max) * 100}%`,
                  minWidth: 2,
                  height: 8,
                  borderTopRightRadius: radius,
                  borderBottomRightRadius: radius,
                  backgroundColor: colors.primary,
                  opacity: shown && shown !== mark.key ? 0.35 : 1,
                }}
              />
            </Pressable>
          ))}
          {marks.length > BAR_ROWS ? (
            <Button
              label={expanded ? 'Show fewer' : `Show all ${marks.length}`}
              variant="text"
              size="touch"
              onPress={() => setExpanded((v) => !v)}
              style={styles.more}
            />
          ) : null}
        </View>
      )}
    </MarkCard>
  );
}

/** How solid the accent color is at each shade, lightest first. */
const SHADE_OPACITY = [0.18, 0.36, 0.56, 0.78, 1];

function Shade({ level, ring }: { level: number; ring?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.shade,
        {
          borderWidth: ring ? 2 : 0,
          borderColor: colors.textPrimary,
        },
      ]}
    >
      {level > 0 ? (
        <View
          style={{
            flex: 1,
            backgroundColor: colors.primary,
            opacity: SHADE_OPACITY[level - 1],
          }}
        />
      ) : (
        <View
          style={[
            styles.shade,
            styles.emptyShade,
            { borderColor: colors.textSecondary },
          ]}
        />
      )}
    </View>
  );
}

/** Rows of squares, darker where there are more photos. */
export function HeatGrid({
  rows,
  columns,
  labelWidth,
  ...props
}: Omit<ChartProps, 'marks'> & {
  rows: MarkRow[];
  columns: string[];
  labelWidth: number;
}) {
  const [width, setWidth] = useState(0);
  const marks = rows.flatMap((row) => row.cells);
  const max = Math.max(...marks.map((mark) => mark.count), 0);

  const longest = Math.max(...columns.map((c) => c.length), 1);
  const headWidth = longest * 6 + 6;
  const slot = (width - labelWidth) / Math.max(columns.length, 1);
  const every = slot > 0 ? Math.max(1, Math.ceil(headWidth / slot)) : 1;

  return (
    <MarkCard {...props} marks={marks}>
      {({ shown, bind }) => (
        <View
          onLayout={(e: LayoutChangeEvent) =>
            setWidth(e.nativeEvent.layout.width)
          }
        >
          <View style={[styles.gridRow, { marginLeft: labelWidth }]}>
            {columns.map((column, i) => (
              // Month initials repeat, so the position is the identity.
              <View key={`${i}-${column}`} style={styles.gridHead}>
                {i % every === 0 ? (
                  <AxisLabel text={column} width={headWidth} />
                ) : null}
              </View>
            ))}
          </View>
          {rows.map((row) => (
            <View key={row.key} style={styles.gridRow}>
              <AppText
                variant="caption"
                tone="secondary"
                numberOfLines={1}
                style={{ width: labelWidth, paddingRight: SPACING.TINY }}
              >
                {row.label}
              </AppText>
              {row.cells.map((cell) => (
                <Pressable key={cell.key} style={styles.cell} {...bind(cell)}>
                  <Shade
                    level={shadeOf(cell.count, max)}
                    ring={shown === cell.key}
                  />
                </Pressable>
              ))}
            </View>
          ))}
          <View style={styles.scale}>
            <AppText variant="caption" tone="secondary">
              0
            </AppText>
            {Array.from({ length: SHADES + 1 }, (_, level) => level).map(
              (level) => (
                <View key={level} style={styles.scaleCell}>
                  <Shade level={level} />
                </View>
              ),
            )}
            <AppText variant="caption" tone="secondary" tabular>
              {max.toLocaleString('en-US')}
            </AppText>
          </View>
        </View>
      )}
    </MarkCard>
  );
}

export interface Tile {
  label: string;
  value: string;
  /** Makes the tile a button. */
  onPress?: () => void;
}

/** The headline numbers. */
export function StatTiles({ tiles }: { tiles: Tile[] }) {
  const theme = useTheme();
  return (
    <View style={styles.tiles}>
      {tiles.map(({ label, value, onPress }) => (
        <Pressable
          key={label}
          onPress={onPress}
          disabled={!onPress}
          accessibilityRole={onPress ? 'button' : undefined}
          accessibilityLabel={`${label}: ${value}`}
          style={({ pressed }) => [
            styles.tile,
            theme.surfaces.card,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <AppText variant="heading" numberOfLines={1}>
            {value}
          </AppText>
          <AppText
            variant="meta"
            tone="secondary"
            style={onPress && styles.link}
          >
            {label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 14,
    gap: SPACING.SMALL,
  },
  readout: {
    flexDirection: 'row',
    alignItems: 'center',
    // Reserved, so the chart doesn't jump when the buttons appear.
    minHeight: TOUCH.TARGET,
  },
  readoutText: {
    flex: 1,
    minWidth: 0,
  },
  plotRow: {
    flexDirection: 'row',
    paddingTop: 6,
  },
  axis: {
    width: AXIS_WIDTH,
    height: PLOT_HEIGHT,
  },
  tick: {
    position: 'absolute',
    right: 6,
    lineHeight: 12,
  },
  plot: {
    flex: 1,
    minWidth: 0,
  },
  gridline: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    // Themes whose divider matches the card would hide it.
    opacity: 0.35,
  },
  columns: {
    flexDirection: 'row',
    gap: GAP,
  },
  column: {
    flex: 1,
    minWidth: 0,
  },
  columnPlot: {
    height: PLOT_HEIGHT,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  columnLabel: {
    height: 18,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  barRow: {
    minHeight: TOUCH.TARGET,
    justifyContent: 'center',
    gap: 3,
    paddingVertical: SPACING.TINY,
  },
  barText: {
    flexDirection: 'row',
    gap: SPACING.SMALL,
  },
  fill: {
    flex: 1,
    minWidth: 0,
  },
  more: {
    alignSelf: 'flex-start',
    paddingHorizontal: 0,
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  gridHead: {
    flex: 1,
    minWidth: 0,
    height: 16,
    alignItems: 'center',
  },
  // The gap is padding, so there is no dead space between squares.
  cell: {
    flex: 1,
    minWidth: 0,
    height: CELL_HEIGHT + GAP,
    padding: GAP / 2,
  },
  shade: {
    flex: 1,
  },
  emptyShade: {
    borderWidth: StyleSheet.hairlineWidth,
    opacity: 0.35,
  },
  scale: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: SPACING.TINY,
    paddingTop: SPACING.SMALL,
  },
  scaleCell: {
    width: 12,
    height: 12,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.SMALL,
  },
  tile: {
    flexGrow: 1,
    flexBasis: 140,
    padding: 14,
    gap: 2,
  },
  link: {
    textDecorationLine: 'underline',
  },
});
