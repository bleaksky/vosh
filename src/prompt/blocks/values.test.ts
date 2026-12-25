import { describe, expect, it } from 'vitest';
import catalog from '../../../fixtures/prompt/values.json';
import type { PromptState } from '../../ipc/prompt';
import {
  answerReads,
  firstName,
  grouped,
  valueInfo,
  valueList,
  withAsked,
  type ValueType,
} from './values';

// What the editor offers, held to the catalog of the backend, which its
// own test writes to fixtures/prompt/values.json.

const TYPES: Partial<Record<string, ValueType>> = {
  gauge: 'gauge',
  remaining: 'gauge',
  pct: 'share',
  tank_pct: 'share',
  member: 'share',
  flag: 'flag',
  count: 'count',
  change: 'change',
  num: 'num',
  level: 'num',
  seconds: 'num',
};

describe('the list of values', () => {
  const list = valueList(null);

  it('offers each value the backend knows, by its type', () => {
    const differ = Object.entries(catalog).flatMap(([name, { kind, param }]) => {
      const info = valueInfo(name);
      if (!info) return [`${name} is missing`];
      const type = TYPES[kind] ?? 'text';
      return info.type === type && !!info.ask === param
        ? []
        : [`${name} is ${kind}, ${param ? 'asks' : 'asks nothing'}, not ${info.type}`];
    });
    expect(differ).toEqual([]);
  });

  it('offers none the backend does not know', () => {
    const known = new Set(Object.keys(catalog));
    expect(list.map((info) => info.name.split(':')[0]).filter((name) => !known.has(name))).toEqual(
      [],
    );
    expect(new Set(list.map(firstName)).size).toBe(list.length);
  });

  it('adds what your scripts set, once', () => {
    const field = { name: 'worry', label: '', group: 'scripts', param: false };
    const state = { catalog: [field, { ...field, name: 'hp' }] } as unknown as PromptState;
    const more = valueList(state);
    expect(more.length).toBe(list.length + 1);
    expect(grouped(more).at(-1)).toEqual([
      'From your scripts',
      [{ name: 'worry', label: 'worry', group: 'From your scripts', type: 'text' }],
    ]);
  });
});

describe('a value that asks for a name', () => {
  it('starts with one, and takes another a script can write', () => {
    const aff = valueInfo('aff:haste');
    expect(aff && firstName(aff)).toBe('aff:armor');
    expect(withAsked('aff:haste', 'shield')).toBe('aff:shield');
    expect([answerReads('Char.Vitals.hp'), answerReads('two words'), answerReads('')]).toEqual([
      true,
      false,
      false,
    ]);
    expect(valueInfo('hp:x')).toBeUndefined();
  });
});
