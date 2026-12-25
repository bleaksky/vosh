import { describe, expect, it } from 'vitest';
import type { Script, ScriptUnit } from '../../ipc/promptScript';
import { piecesOf, previewText } from './previewText';

// A character 7.8 px wide at the card's 13 px.
const CELL = 7.8;

describe('the text of the preview', () => {
  it('is 14 px with room, and gets smaller for a longer prompt', () => {
    expect(previewText(936, 40, CELL)).toMatchObject({ size: 14, cols: 111 });
    const long = previewText(936, 120, CELL);
    expect(long.size).toBe(13);
    expect(long.cols).toBeGreaterThanOrEqual(120);
  });

  it('stops at 11 px, where the prompt scrolls', () => {
    const { size, cols } = previewText(500, 200, CELL);
    expect(size).toBe(11);
    expect(cols).toBeLessThan(200);
  });

  it('always has room for what it needs above 11 px', () => {
    for (let needs = 1; needs < 200; needs += 1) {
      const { size, cols } = previewText(936, needs, CELL);
      if (size > 11) expect(cols, `${needs}`).toBeGreaterThanOrEqual(needs);
    }
  });

  it('has a size before there is a prompt or a window', () => {
    expect(previewText(0, 0, CELL)).toMatchObject({ size: 14, cols: 1 });
    expect(previewText(0, 50, CELL).size).toBe(11);
  });
});

describe('the parts of the blocks you pick', () => {
  const val = (n: string): ScriptUnit => ({ t: 'val', e: { k: 'name', n }, fns: [], st: {} });
  // hp, the if, tank, its bar, the if in the if, foe, mana.
  const script: Script = {
    l: [
      val('hp'),
      {
        t: 'if',
        arms: [
          {
            c: { k: 'has', e: { k: 'name', n: 'tank' } },
            l: [
              val('tank'),
              val('tank_hp'),
              {
                t: 'if',
                arms: [{ c: { k: 'has', e: { k: 'name', n: 'foe' } }, l: [val('foe')] }],
              },
            ],
          },
        ],
      },
      val('mana'),
    ],
  };
  const pieces = (path: [number, number][], a: number, b: number) => [
    ...piecesOf(script, { path, a, b }),
  ];

  it('are the ones a piece of the drawing names', () => {
    expect(pieces([], 0, 1)).toEqual([0]);
    expect(pieces([[1, 0]], 1, 2)).toEqual([3]);
    expect(pieces([], 2, 3)).toEqual([6]);
    expect(piecesOf(script, null).size).toBe(0);
  });

  it('are all of them inside a group', () => {
    expect(pieces([], 1, 2)).toEqual([1, 2, 3, 4, 5]);
    expect(pieces([[1, 0]], 2, 3)).toEqual([4, 5]);
    expect(pieces([], 1, 3)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
