import { FOOTER_INSETS, type MeasureText } from './vitalsLedgerFit';
import { VITAL_SHORT, widestCurrent, type ShownVital } from './vitalsView';

// How Classic and Inset fit the panel (VitalsEarly.tsx). Each keeps
// your values whole while they fit, Classic under its bar and Inset
// inside it, and drops each max once they do not, so a narrow panel at
// a large size never cuts a number. Every fit measures at the vitals'
// max, digits as zeros, so a fight never moves a bar. Kept pure for the
// unit tests.

/** Space between the label, the percent, the bar and the change. */
export const EARLY_GAP = 7;
/** The narrowest a bar draws. */
export const EARLY_BAR_MIN = 48;
/** The room on each side of the value inside an Inset bar. */
export const INSET_PAD = 6;

/** Whether the values keep their max or drop it. */
export type EarlyFit = 'full' | 'current';

/** How `style` fits a footer `width` px wide at panel size `size`. */
export function earlyFit(
  style: 'classic' | 'inset',
  width: number,
  size: number,
  rows: readonly ShownVital[],
  measure: MeasureText,
): EarlyFit {
  if (rows.length === 0) return 'full';
  const small = Math.round((size * 11) / 12);
  const label = Math.max(...rows.map((row) => measure(VITAL_SHORT[row.key], size, 600)));
  const pct = Math.max(measure('100%', size, 400), measure('0000', size, 400));
  const value = Math.max(...rows.map((row) => measure(row.widest, small, 600)));
  if (style === 'classic') {
    const room = width - FOOTER_INSETS - label - pct - 2 * EARLY_GAP;
    return value <= Math.max(room, EARLY_BAR_MIN) && room >= EARLY_BAR_MIN ? 'full' : 'current';
  }
  const change = measure('000000', small, 700);
  const room = width - FOOTER_INSETS - label - pct - change - 3 * EARLY_GAP;
  return value + 2 * INSET_PAD <= room ? 'full' : 'current';
}

/** The widest value each row shows at `fit`, which holds the bar open. */
export function earlyWidest(row: ShownVital, fit: EarlyFit): string {
  return fit === 'current' ? widestCurrent(row) : row.widest;
}
