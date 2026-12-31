import { textPx } from './paneTextSize';

// The pieces of Slats, kept pure for the unit tests. Each vital stands
// as a column of 18 slats 2 px tall and 1 px apart. The lit slats grow
// stronger toward your value, and a cap sits on the slat of the highest
// value of the last few seconds, then sinks to your value.

/** The slats in a column, and each slat's height and the space after it. */
export const SLATS = 18;
export const SLAT_HEIGHT = 2;
export const SLAT_GAP = 1;

/** The height of a column of slats. */
export const SLATS_TALL = SLATS * SLAT_HEIGHT + (SLATS - 1) * SLAT_GAP;

/** The weakest a lit slat draws, at the foot. */
const SLAT_FLOOR = 0.35;

/** One slat, from the foot up: lit, or a part a hit took, or unlit, and
 *  its strength while lit. */
export interface Slat {
  state: 'lit' | 'gone' | 'unlit';
  alpha: number;
}

/** The slats of a column for a vital at `fill` percent, from the foot up,
 *  with the part a hit took pale up to `ghost` percent. A vital above 0
 *  lights its first slat, and one the game hides lights none. */
export function slatMarks(fill: number | null, ghost: number | null, count = SLATS): Slat[] {
  const lit = litSlats(fill, count);
  const upTo = ghost === null ? lit : Math.max(lit, litSlats(ghost, count));
  return Array.from({ length: count }, (_, i) => {
    const state = i < lit ? 'lit' : i < upTo ? 'gone' : 'unlit';
    return { state, alpha: state === 'lit' ? SLAT_FLOOR + (1 - SLAT_FLOOR) * ((i + 1) / lit) : 1 };
  });
}

/** How many of `count` slats light for `pct` percent. */
function litSlats(pct: number | null, count: number): number {
  if (pct === null || pct <= 0) return 0;
  return Math.min(count, Math.max(1, Math.round((pct * count) / 100)));
}

/** The slat the cap sits on, from the foot, for a vital at `fill` with
 *  its recent high at `peak`, or -1 while the game hides the value. The
 *  cap never sits under your value. */
export function capSlat(fill: number | null, peak: number | null, count = SLATS): number {
  if (fill === null) return -1;
  return Math.max(0, Math.max(litSlats(fill, count), litSlats(peak ?? fill, count)) - 1);
}

/** The footer's height for Slats, the 1 px line on top included: the
 *  value, the column 5 under it, then the label 5 under that, between
 *  the column pads. */
export function slatsHeight(size: number): number {
  return 1 + textPx(10, size) + 2 * textPx(16, size) + 10 + SLATS_TALL + textPx(12, size);
}
