import { describe, expect, it } from 'vitest';
import { markOf } from './marks';

const cell = (left: number, right: number) => String.fromCodePoint(0x100000 + left * 15 + right);

describe('markOf', () => {
  it('reads each tick of a cell, its height and its strength', () => {
    // Left a short tick at level 2, right the tallest at level 4.
    const mark = markOf(cell(2, 14));
    expect(mark?.kind).toBe('ticks');
    if (mark?.kind !== 'ticks') return;
    expect(mark.left).toEqual({ height: 0.45, lit: true, now: false, strength: 0.65 });
    expect(mark.right).toEqual({ height: 0.85, lit: true, now: true, strength: 1 });
  });

  it('draws an unlit tick at a fifth beside a lit one, and whole in an unlit cell', () => {
    const mixed = markOf(cell(14, 5));
    if (mixed?.kind !== 'ticks') throw new Error('ticks');
    expect(mixed.right).toEqual({ height: 0.65, lit: false, now: false, strength: 0.2 });
    const unlit = markOf(cell(0, 5));
    if (unlit?.kind !== 'ticks') throw new Error('ticks');
    expect(unlit.left.strength).toBe(1);
    expect(unlit.right.height).toBe(0.65);
  });

  it('reads the dashes after the tick cells and nothing outside the marks', () => {
    expect(markOf(String.fromCodePoint(0x100000 + 225 + 3))).toEqual({ kind: 'dash', quarters: 3 });
    expect(markOf(String.fromCodePoint(0x100000 + 230))).toBeNull();
    expect(markOf('a')).toBeNull();
  });
});
