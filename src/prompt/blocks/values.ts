// The values the Blocks editor offers, in the order its list shows them,
// each with its label and what it can do. A test holds the list to the
// catalog of `crates/prompt/src/values/catalog.rs`.

import type { PromptState } from '../../ipc/prompt';

/** What a value is, which decides how it can show:
 *  - gauge has a maximum, so it has a percent and a bar,
 *  - share is a percent already,
 *  - num, count, text and change are what they say,
 *  - flag is on or off. */
export type ValueType = 'gauge' | 'share' | 'num' | 'count' | 'text' | 'change' | 'flag';

export interface ValueInfo {
  name: string;
  label: string;
  group: string;
  type: ValueType;
  /** The game has its own wording for it, and a color. */
  game?: boolean;
  /** Only a builder sees it, so it is never a big number to shorten. */
  imm?: boolean;
  /** A clock, which can show its seconds. */
  secs?: boolean;
  /** It takes a name after a colon: what to ask for, and the name a new
   *  one starts with. */
  ask?: readonly [question: string, first: string];
}

type Extra = Pick<ValueInfo, 'game' | 'imm' | 'secs' | 'ask'>;

const value = (
  group: string,
  name: string,
  label: string,
  type: ValueType,
  extra: Extra = {},
): ValueInfo => ({ name, label, group, type, ...extra });

const member = (name: string, what: string, type: ValueType) =>
  value('Group', `member_${name}`, `${what} of member`, type, { ask: ['Which member', '1'] });

const VALUES: readonly ValueInfo[] = [
  value('Vitals', 'hp', 'Health', 'gauge'),
  value('Vitals', 'mana', 'Mana', 'gauge'),
  value('Vitals', 'move', 'Moves', 'gauge'),
  value('Vitals', 'maxhp', 'Max health', 'num'),
  value('Vitals', 'maxmana', 'Max mana', 'num'),
  value('Vitals', 'maxmove', 'Max moves', 'num'),
  value('Vitals', 'hp_change', 'Health change', 'change'),
  value('Vitals', 'mana_change', 'Mana change', 'change'),
  value('Vitals', 'move_change', 'Moves change', 'change'),
  value('Fight', 'fight', 'In a fight', 'flag'),
  value('Fight', 'opponent', 'Opponent', 'text'),
  value('Fight', 'opponent_hp', 'Opponent health', 'share'),
  value('Fight', 'opponent_cond', 'Opponent condition', 'text'),
  value('Fight', 'tank', 'Tank', 'text'),
  value('Fight', 'tank_hp', 'Tank health', 'share', { game: true }),
  value('Fight', 'pos', 'Position', 'text'),
  value('You', 'missing', 'Affects missing', 'count'),
  value('You', 'level', 'Level', 'num'),
  value('You', 'lang', 'Language', 'text'),
  value('You', 'target', 'Your target', 'text'),
  value('Worth', 'gold', 'Gold', 'num'),
  value('Worth', 'tnl', 'To next level', 'gauge'),
  value('Worth', 'cp', 'Cabal points', 'num'),
  value('Room', 'room', 'Room', 'text'),
  value('Room', 'region', 'Region', 'text'),
  value('Room', 'exits', 'Exits', 'text', { game: true }),
  value('Room', 'weather', 'Weather', 'text'),
  value('Sky and time', 'sky', 'Sky', 'text'),
  value('Sky and time', 'sun', 'Sunlight', 'text'),
  value('Sky and time', 'tick', 'Tick', 'num'),
  value('Sky and time', 'time', 'Clock', 'text', { secs: true }),
  value('Sky and time', 'date', 'Date', 'text'),
  value('Building', 'wizi', 'Wizi', 'num', { game: true, imm: true }),
  value('Building', 'incog', 'Incog', 'num', { game: true, imm: true }),
  value('Building', 'pacify', 'Pacify', 'text', { imm: true }),
  value('Building', 'queue:apps', 'Applications', 'num', { imm: true }),
  value('Building', 'olc', 'OLC editor', 'text', { imm: true }),
  value('Vitals', 'hp_tick', 'Health this tick', 'change'),
  value('Vitals', 'mana_tick', 'Mana this tick', 'change'),
  value('Vitals', 'move_tick', 'Moves this tick', 'change'),
  value('Group', 'leader', 'Leader', 'text'),
  value('Group', 'group_size', 'Group size', 'count'),
  value('Group', 'group_low', 'Lowest health', 'share'),
  member('hp', 'Health', 'share'),
  member('mana', 'Mana', 'share'),
  member('move', 'Moves', 'share'),
  member('level', 'Level', 'num'),
  member('class', 'Class', 'text'),
  member('tnl', 'To next level', 'num'),
  value('You', 'name', 'Name', 'text'),
  value('You', 'race', 'Race', 'text'),
  value('You', 'class', 'Class', 'text'),
  value('You', 'stallion', 'Stallion', 'text'),
  value('You', 'afk', 'Away', 'flag'),
  value('Worth', 'bank', 'Bank', 'num'),
  value('Worth', 'exp', 'Experience', 'num'),
  value('Worth', 'trains', 'Trains', 'num'),
  value('Worth', 'pracs', 'Practices', 'num'),
  value('Worth', 'rp', 'RP points', 'num'),
  value('Worth', 'cabal', 'Cabal', 'text'),
  value('Affects', 'aff', 'Affect', 'text', { ask: ['Which affect', 'armor'] }),
  ...Array.from({ length: 10 }, (_, i) =>
    value('Affects', `slot${i + 1}`, `Affect slot ${i + 1}`, 'text'),
  ),
  value('Room', 'room_num', 'Room number', 'num'),
  value('Room', 'area', 'Area', 'text'),
  value('Room', 'area_num', 'Area number', 'num'),
  value('Room', 'terrain', 'Terrain', 'text'),
  value('Room', 'sector', 'Sector', 'num'),
  value('Room', 'region_num', 'Region number', 'num'),
  value('Room', 'temp', 'Temperature', 'text'),
  value('Room', 'people', 'People here', 'count'),
  value('Room', 'things', 'Things here', 'count'),
  value('Sky and time', 'hour', 'Game hour', 'text'),
  value('Sky and time', 'day', 'Day', 'num'),
  value('Sky and time', 'month', 'Month', 'num'),
  value('Sky and time', 'year', 'Year', 'num'),
  value('Sky and time', 'moon1', 'Lysenties', 'text'),
  value('Sky and time', 'moon2', 'Nercuros', 'text'),
  value('Sky and time', 'moon3', 'Dyphrities', 'text'),
  value('Sky and time', 'eclipse', 'Eclipse', 'flag'),
  value('Sky and time', 'triad', 'Triad', 'flag'),
  value('Sky and time', 'near', 'Moons near alignment', 'flag'),
  value('Vosh', 'profile', 'Profile', 'text'),
  value('Vosh', 'raw', "The game's prompt", 'text'),
  value('Building', 'olc_vnum', 'Editing vnum', 'num'),
  value('More', 'gmcp', 'Game data', 'text', { ask: ['Which field', 'Char.Vitals.hp'] }),
  value('Building', 'queue', 'Staff queue', 'num', { ask: ['Which queue', 'bugs'] }),
];

const BY_NAME = new Map(VALUES.map((info) => [info.name, info]));

/** What the list says of `name`, `hp` or `aff:haste`. */
export function valueInfo(name: string): ValueInfo | undefined {
  const known = BY_NAME.get(name);
  if (known) return known;
  const colon = name.indexOf(':');
  const base = colon < 0 ? undefined : BY_NAME.get(name.slice(0, colon));
  return base?.ask ? base : undefined;
}

/** The name a new one of `info` takes, with the first answer where it
 *  asks for one. */
export function firstName(info: ValueInfo): string {
  return info.ask ? `${info.name}:${info.ask[1]}` : info.name;
}

/** The answer in `aff:haste`. */
export function askedName(name: string): string {
  const colon = name.indexOf(':');
  return colon < 0 ? '' : name.slice(colon + 1);
}

/** `name` with another answer. */
export function withAsked(name: string, answer: string): string {
  return `${name.split(':', 1)[0]}:${answer}`;
}

/** An answer a script can write. */
export function answerReads(answer: string): boolean {
  return /^[\w.]+$/.test(answer);
}

/** The list, with the values your scripts and your prompt set after the
 *  ones Vosh has. */
export function valueList(state: PromptState | null): readonly ValueInfo[] {
  const more = (state?.catalog ?? [])
    .filter((field) => field.group === 'scripts' && !BY_NAME.has(field.name) && !field.param)
    .map((field) => value('From your scripts', field.name, field.label || field.name, 'text'));
  return more.length > 0 ? [...VALUES, ...more] : VALUES;
}

/** The groups of a list in the order each first comes. */
export function grouped(list: readonly ValueInfo[]): [string, ValueInfo[]][] {
  const groups = new Map<string, ValueInfo[]>();
  for (const info of list) {
    const members = groups.get(info.group);
    if (members) members.push(info);
    else groups.set(info.group, [info]);
  }
  return [...groups];
}
