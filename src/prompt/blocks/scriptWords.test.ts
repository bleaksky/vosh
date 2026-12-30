import { describe, expect, it } from 'vitest';
import known from '../../../fixtures/prompt/words.json';
import { sayWord } from './scriptText';
import {
  COLORS,
  FORMATS,
  FUNS,
  isColor,
  KEYWORDS,
  LINES,
  LOOKS,
  SAYS,
  STYLES,
} from './scriptWords';
import { valueInfo } from './values';

// The words the Script view knows, held to the ones the backend reads,
// which its own test writes to fixtures/prompt/words.json.

const sorted = (words: readonly string[]) => [...words].sort();

describe('the words of a script', () => {
  it('are the ones the backend reads', () => {
    expect(sorted(KEYWORDS)).toEqual(sorted(known.keywords));
    expect(sorted(Object.keys(FUNS))).toEqual(sorted(known.functions));
    expect(sorted(LOOKS)).toEqual(sorted(known.looks));
    expect(sorted(STYLES)).toEqual(sorted(known.styles));
    expect(sorted(LINES)).toEqual(sorted(known.lines));
    expect(sorted(FORMATS)).toEqual(sorted(known.formats));
    expect(known.colors.filter((word) => !isColor(word))).toEqual([]);
    expect(COLORS.filter((word) => !known.colors.includes(word))).toEqual([]);
  });

  it('each say what they do', () => {
    const words = [
      ...known.keywords,
      ...known.functions,
      ...known.styles,
      ...known.scales,
      ...known.formats,
      'strong',
      'to',
    ];
    expect(words.filter((word) => !sayWord(word))).toEqual([]);
    expect(Object.keys(SAYS).filter((word) => !words.includes(word))).toEqual([]);
  });

  it('offer a function only on a value it changes', () => {
    const on = (name: string, pct = false) =>
      Object.keys(FUNS).filter((word) => FUNS[word].fits(valueInfo(name), pct));
    expect(on('hp')).toContain('of-max');
    expect(on('hp', true)).not.toContain('of-max');
    expect(on('hp', true)).toContain('no-sign');
    expect(on('room')).toEqual(['trunc', 'pad', 'upper', 'cap', 'or']);
    expect(on('wizi')).toEqual(['pad', 'game', 'game-color', 'or']);
    expect(on('nothing_known')).toEqual(['pad', 'or']);
  });
});
