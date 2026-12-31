import type { VitalMeter, VitalSize } from '../ipc/uiConfigVitals';
import { textPx } from './paneTextSize';
import { FOOTER_INSETS, widestFigure, type MeasureText } from './vitalsLedgerFit';
import { CHART_FIGURE_PX, CHART_MAX_PX, LEAD_MAX_PX, LEAD_PX } from './vitalsLooksFit';
import type { VitalTraits } from './vitalTraits';
import { VITAL_LABELS, type ShownVital } from './vitalsView';

// How the cell of one vital (VitalCell.tsx) fits its width. It measures
// the vital at its max, so a fight never moves it. A cell that runs short
// moves its chart under the number, drops the max, then takes a smaller
// mark and a smaller number, so nothing is cut. Kept pure for the unit
// tests.

/** The meters that stand beside or over the number, not under it. */
const ROUND: readonly VitalMeter[] = ['dial', 'ring', 'orb', 'vial', 'slats'];

export function isRound(meter: VitalMeter): boolean {
  return ROUND.includes(meter);
}

/** The height of a round meter for each size of the number. */
const GLYPH: Readonly<Record<VitalSize, number>> = { small: 32, medium: 44, large: 56 };
/** A round meter over a small number, as Orbs draws it. */
const GLYPH_OVER = 44;

/** The space between a round meter and its text, and between a number
 *  and the chart beside it. */
export const GLYPH_GAP = 14;
const CHART_GAP = 14;
const CHART_MIN = 48;
/** The space between a name and its value on one line. */
const LABEL_GAP = 8;

export interface CellFit {
  /** `line` writes the name and the value on one line. `stack` writes
   *  the value under the name. `lead` writes the number large under the
   *  name. */
  text: 'line' | 'stack' | 'lead';
  size: VitalSize;
  /** The max beside the number, under it, or left out. */
  max: 'beside' | 'under' | null;
  /** The change since your last update, at the end of the name's line. */
  change: boolean;
  /** Where the chart of the last minute sits. */
  chart: 'beside' | 'under' | null;
  /** The height of a round meter, or null for one under the text. */
  glyph: number | null;
  /** The round meter stands over the number. */
  over: boolean;
}

/** The size of a large or medium number and of its max, in px at the
 *  usual panel size. */
export function figurePx(size: VitalSize): { figure: number; max: number } {
  return size === 'large'
    ? { figure: LEAD_PX, max: LEAD_MAX_PX }
    : { figure: CHART_FIGURE_PX, max: CHART_MAX_PX };
}

/** The sizes to try, from the one you picked down. */
const DOWN: Readonly<Record<VitalSize, readonly VitalSize[]>> = {
  large: ['large', 'medium', 'small'],
  medium: ['medium', 'small'],
  small: ['small'],
};

type TextFit = Pick<CellFit, 'text' | 'size' | 'max' | 'change' | 'chart'>;

export function cellFit(
  row: ShownVital,
  traits: VitalTraits,
  width: number,
  size: number,
  measure: MeasureText,
): CellFit {
  const chart = traits.minute;
  const text = (room: number, of: VitalSize, line: boolean) =>
    of === 'small'
      ? smallFit(row, room, size, chart, line, measure)
      : leadFit(row, of, room, size, chart, traits.width === 'third', measure);
  if (!isRound(traits.meter)) {
    for (const of of DOWN[traits.size]) {
      const fit = text(width, of, true);
      if (fit) return { ...fit, glyph: null, over: false };
    }
    return { ...bareFit(chart), glyph: null, over: false };
  }
  if (traits.width === 'third') {
    const glyph = Math.min(traits.size === 'large' ? GLYPH.large : GLYPH_OVER, Math.floor(width));
    for (const of of DOWN[traits.size]) {
      const fit = text(width, of, false);
      if (fit) return { ...fit, change: false, chart: chart ? 'under' : null, glyph, over: true };
    }
    return { ...bareFit(chart), glyph, over: true };
  }
  for (const of of DOWN[traits.size]) {
    for (const mark of DOWN[of]) {
      const fit = text(width - GLYPH[mark] - GLYPH_GAP, of, false);
      if (fit) return { ...fit, glyph: GLYPH[mark], over: false };
    }
  }
  return { ...bareFit(chart), glyph: GLYPH.small, over: false };
}

/** The last step: the number alone under the name. */
function bareFit(chart: boolean): TextFit {
  return { text: 'stack', size: 'small', max: null, change: false, chart: chart ? 'under' : null };
}

/** A small number beside its name, or under it, or null where neither
 *  fits. */
function smallFit(
  row: ShownVital,
  width: number,
  size: number,
  chart: boolean,
  line: boolean,
  measure: MeasureText,
): TextFit | null {
  const figure = widestFigure(row);
  const full = figure.max === null ? figure.current : `${figure.current} ${figure.max}`;
  const name = measure(VITAL_LABELS[row.key], size, 400) + LABEL_GAP;
  const value = measure(full, size, 500);
  const base = { size: 'small', change: false, chart: chart ? 'under' : null } as const;
  if (line && name + value <= width) return { ...base, text: 'line', max: 'beside' };
  if (value <= width) return { ...base, text: 'stack', max: 'beside' };
  return measure(figure.current, size, 500) <= width ? { ...base, text: 'stack', max: null } : null;
}

/** A number larger than the text, or null where it does not fit alone. */
function leadFit(
  row: ShownVital,
  of: VitalSize,
  width: number,
  size: number,
  chart: boolean,
  narrow: boolean,
  measure: MeasureText,
): TextFit | null {
  const px = figurePx(of);
  const figure = widestFigure(row);
  const alone = measure(`${figure.current} `, textPx(px.figure, size), 600);
  const max = figure.max === null ? 0 : measure(figure.max, textPx(px.max, size), 400);
  if (alone > width) return null;
  const fits = alone + max <= width;
  const room = CHART_GAP + CHART_MIN;
  const name = measure(VITAL_LABELS[row.key], size, 600) + LABEL_GAP;
  const change = !narrow && name + measure('▲ 0000', textPx(11, size), 400) <= width;
  const base = { text: 'lead', size: of, change } as const;
  if (chart && !narrow) {
    if (alone + max + room <= width) return { ...base, max: 'beside', chart: 'beside' };
    if (alone + room <= width) return { ...base, max: null, chart: 'beside' };
  }
  const under = chart ? 'under' : null;
  if (fits) return { ...base, max: 'beside', chart: under };
  return { ...base, max: narrow && max <= width ? 'under' : null, chart: under };
}

/** The space between two cells in a row that holds a third. */
export const CELL_GAP = 10;

/** The width a cell `span` sixths wide holds in a panel `width` px wide.
 *  Two halves keep the pads of Health first, 18 and 12 px round the
 *  first and 6 and 12 round the second. */
export function cellWidth(width: number, span: number, halves: boolean, first: boolean): number {
  if (span === 6) return width - FOOTER_INSETS;
  if (halves) return width / 2 - (first ? 30 : 18);
  const sixth = (width - FOOTER_INSETS - CELL_GAP * 5) / 6;
  return sixth * span + CELL_GAP * (span - 1);
}
