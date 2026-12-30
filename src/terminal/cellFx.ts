import type { Cell, CellColor } from './sgrCells';

// The looks no terminal has: a glow, a tint, round ends, a flash and a
// gradient. The prompt engine sends them for the pinned prompt and your
// vitals text as SGR codes no terminal uses, 7717 to 7720, which
// crates/prompt/src/render/fx.rs describes. A cell carries the look of its
// piece, and bandCells.ts turns it into colors.

export interface CellFx {
  /** Tells one piece from the next, and stays the same from one drawing
   *  to the next. */
  id: number;
  /** Stands for the value the piece draws. A change of it flashes. */
  value: number;
  glow: 'soft' | 'strong' | null;
  tint: boolean;
  pill: boolean;
  flash: boolean;
  /** It flashes as it first shows too. */
  fresh: boolean;
  /** The color a gradient of the text or of the background runs to, null
   *  for the terminal's text. */
  fgTo?: CellColor | null;
  bgTo?: CellColor | null;
  /** The color of a bar, whose cells draw in more than one. */
  ink?: CellColor | null;
}

const GLOW = 1;
const STRONG = 2;
const TINT = 4;
const PILL = 8;
const FLASH = 16;
const FRESH = 32;

/** The look `7717:flags:id:value` starts, or none for a bare `7717`. */
export function startFx([flags = 0, id = 0, value = 0]: readonly number[]): CellFx | undefined {
  if (id === 0) return undefined;
  return {
    id,
    value,
    glow: flags & GLOW ? (flags & STRONG ? 'strong' : 'soft') : null,
    tint: (flags & TINT) !== 0,
    pill: (flags & PILL) !== 0,
    flash: (flags & FLASH) !== 0,
    fresh: (flags & FRESH) !== 0,
  };
}

/** Where each piece with a look starts on a row, and the columns it
 *  takes, for its gradient and its round ends. */
export function fxPieces(row: readonly Cell[]): Map<number, { start: number; cols: number }> {
  const pieces = new Map<number, { start: number; cols: number }>();
  let before: number | undefined;
  row.forEach(({ attrs: { fx } }, col) => {
    if (fx && fx.id === before) pieces.get(fx.id)!.cols += 1;
    else if (fx) pieces.set(fx.id, { start: col, cols: 1 });
    before = fx?.id;
  });
  return pieces;
}

/** How long a flash takes, which cellFx.css spells out too. */
const FLASH_MS = 900;

/** When each piece that flashes now started to. */
export type Flashes = ReadonlyMap<number, number>;

/** What the last drawing showed. */
export interface Seen {
  values: ReadonlyMap<number, number>;
  lit: Flashes;
}

const NONE: Flashes = new Map();

/** What the drawing `rows` shows after `before`, at the time `now`. A
 *  piece lights up when its value changes, and with `fresh`, or `all`, as
 *  it first shows too. The first drawing of all lights nothing. */
export function nextSeen(
  before: Seen | null,
  rows: Iterable<readonly Cell[]>,
  now: number,
  all: boolean,
): Seen {
  const values = new Map<number, number>();
  const lit = new Map<number, number>();
  for (const row of rows) {
    let last: CellFx | undefined;
    for (const { attrs } of row) {
      const { fx } = attrs;
      if (!fx?.flash || fx === last) continue;
      last = fx;
      values.set(fx.id, fx.value);
      const was = before?.values.get(fx.id);
      const since = before?.lit.get(fx.id);
      if (before && (was === undefined ? fx.fresh || all : was !== fx.value)) lit.set(fx.id, now);
      else if (since !== undefined && now - since < FLASH_MS) lit.set(fx.id, since);
    }
  }
  return { values, lit: lit.size > 0 ? lit : NONE };
}
