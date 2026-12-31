import type { Vital, VitalsValues } from '../ipc/uiConfigVitals';
import { vitalPercent, type VitalSample } from '../stores/gmcp/vitalsStore';
import { textPx } from './paneTextSize';
import {
  FOOTER_INSETS,
  ledgerFigure,
  type LedgerFigure,
  type MeasureText,
} from './vitalsLedgerFit';
import { maxOf, thirdsTone, VITAL_LABELS, type ShownVital, type VitalTone } from './vitalsView';

// What Health first, Full bars and One chart (VitalsLooks.tsx) work out:
// how each fits the panel's width, the height it holds while it waits
// for your vitals, the points of its chart, and when a vital is low.
// Each fit measures every vital at its max, so a fight never moves a
// column. Kept pure for the unit tests.

/** The size of the large figure of Health first and of its max. */
export const LEAD_PX = 30;
export const LEAD_MAX_PX = 12;
/** The size of a figure of One chart and of its max. */
export const CHART_FIGURE_PX = 19;
export const CHART_MAX_PX = 11;

/** The height of each chart, before a taller pane adds to it. */
export const LEAD_CHART_H = 36;
export const ONE_CHART_H = 82;

/** The space between the large figure and its chart, and the least
 *  width of that chart. */
const LEAD_GAP = 14;
const LEAD_CHART_MIN = 48;
/** The space between two columns of One chart, and between a figure and
 *  its max. */
const COLUMN_GAP = 10;
const MAX_GAP = 4;
/** The least space between a label and its value on one line. */
const LABEL_GAP = 8;
/** The sides of the text in a bar of Full bars. */
const BAR_INSETS = 18;
export const BAR_GAP = 5;

export interface HealthFirstFit {
  /** The large figure keeps its max. */
  max: boolean;
  /** The other vitals stand two to a row. */
  pair: boolean;
}

/** Health first drops the max of the large figure where the chart has
 *  no room beside it, and gives each other vital a row of its own where
 *  two do not fit. */
export function healthFirstFit(
  width: number,
  size: number,
  rows: readonly ShownVital[],
  values: VitalsValues,
  measure: MeasureText,
): HealthFirstFit {
  const [lead, ...rest] = rows;
  if (!lead) return { max: true, pair: true };
  const figure = widestFigure(values, lead);
  const large =
    measure(`${figure.current} `, textPx(LEAD_PX, size), 600) +
    measure(figure.max ?? '', textPx(LEAD_MAX_PX, size), 400);
  // The first column keeps 18 and 12 px at its sides, the second 6 and 12.
  const pair = rest.every(
    (row, i) => labelled(row, row.widest, size, 400, 500, measure) <= width / 2 - (i ? 18 : 30),
  );
  return { max: large + LEAD_GAP + LEAD_CHART_MIN <= width - FOOTER_INSETS, pair };
}

/** Whether every bar of Full bars holds its name beside its value with
 *  the max. */
export function fullBarsFit(
  width: number,
  size: number,
  rows: readonly ShownVital[],
  measure: MeasureText,
): 'full' | 'current' {
  const room = width - FOOTER_INSETS - BAR_INSETS;
  return rows.every((row) => labelled(row, row.widest, size, 500, 600, measure) <= room)
    ? 'full'
    : 'current';
}

/** One chart writes each max beside its figure, or under it in every
 *  column where one has no room. */
export function oneChartFit(
  width: number,
  size: number,
  rows: readonly ShownVital[],
  values: VitalsValues,
  measure: MeasureText,
): 'beside' | 'under' {
  const count = Math.max(1, rows.length);
  const column = (width - FOOTER_INSETS - COLUMN_GAP * (count - 1)) / count;
  return rows.every((row) => {
    const figure = widestFigure(values, row);
    if (figure.max === null) return true;
    const current = measure(figure.current, textPx(CHART_FIGURE_PX, size), 600);
    return current + MAX_GAP + measure(figure.max, textPx(CHART_MAX_PX, size), 400) <= column;
  })
    ? 'beside'
    : 'under';
}

function widestFigure(values: VitalsValues, row: ShownVital): LedgerFigure {
  return ledgerFigure(values, row.max, row.max, row.tone === 'hidden');
}

function labelled(
  row: ShownVital,
  value: string,
  size: number,
  labelWeight: number,
  valueWeight: number,
  measure: MeasureText,
): number {
  return (
    measure(VITAL_LABELS[row.key], size, labelWeight) +
    LABEL_GAP +
    measure(value, size, valueWeight)
  );
}

/** The space over the first line, which the header of the pane takes
 *  back, and the space under the last. */
const pads = (size: number) => textPx(8, size) + 12;

/** The height Health first draws `count` vitals at. */
export function healthFirstHeight(size: number, count: number, pair = true): number {
  if (count === 0) return 0;
  const figure = Math.max(textPx(34, size) + textPx(7, size), LEAD_CHART_H + 2);
  const lead = 4 + textPx(18, size) + figure + 7 + 4 + 9;
  const lines = pair ? Math.ceil((count - 1) / 2) : count - 1;
  return pads(size) + lead + lines * (6 + textPx(18, size) + 3 + 2);
}

/** The height Full bars draws `count` vitals at. */
export function fullBarsHeight(size: number, count: number): number {
  if (count === 0) return 0;
  return pads(size) + 4 + count * textPx(25, size) + (count - 1) * BAR_GAP + 2;
}

/** The height One chart draws at. */
export function oneChartHeight(size: number, fit: 'beside' | 'under' = 'beside'): number {
  const under = fit === 'under' ? textPx(15, size) : 0;
  return pads(size) + 4 + ONE_CHART_H + 7 + textPx(15, size) + textPx(23, size) + under + 3 + 3;
}

/** A vital's tone in these looks. Each shows a low vital in red under
 *  one third, with Warn before you run low off too. */
export function lookTone(row: Pick<ShownVital, 'tone' | 'current' | 'max'>): VitalTone {
  if (row.tone !== 'quiet' || row.max <= 0) return row.tone;
  return thirdsTone(vitalPercent(row.current, row.max)) === 'danger' ? 'danger' : 'quiet';
}

/** How much time a chart shows. */
export const CHART_MS = 60_000;
/** Two updates this close make one slope, as the rounds of a fight do.
 *  After a longer wait the line holds and then steps, as at a tick. */
export const SLOPE_MS = 5_000;

/** A point of a chart, both as a share from 0 to 1. */
export type ChartPoint = readonly [x: number, share: number];

/** A vital over the last minute of `history`, ending at your last
 *  update. A history shorter than that fills the chart. With no history,
 *  or one update alone, the line is flat at `now` percent. */
export function minuteOf(
  history: readonly VitalSample[],
  vital: Vital,
  now: number,
): readonly ChartPoint[] {
  const flat: ChartPoint[] = [
    [0, now / 100],
    [1, now / 100],
  ];
  const last = history.at(-1);
  if (!last) return flat;
  const from = Math.max(last.at - CHART_MS, history[0].at);
  const span = last.at - from;
  if (span <= 0) return flat;
  const share = ({ values }: VitalSample) => {
    const max = values[maxOf(vital)];
    return max > 0 ? Math.max(0, Math.min(1, values[vital] / max)) : 0;
  };
  const points: ChartPoint[] = [];
  for (const [i, sample] of history.entries()) {
    if (sample.at < from) continue;
    const x = (sample.at - from) / span;
    const before = history[i - 1];
    if (points.length === 0) {
      if (x > 0) points.push([0, share(before ?? sample)]);
    }
    const held = points.at(-1);
    if (held && before && sample.at - before.at > SLOPE_MS) points.push([x, held[1]]);
    points.push([x, share(sample)]);
  }
  return points;
}

/** Your opponent's healths, in percent, spread over the chart. */
export function healthsOf(healths: readonly number[]): readonly ChartPoint[] {
  if (healths.length === 1) return healthsOf([healths[0], healths[0]]);
  return healths.map((pct, i) => [i / (healths.length - 1), pct / 100]);
}

/** `points` as the path of a line in a box 100 by 100. */
export function linePath(points: readonly ChartPoint[]): string {
  const at = (n: number) => Math.round(n * 10_000) / 100;
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${at(x)} ${at(1 - y)}`).join('');
}
