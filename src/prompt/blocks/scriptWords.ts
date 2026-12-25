// The words of the script as the Script view explains and offers them.
// `crates/prompt/src/script/words.rs` holds the same words, and a test
// on each side compares its list with `fixtures/prompt/words.json`.

import type { ValueInfo, ValueType } from './values';

/** The nine colors the swatches show, which the list offers. */
export const COLORS = [
  'red',
  'orange',
  'gold',
  'green',
  'cyan',
  'blue',
  'purple',
  'gray',
  'white',
] as const;

export const STYLES = ['bold', 'italic', 'underline', 'strike', 'blink', 'dim', 'reverse'] as const;

export const LINES = ['double', 'curly', 'dotted', 'dashed'] as const;

export const LOOKS = [
  'blocks',
  'ticks',
  'dashes',
  'braille',
  'slats',
  'line',
  'smooth',
  'shade',
  'medium',
  'braille-thick',
] as const;

/** The words of the language, which no value has. */
export const KEYWORDS = [
  'if',
  'else',
  'end',
  'right',
  'new-line',
  'block',
  'rule',
  'and',
  'or',
  'xor',
  'not',
  'is',
  'has',
  'on',
] as const;

/** What each word does, to read after the word, as in "bar draws it as a
 *  bar". */
export const SAYS: Readonly<Record<string, string>> = {
  if: 'draws what follows only while the test is true',
  else: 'draws what follows when the test is not true',
  end: 'ends the if',
  right: 'pushes the rest to the right edge',
  'new-line': 'starts a new line',
  block: 'names a block you save',
  rule: 'names a test of yours',
  and: 'both tests must be true',
  or: 'at least one test must be true',
  xor: 'just one test must be true',
  not: 'turns a test around',
  is: 'compares two values',
  has: 'looks for words inside a value',
  on: 'sets the background color',
  'by-fullness': 'colors it by how full it is, in five steps',
  'by-tenths': 'colors it by how full it is, in ten steps',
  'by-game': 'colors it as the game does',
};

interface FunInfo {
  /** What it does, to read after the word. */
  says: string;
  /** Whether it changes what a value draws, or with `pct` what the
   *  percent of one draws. */
  fits: (info: ValueInfo | undefined, pct: boolean) => boolean;
}

const types =
  (...some: ValueType[]) =>
  (info: ValueInfo | undefined) =>
    info !== undefined && some.includes(info.type);
const names =
  (...some: string[]) =>
  (info: ValueInfo | undefined) =>
    info !== undefined && some.includes(info.name);
const any = () => true;
/** A number to shorten or to put commas in. */
const big = (info: ValueInfo | undefined, pct: boolean) =>
  !pct && info !== undefined && !info.game && ['num', 'gauge'].includes(info.type);
/** A value with a most, `hp` and not `hp%`. */
const most = (info: ValueInfo | undefined, pct: boolean) => !pct && info?.type === 'gauge';
/** Something that is on or off, such as an affect. */
const switched = (info: ValueInfo | undefined) => info?.type === 'flag' || info?.name === 'aff';

/** The functions, in the order the list offers them. */
export const FUNS: Readonly<Record<string, FunInfo>> = {
  bar: { says: 'draws it as a bar', fits: types('gauge', 'share') },
  spark: {
    says: 'draws the last minute as a small chart',
    fits: names('hp', 'mana', 'move'),
  },
  inset: { says: 'draws the numbers on a filled strip', fits: types('gauge', 'share') },
  classic: { says: 'draws percent, line and numbers', fits: types('gauge', 'share') },
  numbers: {
    says: 'sets the color of the numbers in an inset bar',
    fits: types('gauge', 'share'),
  },
  'of-max': { says: 'adds the most you can have, 850/900', fits: most },
  max: { says: 'shows only the most you can have, 900', fits: most },
  short: {
    says: 'shortens a number, 75k',
    fits: (info, pct) => big(info, pct) || info?.name === 'pos',
  },
  thousands: { says: 'shortens to one decimal, 75.2K', fits: big },
  grouped: { says: 'puts commas in a number, 75,210', fits: big },
  rounded: {
    says: 'rounds the percent, where the game cuts it',
    fits: (info, pct) => pct && info?.type === 'gauge',
  },
  'no-sign': {
    says: 'leaves the % out',
    fits: (info, pct) => pct || info?.type === 'share',
  },
  trunc: { says: 'cuts it to that many characters', fits: types('text') },
  pad: { says: 'pads it to a fixed width, so nothing after it moves', fits: any },
  upper: { says: 'writes it in capitals', fits: types('text') },
  cap: { says: 'writes the first letter as a capital', fits: types('text') },
  names: { says: 'lists the names, not the count', fits: types('count') },
  seconds: { says: 'adds the seconds', fits: (info) => info?.secs === true },
  full: { says: 'writes the whole date, 2026-12-24', fits: names('date') },
  unit: { says: 'adds the unit, 14s', fits: names('tick', 'temp') },
  since: { says: 'counts up from the last tick', fits: names('tick') },
  word: { says: 'writes it as a word', fits: names('hour', 'moon1', 'moon2', 'moon3') },
  ampm: { says: 'writes the hour as 3PM', fits: names('hour') },
  name: {
    says: 'shows the name',
    fits: names('group_low', 'moon1', 'moon2', 'moon3', 'member_hp', 'member_mana', 'member_move'),
  },
  icon: { says: 'draws the moon as a picture', fits: names('moon1', 'moon2', 'moon3') },
  label: { says: 'shows its label while it is on', fits: names('aff') },
  off: { says: 'shows its label while it is off', fits: switched },
  zero: { says: 'draws 0 when nothing changed', fits: types('change') },
  'plus-minus': { says: 'draws ±0 when nothing changed', fits: types('change') },
  game: {
    says: 'uses the words the game uses, without its colors',
    fits: (info) => info?.game === true,
  },
  'game-color': {
    says: 'keeps the color the game gives it',
    fits: (info) => info?.game === true,
  },
  or: { says: 'draws this when there is no value', fits: any },
};

/** Every color a script can name, with its place on the palette of the
 *  terminal. Orange and plain have none. */
export const PALETTE: Readonly<Record<string, number>> = {
  red: 1,
  gold: 3,
  green: 2,
  cyan: 6,
  blue: 4,
  purple: 5,
  gray: 8,
  white: 15,
  black: 0,
  'light-gray': 7,
  'bright-red': 9,
  'bright-green': 10,
  'bright-gold': 11,
  'bright-blue': 12,
  'bright-purple': 13,
  'bright-cyan': 14,
  yellow: 3,
  magenta: 5,
  grey: 8,
};

export function isColor(word: string): boolean {
  return word === 'orange' || word === 'plain' || Object.hasOwn(PALETTE, word);
}
