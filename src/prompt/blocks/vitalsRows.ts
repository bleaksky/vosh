// Your vitals text as the preview draws it: the rows the panel wraps it
// into, or the one row of the status line, each cell with the unit of
// the script that drew it.

import type { PromptBlocks } from '../../ipc/promptScript';
import {
  fitText,
  linePieces,
  textRows,
  withPieces,
  type PieceCell,
} from '../../panel/vitalsTextFit';

/** One row of the preview: its pieces from left to right, and what sits
 *  at the right edge. */
export interface VitalsRow {
  left: PieceCell[][];
  right: PieceCell[] | null;
}

export interface VitalsRows {
  rows: VitalsRow[];
  /** A row was too long for the panel and goes on to the next line. */
  wraps: boolean;
  /** The most rows it takes at any moment. */
  most: number;
}

/** The rows of `drawn`, for a panel `cols` characters wide, or for the
 *  status line with null. */
export function vitalsRows(
  { prompt, vitals }: Pick<PromptBlocks, 'prompt' | 'vitals'>,
  cols: number | null,
): VitalsRows {
  const live = withPieces(textRows(prompt), prompt.spans);
  if (cols === null) {
    const left = linePieces(live);
    return { rows: left.length > 0 ? [{ left, right: null }] : [], wraps: false, most: 1 };
  }
  const lines = fitText(live, textRows(vitals?.full ?? prompt), cols);
  const heights = (vitals?.moments ?? []).map((moment) => {
    const rows = textRows(moment);
    return fitText(rows, rows, cols).flat().length;
  });
  const rows = lines.flat().map(({ left, right }) => ({ left: [left], right }));
  return {
    rows,
    wraps: lines.some((row) => row.length > 1),
    most: Math.max(1, rows.length, ...heights),
  };
}
