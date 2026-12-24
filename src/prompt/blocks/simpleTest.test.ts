import { describe, expect, it } from 'vitest';
import type { ScriptTest } from '../../ipc/promptScript';
import { simpleTest, withOp, withValue, type NameExpr } from './simpleTest';

const hp: NameExpr = { k: 'name', n: 'hp', pct: true };
const tank: NameExpr = { k: 'name', n: 'tank' };
const low: ScriptTest = { k: 'cmp', o: '<', a: hp, b: { k: 'num', v: 30 } };

const simple = (c: ScriptTest) => {
  const now = simpleTest(c);
  if (!now) throw new Error('no fields for it');
  return now;
};

describe('a test on one value', () => {
  it('has fields when it compares with a number or words', () => {
    expect(simpleTest({ k: 'has', e: tank })).toEqual({ op: 'has', e: tank });
    expect(simpleTest({ k: 'not', c: { k: 'has', e: tank } })).toEqual({ op: 'empty', e: tank });
    expect(simple(low)).toMatchObject({ op: '<', e: hp });
    expect(simpleTest({ ...low, b: tank })).toBeNull();
    expect(simpleTest({ k: 'not', c: low })).toBeNull();
  });

  it('keeps how it tests with another value, unless that is on or off', () => {
    expect(withValue(low, tank, false)).toEqual({ ...low, a: tank });
    expect(withValue(low, { k: 'name', n: 'fight' }, true)).toEqual({
      k: 'has',
      e: { k: 'name', n: 'fight' },
    });
    expect(withValue({ k: 'not', c: { k: 'has', e: hp } }, tank, false)).toEqual({
      k: 'not',
      c: { k: 'has', e: tank },
    });
  });

  it('starts with 30 for a number and with what the value says for words', () => {
    const now = simple({ k: 'has', e: tank });
    expect(withOp(now, '<', 'Wystan')).toEqual({
      k: 'cmp',
      o: '<',
      a: tank,
      b: { k: 'num', v: 30 },
    });
    const said = withOp(now, 'contains', 'Wystan');
    expect(said).toEqual({ k: 'cmp', o: 'has', a: tank, b: { k: 'str', s: 'Wystan' } });
    // Words stay for another test on words, and make way for a number.
    expect(withOp(simple(said), 'is not', 'Merran')).toMatchObject({
      b: { k: 'str', s: 'Wystan' },
    });
    expect(withOp(simple(said), '>', '')).toMatchObject({ b: { k: 'num', v: 30 } });
    expect(withOp(simple(said), 'empty', '')).toEqual({ k: 'not', c: { k: 'has', e: tank } });
  });
});
