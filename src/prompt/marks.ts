// The cells of a `ticks` or `dashes` prompt bar, read back from their
// characters in the second private use plane, as crates/prompt/src/marks.rs
// writes them. A tick cell holds two ticks, each a height and a level:
// 0 for unlit, or 1 to 4 for lit, brighter toward your value. The pinned
// prompt draws each tick from this as its own element, as the panel's
// Ticks do.

const FIRST = 0x100000;
/** The states one tick takes, three heights by five levels. */
const STATES = 15;
const DASH_FIRST = FIRST + STATES * STATES;
const LAST = DASH_FIRST + 4;

/** A tick's height as a share of the font size: short, at a quarter of
 *  the bar, and the tallest at your value. */
const HEIGHTS = [0.45, 0.65, 0.85] as const;

export interface BandTick {
  /** Its height as a share of the font size. */
  height: number;
  lit: boolean;
  /** The tallest tick, at your value. */
  now: boolean;
  /** How strongly it draws in its cell's color, as the Mac renderer
   *  draws it: lit ticks from 0.475 to full toward your value. */
  strength: number;
}

export type BandMark =
  | { kind: 'ticks'; left: BandTick; right: BandTick }
  | { kind: 'dash'; quarters: number };

function tickOf(state: number, otherLit: boolean): BandTick {
  const height = Math.min(2, Math.floor(state / 5));
  const level = state % 5;
  const lit = level > 0;
  return {
    height: HEIGHTS[height],
    lit,
    now: lit && height === 2,
    strength: lit ? Math.round((0.3 + (0.7 * level) / 4) * 1000) / 1000 : otherLit ? 0.2 : 1,
  };
}

/** What the character `ch` draws, or null for one that is not a mark. */
export function markOf(ch: string): BandMark | null {
  const n = ch.codePointAt(0);
  if (n === undefined || n < FIRST || n > LAST) return null;
  if (n >= DASH_FIRST) return { kind: 'dash', quarters: n - DASH_FIRST };
  const at = n - FIRST;
  const [l, r] = [Math.floor(at / STATES), at % STATES];
  return {
    kind: 'ticks',
    left: tickOf(l, r % 5 > 0),
    right: tickOf(r, l % 5 > 0),
  };
}
