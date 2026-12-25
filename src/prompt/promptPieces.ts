// Where the prompt card's marks sit on the game's own lines while it
// reads your codes. Pure, so the components stay about layout.

import { textCells } from '../terminal/sgrCells';
import { layoutPrompt, type RegionOnScreen } from './promptPointer';

/** A box in client px. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The terminal's cell grid in client px. */
export interface Grid {
  left: number;
  top: number;
  cellW: number;
  cellH: number;
}

/** Where cells of a drawn prompt land on screen. Rows and columns count
 *  as the spans count them, the row from `%nl` and the cell in it before
 *  any wrap. */
export interface CellMapper {
  /** The boxes cells `col` to `col + width` of row `row` cover, one per
   *  screen row they land on. */
  boxes: (row: number, col: number, width: number) => Box[];
}

/** The mapper for the open row in the text: each row laid out from the
 *  region's start at the renderer's width, as the renderers wrap it. */
export function textMapper(plain: string, region: RegionOnScreen, grid: Grid): CellMapper {
  const layout = layoutPrompt(plain, region.col, region.cols);
  const top = (row: number) => grid.top + (region.row + row) * grid.cellH;
  const left = (col: number) => grid.left + col * grid.cellW;
  return {
    boxes(row, col, width) {
      const runs = new Map<number, { from: number; to: number }>();
      for (const p of layout[row] ?? []) {
        if (p.width === 0 || p.cell < col || p.cell >= col + width) continue;
        const run = runs.get(p.row);
        if (run) {
          run.from = Math.min(run.from, p.col);
          run.to = Math.max(run.to, p.col + p.width);
        } else {
          runs.set(p.row, { from: p.col, to: p.col + p.width });
        }
      }
      return [...runs.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([screenRow, run]) => ({
          left: left(run.from),
          top: top(screenRow),
          width: (run.to - run.from) * grid.cellW,
          height: grid.cellH,
        }));
    },
  };
}

/** The mapper for the pinned band: it never wraps, and puts each cell at
 *  its column from the text's left edge. `rowsTop` is the top of the
 *  band's first shown row and `first` the row of the prompt it shows
 *  first. */
export function dockMapper(input: {
  left: number;
  rowsTop: number;
  first: number;
  shown: number;
  cellW: number;
  cellH: number;
}): CellMapper {
  const { left, rowsTop, first, shown, cellW, cellH } = input;
  return {
    boxes(row, col, width) {
      if (row < first || row >= first + shown || width <= 0) return [];
      const top = rowsTop + (row - first) * cellH;
      return [{ left: left + col * cellW, top, width: width * cellW, height: cellH }];
    },
  };
}

/** The marks the card draws over your prompt. */
export interface MarkLayout {
  /** Each value Vosh reads on the game's own line, or the whole line:
   *  the accent tint alone. */
  values: Box[];
  /** Parts Vosh cannot read: a 1 px warn ring. */
  warn: Box[];
}

/** A run of cells on the game's own lines the open row shows while the
 *  card reads your codes: its row among those lines, its cells, and
 *  whether it carries the warn ring. */
export interface RawMark {
  row: number;
  col: number;
  width: number;
  warn: boolean;
}

/** The marks on the game's own lines: every line whole
 *  while you tell Vosh your prompt, else each value the newest read
 *  marks, on a line the row shows. A read whose lines differ from what
 *  the row shows marks nothing. Its marks count characters. */
export function rawMarks(
  open: { raw_lines: readonly string[]; raw_from: number },
  read: {
    plain: string;
    marks: readonly { line: number; start: number; end: number; warn: boolean }[];
  } | null,
  whole: boolean,
): RawMark[] {
  if (whole) {
    return open.raw_lines
      .map((line, row) => ({ row, col: 0, width: textCells(line), warn: false }))
      .filter((m) => m.width > 0);
  }
  if (!read) return [];
  const lines = read.plain.split('\n');
  const out: RawMark[] = [];
  for (const mark of read.marks) {
    const row = mark.line - open.raw_from;
    const line = lines[mark.line];
    if (line === undefined || open.raw_lines[row] !== line) continue;
    const chars = Array.from(line);
    const col = textCells(chars.slice(0, mark.start).join(''));
    const width = textCells(chars.slice(mark.start, mark.end).join(''));
    if (width > 0) out.push({ row, col, width, warn: mark.warn });
  }
  return out;
}

/** The marks on the game's own line through `mapper`: each value in the
 *  accent tint alone, and a run Vosh cannot read in the warn ring. */
export function rawLayout(raw: readonly RawMark[], mapper: CellMapper): MarkLayout {
  const boxes = (warn: boolean) =>
    raw.filter((m) => m.warn === warn).flatMap((m) => mapper.boxes(m.row, m.col, m.width));
  return { values: boxes(false), warn: boxes(true) };
}
