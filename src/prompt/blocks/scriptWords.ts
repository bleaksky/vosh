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

/** The looks no terminal has. A block of yours can have one of these
 *  names, and then the word is yours. */
export const FORMATS = ['tint', 'pill', 'glow', 'flash'] as const;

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

/** What each word does, to read after the word, as in "bar shows it as a
 *  bar". */
export const SAYS: Readonly<Record<string, string>> = {
  if: 'shows what comes after it only while the test is true',
  else: 'shows what comes after it when the test is not true',
  end: 'ends the if',
  right: 'moves the rest of the line to the right edge',
  'new-line': 'starts a new line',
  block: 'gives a name to a block',
  rule: 'gives a name to a test',
  and: 'both tests must be true',
  or: 'at least one test must be true',
  xor: 'only one test must be true',
  not: 'is true when the test is not true',
  is: 'compares two values',
  has: 'finds words in a value',
  on: 'sets the background color',
  'by-fullness': 'colors it by how full it is, in five steps',
  'by-tenths': 'colors it by how full it is, in ten steps',
  'by-game': 'uses the color of the game',
  tint: 'puts a pale background in its color behind it',
  pill: 'fills it with its color and makes the ends round',
  glow: 'puts a soft light around it',
  flash: 'makes it light up when its value changes',
  strong: 'makes the glow stronger',
  to: 'makes a gradient to the next color',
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
  bar: { says: 'shows it as a bar', fits: types('gauge', 'share') },
  spark: {
    says: 'shows the last minute as a small chart',
    fits: names('hp', 'mana', 'move'),
  },
  inset: { says: 'shows the numbers on a filled strip', fits: types('gauge', 'share') },
  classic: { says: 'shows the percent, line and numbers', fits: types('gauge', 'share') },
  numbers: {
    says: 'colors the numbers of an inset bar',
    fits: types('gauge', 'share'),
  },
  flip: {
    says: 'counts the other way, so a bar gets longer as the number goes down',
    fits: (info, pct) => types('gauge', 'share')(info) || (pct && info !== undefined),
  },
  'of-max': { says: 'adds the maximum, 850/900', fits: most },
  max: { says: 'shows only the maximum, 900', fits: most },
  short: {
    says: 'makes a number shorter, 75k',
    fits: (info, pct) => big(info, pct) || info?.name === 'pos',
  },
  thousands: { says: 'shows one decimal, 75.2K', fits: big },
  grouped: { says: 'puts commas in a number, 75,210', fits: big },
  rounded: {
    says: 'rounds the percent to the nearest number',
    fits: (info, pct) => pct && info?.type === 'gauge',
  },
  'no-sign': {
    says: 'removes the %',
    fits: (info, pct) => pct || info?.type === 'share',
  },
  trunc: { says: 'sets the maximum length in characters', fits: types('text') },
  pad: { says: 'gives it a fixed width', fits: any },
  upper: { says: 'shows it in capital letters', fits: types('text') },
  cap: { says: 'makes the first letter a capital', fits: types('text') },
  names: { says: 'shows the names, not the count', fits: types('count') },
  seconds: { says: 'adds the seconds', fits: (info) => info?.secs === true },
  full: { says: 'shows the full date, 2026-12-24', fits: names('date') },
  unit: { says: 'adds the unit, 14s', fits: names('tick', 'temp') },
  since: { says: 'shows the time since the last tick', fits: names('tick') },
  word: { says: 'shows it in words', fits: names('hour', 'moon1', 'moon2', 'moon3') },
  ampm: { says: 'shows the hour as 3PM', fits: names('hour') },
  name: {
    says: 'shows the name',
    fits: names('group_low', 'moon1', 'moon2', 'moon3'),
  },
  icon: { says: 'shows the moon as a picture', fits: names('moon1', 'moon2', 'moon3') },
  label: { says: 'shows its label while it is on', fits: names('aff') },
  off: { says: 'shows its label while it is off', fits: switched },
  zero: { says: 'shows 0 when nothing changed', fits: types('change') },
  'plus-minus': { says: 'shows ±0 when nothing changed', fits: types('change') },
  game: {
    says: 'uses the words of the game, without its colors',
    fits: (info) => info?.game === true,
  },
  'game-color': {
    says: 'keeps the color of the game',
    fits: (info) => info?.game === true,
  },
  or: { says: 'shows this when there is no value', fits: any },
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
