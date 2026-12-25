import { describe, expect, it } from 'vitest';
import type { PromptRendered, PromptSpan } from '../../ipc/promptDesign';
import type { PieceCell } from '../../panel/vitalsTextFit';
import { vitalsRows } from './vitalsRows';

const span = (piece: number, row: number, col: number, width: number, push = false): PromptSpan => {
  const plain = { kind: 'default' } as const;
  const look = { fg: plain, bg: plain, bold: false, italic: false, underline: false };
  return { piece, row, col, width, ...look, ...(push ? { push } : {}) };
};
const drawn = (plain: string, spans: PromptSpan[] = []): PromptRendered => ({
  ansi: plain.replaceAll('\n', '\r\n'),
  plain,
  rows: plain ? plain.split('\n').length : 0,
  spans,
});
const say = (cells: PieceCell[] | null) => cells?.map((cell) => cell.ch).join('');

// Your opponent and its health at the right edge, then your vitals.
const FIGHT = drawn('a guard    54%\n612hp 540mn 231mv', [
  span(1, 0, 0, 7),
  span(2, 0, 7, 4, true),
  span(3, 0, 11, 3),
  span(4, 1, 0, 5),
]);
const FULL = drawn('a guard   100%\n900hp 820mn 250mv', [span(2, 0, 7, 3, true)]);
const CALM = drawn('900hp 820mn 250mv');

describe('the rows of the preview', () => {
  it('end where the panel ends them, with the push at the right edge', () => {
    const room = { full: FULL, moments: [CALM, FULL] };
    const wide = vitalsRows({ prompt: FIGHT, vitals: room }, 20);
    expect(wide.rows.map((row) => [row.left.map(say), say(row.right)])).toEqual([
      [['a guard'], '54%'],
      [['612hp 540mn 231mv'], undefined],
    ]);
    expect(wide).toMatchObject({ wraps: false, most: 2 });
    const narrow = vitalsRows({ prompt: FIGHT, vitals: room }, 12);
    expect(narrow.rows.map((row) => row.left.map(say).join())).toEqual([
      'a guard',
      '612hp 540mn',
      '231mv',
    ]);
    expect(narrow).toMatchObject({ wraps: true, most: 3 });
  });

  it('keep room for the moment that takes the most, so nothing jumps', () => {
    const room = { full: CALM, moments: [CALM, FULL] };
    expect(vitalsRows({ prompt: CALM, vitals: room }, 20)).toMatchObject({ most: 2 });
    expect(vitalsRows({ prompt: CALM, vitals: room }, 12)).toMatchObject({ most: 3 });
  });

  it('are one row in the status line, each piece with the unit that drew it', () => {
    const { rows, most } = vitalsRows({ prompt: FIGHT }, null);
    expect(rows).toHaveLength(1);
    expect(rows[0].left.map(say)).toEqual(['a guard', '54%', '612hp 540mn 231mv']);
    expect(rows[0].left.map((cells) => cells[0].piece)).toEqual([1, 3, 4]);
    expect(most).toBe(1);
    expect(vitalsRows({ prompt: drawn('') }, null).rows).toEqual([]);
  });
});
