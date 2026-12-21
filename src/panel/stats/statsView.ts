import { STATS_STYLES, type StatsStyle } from '../../ipc/uiConfig';
import type {
  ArmorKey,
  ArmorValue,
  SaveKey,
  StatKey,
  StatValue,
} from '../../stores/gmcp/statsStore';
import type { MenuChoice } from '../affects/affectsDisplay';

// What the Stats pane reads off Char.Stats, apart from how it draws.
// Pure, so every style reads the same words and tones and a test pins
// them. The tones follow the score sheet. A stat above what you trained
// reads green and one below it yellow, as `score` colors them. Armor
// reads the share of each hit it takes off, which grows with it, so it
// takes no tone. A save above zero works against you and reads red.

/** The names Settings and the pane menu give each style. */
export const STATS_STYLE_LABELS: Readonly<Record<StatsStyle, string>> = {
  rows: 'Rows',
  readout: 'Readout',
  tiles: 'Tiles',
};

/** The pane menu's style choices, checked on `style`. */
export function statsStyleChoices(style: StatsStyle): MenuChoice<StatsStyle>[] {
  return STATS_STYLES.map((value) => ({
    value,
    label: STATS_STYLE_LABELS[value],
    checked: value === style,
  }));
}

export const STAT_NAMES: Readonly<Record<StatKey, string>> = {
  str: 'Strength',
  int: 'Intelligence',
  wis: 'Wisdom',
  dex: 'Dexterity',
  con: 'Constitution',
};

/** The three letters the score sheet writes each stat with. */
export const STAT_SHORT: Readonly<Record<StatKey, string>> = {
  str: 'Str',
  int: 'Int',
  wis: 'Wis',
  dex: 'Dex',
  con: 'Con',
};

export const ARMOR_NAMES: Readonly<Record<ArmorKey, string>> = {
  slash: 'Slash',
  pierce: 'Pierce',
  blunt: 'Blunt',
  magic: 'Magic',
};

/** The three letters a tile writes each save with. */
export const SAVE_SHORT: Readonly<Record<SaveKey, string>> = {
  spell: 'Spl',
  afflictive: 'Afl',
  maledictive: 'Mal',
  mental: 'Men',
  breath: 'Brt',
};

export const SAVE_NAMES: Readonly<Record<SaveKey, string>> = {
  spell: 'Spell',
  afflictive: 'Afflictive',
  maledictive: 'Maledictive',
  mental: 'Mental',
  breath: 'Breath',
};

/** A tone class's word, or '' for the plain one. */
export type StatsTone = '' | 'up' | 'down' | 'warn' | 'danger' | 'quiet';

/** Green above what you trained, yellow below it. */
export function statTone(s: StatValue): StatsTone {
  if (s.cur > s.perm) return 'up';
  if (s.cur < s.perm) return 'down';
  return '';
}

/** Red above zero, dim at zero, plain below it. */
export function saveTone(value: number): StatsTone {
  if (value > 0) return 'danger';
  return value === 0 ? 'quiet' : '';
}

/** ` is-<tone>`, or '' for the plain tone. */
export function toneClass(tone: StatsTone): string {
  return tone ? ` is-${tone}` : '';
}

/** How far `value` sits from 3, the lowest a stat goes, toward `max`,
 *  as a percent from 0 to 100. */
function fromThree(value: number, max: number): number {
  if (max <= 3) return 100;
  return Math.min(100, Math.max(0, (100 * (value - 3)) / (max - 3)));
}

/** A stat meter's fill, the stat in use from 3 toward its max. */
export function statFill(s: StatValue): number {
  return fromThree(s.cur, s.max);
}

/** The parts of a split bar, each a percent of the bar from 3, the
 *  lowest a stat goes, to the max and on past it by the points that
 *  count for nothing. `trained` runs from the start to what you trained
 *  or to the stat in use, whichever is lower. `raised` follows it while
 *  spells and gear put the stat above what you trained, and `lowered`
 *  while they put it below. `over` starts at `maxAt`, the max. */
export interface SplitParts {
  trained: number;
  raised: number;
  lowered: number;
  maxAt: number;
  over: number;
}

export function splitParts(s: StatValue): SplitParts {
  const span = s.max - 3 + s.over;
  if (span <= 0) return { trained: 100, raised: 0, lowered: 0, maxAt: 100, over: 0 };
  const at = (v: number) => (100 * Math.min(s.max, Math.max(3, v)) - 300) / span;
  const cur = at(s.cur);
  const perm = at(s.perm);
  return {
    trained: Math.min(cur, perm),
    raised: Math.max(0, cur - perm),
    lowered: Math.max(0, perm - cur),
    maxAt: at(s.max),
    over: (100 * s.over) / span,
  };
}

/** Where a stat meter marks what you trained. */
export function trainedAt(s: StatValue): number {
  return fromThree(s.perm, s.max);
}

/** A number with its sign, a true minus below zero and a plus above,
 *  as armor and saves read. */
export function signed(value: number): string {
  if (value < 0) return `−${-value}`;
  return value > 0 ? `+${value}` : '0';
}

/** A stat as the pointer and a screen reader read it. */
export function statTitle(key: StatKey, s: StatValue): string {
  const over =
    s.over > 0
      ? `, and ${s.over} more from gear or spells ${s.over === 1 ? 'is' : 'are'} wasted`
      : '';
  return `${STAT_NAMES[key]} ${s.cur} of ${s.max}, trained to ${s.perm}${over}`;
}

/** An armor class as the pointer reads it, with what it takes off each
 *  hit and the part of it that counts against being hit. */
export function armorTitle(key: ArmorKey, a: ArmorValue): string {
  const name = `${ARMOR_NAMES[key]} ${signed(a.ac)}`;
  const takes =
    a.soak === null
      ? null
      : a.soak < 0
        ? `It adds ${-a.soak}% to each hit`
        : `It takes off ${a.soak}% of each hit`;
  const counts = a.hit === null ? null : `${signed(a.hit)} of it counts against being hit`;
  if (takes && counts) return `${name}. ${takes}, and ${counts}.`;
  if (takes) return `${name}. ${takes}.`;
  if (counts) return `${name}. ${counts}.`;
  return name;
}

/** Where each point of armor starts to take off half as much, as a
 *  share of a hit. armor_soak in fight.c halves each point past 450 from
 *  level 16 and past 150 below it, and a hit loses armor over 1600. With
 *  no level it reads as level 16 and up. */
export function armorHalfShare(level: number | null): number {
  return Math.trunc(((level !== null && level <= 15 ? 150 : 450) * 100) / 1600);
}

/** A share kept on a bar, from nothing to full. */
export function onBar(pct: number): number {
  return Math.min(100, Math.max(0, pct));
}

/** A save as the pointer reads it. */
export function saveTitle(key: SaveKey, value: number): string {
  const word = value > 0 ? ', against you' : '';
  return `${SAVE_NAMES[key]} save ${signed(value)}${word}`;
}
