import { textPx } from './paneTextSize';

// The pieces of Ticks and Dashes, kept pure for the unit tests. Ticks
// stand 2 px wide and 2 px apart across the mark, brighter toward your
// value, taller at each quarter and tallest at your value. Dashes are
// 18 segments 2 px apart, and the last lit one fills part of the way.
// The status line and the gallery draw them from the same pieces.

/** A tick's width and the space after it. */
export const TICK_WIDTH = 2;
export const TICK_GAP = 2;

/** The fewest ticks a mark draws, however narrow. */
export const TICK_MIN = 8;

/** How many ticks fit a mark `width` px wide, at least TICK_MIN. */
export function tickCount(width: number): number {
  return Math.max(TICK_MIN, Math.floor((width + TICK_GAP) / (TICK_WIDTH + TICK_GAP)));
}

/** One tick as it draws. `alpha` is its strength while lit, which rises
 *  toward your value. */
export interface Tick {
  state: 'lit' | 'gone' | 'unlit';
  /** It starts a quarter, a half or three quarters, so it stands taller. */
  quarter: boolean;
  /** It stands at your value, the tallest, with a glow. */
  now: boolean;
  alpha: number;
}

/** The weakest a lit tick draws, at the left end. */
const TICK_FLOOR = 0.3;

/** The ticks of a mark `count` long for a vital at `fill` percent, with
 *  the part a hit took pale up to `ghost` percent. A vital above 0
 *  always lights its first tick, and one the game hides lights none. */
export function tickMarks(fill: number | null, ghost: number | null, count: number): Tick[] {
  const lit = fill === null ? 0 : fill <= 0 ? 0 : Math.max(1, Math.round((fill * count) / 100));
  const upTo = ghost === null ? lit : Math.min(count, Math.round((ghost * count) / 100));
  const quarters = new Set([1, 2, 3].map((q) => Math.round((q * count) / 4)));
  return Array.from({ length: count }, (_, i) => {
    const state = i < lit ? 'lit' : i < upTo ? 'gone' : 'unlit';
    return {
      state,
      quarter: quarters.has(i),
      now: i === lit - 1,
      alpha: state === 'lit' ? TICK_FLOOR + (1 - TICK_FLOOR) * ((i + 1) / lit) : 1,
    };
  });
}

/** How many dashes a mark draws, and your opponent's across the footer. */
export const DASHES = 18;
export const FOE_DASHES = 36;

/** One dash as it draws: how much of it is lit, from 0 to 1, and
 *  whether a hit took it, which draws it pale. */
export interface Dash {
  fill: number;
  gone: boolean;
}

/** The dashes of a mark `count` long for a vital at `fill` percent,
 *  the part a hit took pale up to `ghost` percent. The last lit dash
 *  fills part of the way, so the bar moves with each point. */
export function dashMarks(fill: number | null, ghost: number | null, count: number): Dash[] {
  const at = fill === null ? 0 : (Math.max(0, Math.min(100, fill)) * count) / 100;
  const upTo = ghost === null ? at : (Math.max(0, Math.min(100, ghost)) * count) / 100;
  return Array.from({ length: count }, (_, i) => {
    const part = Math.max(0, Math.min(1, at - i));
    return { fill: Math.round(part * 100) / 100, gone: part === 0 && i < upTo };
  });
}

/** The height of a Ticks or Dashes mark, which sits under its label and
 *  value. */
export const TICKS_MARK = 12;
export const DASHES_MARK = 8;

/** The footer's height for `rows` rows of Ticks or Dashes, the 1 px line
 *  on top included: each row its text line and the mark 4 under it,
 *  between the footer's pads, as panel.css draws them. It holds this
 *  while it waits for your vitals. */
export function ticksHeight(size: number, rows: number, mark: number): number {
  const row = 2 * textPx(4, size) + textPx(16, size) + 4 + mark;
  return 1 + textPx(8, size) + rows * row + textPx(11, size);
}
