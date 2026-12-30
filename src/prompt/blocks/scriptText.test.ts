import { describe, expect, it } from 'vitest';
import type { Script } from '../../ipc/promptScript';
import {
  lineOf,
  namesOf,
  offersAt,
  scriptRuns,
  stillWriting,
  wordAt,
  type Names,
} from './scriptText';
import { COLORS } from './scriptWords';
import { valueList } from './values';

const NONE: Names = { blocks: new Map(), rules: new Set() };
const MINE: Names = {
  blocks: new Map([
    ['vital', 1],
    ['badge', 0],
  ]),
  rules: new Set(['hurt']),
};
const values = valueList(null);

/** The colored pieces of the text, each as `tone:words`. */
const tones = (source: string, names = NONE) =>
  scriptRuns(source, names, null).map((runs) =>
    runs
      .filter((run) => run.tone && run.tone !== 'brace' && run.text.trim())
      .map((run) => `${run.tone}:${run.text}`)
      .join(' '),
  );

/** The words offered at the `|` in the text. */
const offered = (marked: string, names = NONE) => {
  const at = marked.indexOf('|');
  return offersAt(marked.replace('|', ''), at, names, values);
};
const words = (marked: string, names = NONE) =>
  offered(marked, names)?.list.map((offer) => offer.word) ?? [];

describe('the colors of the script', () => {
  it('tell a value from its functions, its colors and its numbers', () => {
    expect(tones('{hp bar 10} of {"max" gray} {gold red on blue}')).toEqual([
      'name:hp fun:bar number:10 string:"max" fun:gray name:gold fun:red key:on fun:blue',
    ]);
  });

  it('read a test, and a word that is a function outside of one', () => {
    expect(tones('{if hp% < 30 or fight}{else if not tank}{end}{tank or "no"}{name name}')).toEqual(
      [
        'key:if name:hp% number:30 key:or name:fight key:else key:if key:not name:tank key:end ' +
          'name:tank fun:or string:"no" name:name fun:name',
      ],
    );
  });

  it('know the looks no terminal has, unless a block of yours has the name', () => {
    expect(tones('{hp blue to #dda9d8 tint glow strong flash}')).toEqual([
      'name:hp fun:blue fun:to fun:#dda9d8 fun:tint fun:glow fun:strong fun:flash',
    ]);
    const mine = { blocks: new Map([['glow', 1]]), rules: new Set<string>() };
    expect(tones('{hp glow}', mine)).toEqual(['name:hp own:glow']);
  });

  it('know your blocks and rules, above the prompt and in it', () => {
    const source =
      'block vital(v) = {v bar 5}\n{# mine}\n\nrule hurt = hp% < 30 \\\n  or fight\n{hp vital}{if hurt}!{end}\nrule no = hp';
    expect(tones(source, MINE)).toEqual([
      'key:block own:vital name:v fun:bar number:5',
      'note:# mine',
      '',
      'key:rule own:hurt name:hp% number:30',
      'key:or name:fight',
      'name:hp own:vital key:if own:hurt key:end',
      '',
    ]);
  });

  it('leave plain braces and text alone, and stop at the end of a line', () => {
    expect(tones('{{hp}} hp {hp\nmana {mana}')).toEqual(['name:hp', 'name:mana']);
  });

  it('give the whole text back, with the color a word names', () => {
    const source = '{hp #d75f5f}{mana red}\n\n  {move by-fullness} ';
    const runs = scriptRuns(source, NONE, { msg: '', at: 1, len: 2 });
    expect(runs.map((line) => line.map((run) => run.text).join('')).join('\n')).toBe(source);
    expect(runs.flat().filter((run) => run.ink)).toEqual([
      { text: '#d75f5f', tone: 'fun', ink: '#d75f5f' },
      { text: 'red', tone: 'fun', ink: 'red' },
    ]);
    expect(runs.flat().filter((run) => run.bad)).toEqual([{ text: 'hp', tone: 'name', bad: true }]);
  });
});

describe('the word at the cursor', () => {
  it('is the whole word, and says whether a value goes there', () => {
    expect(wordAt('{hp% bar}', 2)).toEqual({ word: 'hp%', value: true });
    expect(wordAt('{hp% bar}', 7)).toEqual({ word: 'bar', value: false });
    expect(wordAt('{if hp% < 3}', 5)).toEqual({ word: 'hp%', value: true });
    expect(wordAt('rule hurt = hp% < 30', 13)).toEqual({ word: 'hp%', value: true });
    expect(wordAt('{aff:armor off}', 6)).toEqual({ word: 'aff:armor', value: true });
  });

  it('is nothing in text, in quotes and in a note', () => {
    expect(wordAt('hp {hp}', 1)).toBeNull();
    expect(wordAt('{"hp bar"}', 4)).toBeNull();
    expect(wordAt('{# hp bar}', 5)).toBeNull();
  });
});

describe('what does not read', () => {
  it('waits while you still write it', () => {
    const open = { msg: 'This { has no }. To show a {, type {{.', at: 4, len: 3 };
    expect(stillWriting(open, 7)).toBe(true);
    expect(stillWriting(open, 2)).toBe(false);
    expect(stillWriting(open, null)).toBe(false);
    expect(stillWriting({ ...open, msg: 'This if has no {end}.' }, 7)).toBe(false);
    expect(lineOf('a\nb\nc', 4)).toBe(3);
  });
});

describe('the words that finish what you type', () => {
  it('start with the language, your blocks and the values', () => {
    expect(words('{|', MINE).slice(0, 6)).toEqual(['if', 'else', 'end', 'right', 'badge', 'hp']);
    expect(words('{man|')).toContain('mana');
    // A label finds its value too.
    expect(words('{health|')[0]).toBe('hp');
    expect(words('{zzz|')).toEqual([]);
    expect(offered('hp|')).toBeNull();
    expect(offered('{"hp|')).toBeNull();
    expect(offered('{# hp|')).toBeNull();
  });

  it('are the functions a value takes, and the looks of a bar after bar', () => {
    expect(words('{hp |}', MINE).slice(0, 3)).toEqual(['vital', 'bar', 'spark']);
    expect(words('{hp bar 10 |}').slice(0, 2)).toEqual(['blocks', 'ticks']);
    expect(words('{hp underline c|}')[0]).toBe('curly');
    expect(words('{hp on r|}')).toEqual(['red']);
    expect(words('{gold b|}')).not.toContain('bar');
    expect(words('{hp glow |}')[0]).toBe('strong');
    expect(words('{hp red |}')[0]).toBe('to');
    expect(words('{hp #d75f5f |}')[0]).toBe('to');
    expect(words('{hp red to |}')).toEqual([...COLORS]);
    expect(words('{hp red to blue |}')[0]).not.toBe('to');
    expect(words('{hp |}')).toEqual(expect.arrayContaining(['tint', 'pill', 'glow', 'flash']));
  });

  it('are values and then signs in a test', () => {
    expect(words('{if |', MINE).slice(0, 4)).toEqual(['not', 'hurt', 'hp', 'hp%']);
    expect(words('{if hp% |')).toEqual(['and', 'or', 'xor', 'is', 'is not', 'has', '<', '>']);
    expect(words('{if hp% < 30 and |')[0]).toBe('not');
    expect(words('rule low = |')[0]).toBe('not');
    expect(words('{else |')).toEqual(['if']);
  });

  it('take the place of what you typed', () => {
    const at = offered('ab {hp th|}');
    expect(at).toMatchObject({ from: 7, to: 9 });
    expect(offered('{aff|')?.list[0]).toMatchObject({ word: 'aff', puts: 'aff:' });
    expect(offered('{en|')?.list[0]).toMatchObject({ word: 'end', puts: 'end}' });
  });
});

describe('a value the game does not send', () => {
  const notSent = (name: string) => name === 'stallion' || name === 'gold';
  const marked = (source: string, names = NONE) =>
    scriptRuns(source, names, null, notSent)
      .flat()
      .filter((run) => run.missing)
      .map((run) => run.text);

  it('has its mark wherever the script reads it', () => {
    expect(marked('stallion {hp} {stallion bar 5}{if hp or stallion%}{"stallion"}{end}')).toEqual([
      'stallion',
      'stallion%',
    ]);
    expect(marked('rule on_horse = stallion\n{hp}')).toEqual(['stallion']);
  });

  it('is not a color or a block of yours with the same name', () => {
    expect(marked('{hp gold}{hp red on gold}')).toEqual([]);
    expect(marked('{hp} {gold}', { ...NONE, blocks: new Map([['gold', 0]]) })).toEqual([]);
  });

  it('says so in the words you can add, and only there', () => {
    const says = (source: string, word: string) =>
      offersAt(source, source.length, NONE, values, notSent)?.list.find((o) => o.word === word)
        ?.says;
    expect(says('{st', 'stallion')).toBe('Stallion, not sent');
    expect(says('{go', 'gold')).toBe('Gold, not sent');
    expect(says('{h', 'hp')).toBe('Health');
    // The color, not the value.
    expect(says('{hp go', 'gold')).toBe('color');
    // What you type finds a value by its label, never by the note.
    expect(
      offersAt('{if not', 7, NONE, values, notSent)?.list.map((o) => o.word) ?? [],
    ).not.toContain('stallion');
  });
});

describe('the names of a script', () => {
  it('are its blocks and its rules', () => {
    const script: Script = {
      defs: [
        { d: 'block', name: 'vital', inputs: ['v'], l: [] },
        { d: 'block', name: 'badge', inputs: [], l: [] },
        { d: 'note', s: 'x' },
        { d: 'rule', name: 'hurt', c: { k: 'has', e: { k: 'name', n: 'hp' } } },
      ],
      l: [],
    };
    expect(namesOf(script)).toEqual(MINE);
    expect(namesOf(null)).toEqual(NONE);
  });
});
