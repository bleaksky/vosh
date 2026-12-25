import { describe, expect, it } from 'vitest';
import type { PromptBlock, ScriptPaint, ScriptUnit } from '../../ipc/promptScript';
import { NOTHING, unitDrawn, unitsDrawn } from './drawing';

const val = (n: string, st: ScriptPaint = {}, width?: number): ScriptUnit => ({
  t: 'val',
  e: { k: 'name', n },
  fns: width ? [{ n: 'bar', args: [width] } as never] : [],
  st,
});
const drew = (ansi: string): PromptBlock => ({ ansi, off: false });

describe('the drawing of a unit', () => {
  const drawn = unitsDrawn([val('hp'), val('hp', {}, 10)], [drew('850'), drew('█████')]);

  it('is the one of the same unit, wherever it sits now', () => {
    expect(unitDrawn(drawn, val('hp', {}, 10), 0).ansi).toBe('█████');
    expect(unitDrawn(drawn, val('hp'), -1).ansi).toBe('850');
  });

  it('stays through a new color or width, until the next one comes', () => {
    expect(unitDrawn(drawn, val('hp', { fg: '#ff8800' }), 0).ansi).toBe('850');
    expect(unitDrawn(drawn, val('hp', {}, 11), 1).ansi).toBe('█████');
  });

  it('never stands in for another value', () => {
    expect(unitDrawn(drawn, val('mana'), 0)).toBe(NOTHING);
    expect(unitDrawn(drawn, val('hp', { bold: true }), 5)).toBe(NOTHING);
  });
});
