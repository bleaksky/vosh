// How the preview at the top of Edit the prompt fits and marks your
// prompt.

import type { Script } from '../../ipc/promptScript';
import { CARD_MONO_PX } from '../../lib/useCellWidth';
import { holds, eachUnit, type Range } from './tree';

/** The size of the text in px: as large as fits, down to a size you can
 *  still read. */
const TEXT = { most: 14, least: 11 };

export interface PreviewText {
  size: number;
  /** The width of a character at that size. */
  cell: number;
  /** The columns the preview has room for. */
  cols: number;
}

/** The text of a prompt that needs `needs` columns in `room` px, in a
 *  face with characters `cellWidth` px wide at the card's size. */
export function previewText(room: number, needs: number, cellWidth: number): PreviewText {
  const each = cellWidth / CARD_MONO_PX;
  const fits = needs > 0 ? Math.floor((room / needs / each) * 4) / 4 : TEXT.most;
  const size = Math.max(TEXT.least, Math.min(TEXT.most, fits));
  const cell = size * each;
  return { size, cell, cols: Math.max(1, Math.floor(room / cell + 1e-6)) };
}

/** The units of a selection and the ones inside them, each by its count,
 *  which is what a piece of the drawing names. */
export function piecesOf(script: Script, sel: Range | null): ReadonlySet<number> {
  const found = new Set<number>();
  if (!sel) return found;
  eachUnit(script, (_unit, path, i, count) => {
    if (holds(sel, path, i)) found.add(count);
  });
  return found;
}
