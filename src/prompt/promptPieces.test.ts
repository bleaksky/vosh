import { describe, expect, it } from 'vitest';
import { dockMapper, rawLayout, rawMarks, textMapper } from './promptPieces';

describe('where the marks sit', () => {
  it('places marks on the pinned band by column', () => {
    const mapper = dockMapper({
      left: 16,
      rowsTop: 700,
      first: 1,
      shown: 1,
      cellW: 7.8,
      cellH: 17.5,
    });
    expect(mapper.boxes(1, 1, 4)).toEqual([
      { left: 16 + 7.8, top: 700, width: 31.2, height: 17.5 },
    ]);
    expect(mapper.boxes(0, 0, 4)).toEqual([]);
  });
});

describe('marks on the game own lines', () => {
  const open = { raw_lines: ['[1020/1020hp 800/800mn]'], raw_from: 1 };
  it('marks every line whole while you tell Vosh your prompt (P2)', () => {
    expect(rawMarks(open, null, true)).toEqual([{ row: 0, col: 0, width: 23, warn: false }]);
  });

  it('marks each value the newest read names on a line the row shows (P3)', () => {
    const read = {
      plain: 'Tester: [===|---]\n[1020/1020hp 800/800mn]',
      marks: [
        { line: 0, start: 0, end: 6, warn: false },
        { line: 1, start: 1, end: 5, warn: false },
        { line: 1, start: 13, end: 16, warn: true },
      ],
    };
    expect(rawMarks(open, read, false)).toEqual([
      { row: 0, col: 1, width: 4, warn: false },
      { row: 0, col: 13, width: 3, warn: true },
    ]);
    // A read of another prompt marks nothing.
    expect(rawMarks(open, { ...read, plain: 'x\n[9/9hp 8/8mn]' }, false)).toEqual([]);
    expect(rawMarks(open, null, false)).toEqual([]);
  });
});

describe('the marks on the game own line', () => {
  it('fills each value with the token alone and rings a run Vosh cannot read', () => {
    const grid = { left: 16, top: 38, cellW: 7.8, cellH: 17.5 };
    const region = { gen: 2, row: 38, col: 0, cols: 80, atBottom: true };
    const mapper = textMapper('<1020800 930mv> ', region, grid);
    const marks = rawLayout(
      [
        { row: 0, col: 1, width: 7, warn: true },
        { row: 0, col: 9, width: 3, warn: false },
      ],
      mapper,
    );
    expect(marks.values).toEqual([{ left: 16 + 9 * 7.8, top: 703, width: 3 * 7.8, height: 17.5 }]);
    expect(marks.warn).toEqual([{ left: 16 + 7.8, top: 703, width: 7 * 7.8, height: 17.5 }]);
  });
});
