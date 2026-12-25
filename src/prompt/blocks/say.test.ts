import { describe, expect, it } from 'vitest';
import type { ScriptExpr, ScriptTest, ScriptValue } from '../../ipc/promptScript';
import { codeTest, nameOf, sayTest, sayUnit, sayWhen } from './say';

const name = (n: string, pct = false): ScriptExpr => ({ k: 'name', n, ...(pct && { pct }) });
const has = (n: string): ScriptTest => ({ k: 'has', e: name(n) });
const low: ScriptTest = { k: 'cmp', o: '<', a: name('hp', true), b: { k: 'num', v: 30 } };

describe('a test in words', () => {
  it('says what it asks', () => {
    expect(sayTest(has('tank'))).toBe('Tank has a value');
    expect(sayTest({ k: 'not', c: has('tank') })).toBe('Tank is empty');
    expect(sayTest(low)).toBe('Health % is under 30');
    expect(sayTest({ k: 'not', c: low })).toBe('not (Health % is under 30)');
  });

  it('says a fight and a rule of yours in their own words', () => {
    expect(sayWhen(has('fight'))).toBe('in a fight');
    expect(sayWhen({ k: 'not', c: has('fight') })).toBe('out of a fight');
    expect(sayWhen(has('worried'))).toBe('when worried');
  });

  it('puts a group inside another in brackets', () => {
    const c: ScriptTest = { k: 'and', l: [has('tank'), { k: 'or', l: [low, has('fight')] }] };
    expect(sayTest(c)).toBe('Tank has a value and (Health % is under 30 or in a fight)');
    expect(sayTest({ k: 'xor', l: [low, has('tank')] })).toBe(
      'just one of Health % is under 30, Tank has a value',
    );
  });
});

describe('a test as the script writes it', () => {
  it('keeps the brackets a reader needs', () => {
    const c: ScriptTest = {
      k: 'or',
      l: [
        { k: 'and', l: [low, has('tank')] },
        { k: 'not', c: { k: 'xor', l: [low, has('pos')] } },
      ],
    };
    expect(codeTest(c)).toBe('(hp% < 30 and tank) or not (hp% < 30 xor pos)');
  });

  it('quotes words', () => {
    const c: ScriptTest = { k: 'cmp', o: 'has', a: name('room'), b: { k: 'str', s: 'a "b" \\' } };
    expect(codeTest(c)).toBe('room has "a \\"b\\" \\\\"');
  });
});

describe('the name of a block', () => {
  it('is your block, the value, what it asks for, or the sum', () => {
    const val = (e: ScriptExpr): ScriptValue => ({ t: 'val', e, fns: [], st: {} });
    expect(nameOf(val(name('opponent_hp')))).toBe('Opponent health');
    expect(nameOf(val(name('aff:haste')))).toBe('Affect haste');
    expect(nameOf(val(name('coins')))).toBe('coins');
    expect(nameOf({ ...val(name('hp')), fns: [{ n: 'block', name: 'vital', args: [] }] })).toBe(
      'vital',
    );
    expect(nameOf(val({ k: 'math', o: '-', a: name('maxhp'), b: name('hp') }))).toBe(
      'Max health - Health',
    );
  });

  it('has words for a group you drag, and none for a value that draws', () => {
    expect(sayUnit({ t: 'if', arms: [{ c: has('tank'), l: [] }] })).toBe('if Tank has a value');
    expect(sayUnit({ t: 'val', e: name('hp'), fns: [], st: {} })).toBeNull();
  });
});
