// The text of the Script view: what each piece of it is, which gives it
// its color, the word at the cursor, and the words that can finish what
// you type. Pure and on the page alone, so the text shows its colors
// with the key you press. The backend says whether a script reads.

import type { Script, ScriptProblem } from '../../ipc/promptScript';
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
import type { ValueInfo } from './values';
import { valueInfo } from './values';

/** What a piece of the text is. */
export type Tone = 'key' | 'name' | 'fun' | 'string' | 'number' | 'brace' | 'own' | 'note';

export interface Run {
  text: string;
  tone?: Tone;
  /** The color it names, `red` or `#d75f5f`, to show under it. */
  ink?: string;
  /** It sits in what does not read. */
  bad?: boolean;
  /** It ends on a value the game does not send. */
  missing?: boolean;
}

/** The blocks and rules a script names. */
export interface Names {
  /** Each with how many inputs it takes. */
  blocks: ReadonlyMap<string, number>;
  rules: ReadonlySet<string>;
}

export function namesOf(script: Script | null): Names {
  const defs = script?.defs ?? [];
  return {
    blocks: new Map(
      defs.flatMap((def) => (def.d === 'block' ? [[def.name, def.inputs.length]] : [])),
    ),
    rules: new Set(defs.flatMap((def) => (def.d === 'rule' ? def.name : []))),
  };
}

/** A pair of braces, or what a line has of one. A plain brace is double.
 *  A line can join the next one with a backslash. */
const TAG = /\{\{|\}\}|\{((?:\\\n|"(?:[^"\\\n]|\\.)*"|[^{}"\n])*)(\}?)/g;
const WORD = /"(?:[^"\\]|\\.)*"?|#[0-9a-z]*|\d+(?:\.\d+)?|[a-z_][\w-]*(?::[\w.[\]]+)?%?/gi;
/** The head of a line that names a block or a rule. */
const DEF = /^(block|rule)( +)([A-Za-z][\w-]*)(\([^)\n]*\))?( *=)/;

const words = new Set<string>([...KEYWORDS]);
/** The words that shape a value. The look of a bar keeps the color of a
 *  value, as in the mockup. */
const looks = new Set<string>([
  ...STYLES,
  ...LINES,
  ...Object.keys(FUNS),
  'by-fullness',
  'by-tenths',
  'by-game',
]);
/** The words a block of yours can have for a name. */
const formats = new Set<string>([...FORMATS, 'strong', 'to']);
/** The words that mean something only where a tag starts. */
const heads = new Set(['if', 'else', 'end', 'right', 'new-line', 'block', 'rule']);

/** Whether the game does not send a value, by its name. */
export type NotSent = (name: string) => boolean;

/** The tone of each character of `source`, line by line, as runs of one
 *  tone. `bad` marks what does not read, and `notSent` the values that
 *  stay empty. */
export function scriptRuns(
  source: string,
  names: Names,
  bad: ScriptProblem | null,
  notSent?: NotSent,
): Run[][] {
  const tones: (Tone | undefined)[] = new Array<Tone | undefined>(source.length).fill(undefined);
  const inks = new Map<number, string>();
  /** Where each value the game does not send ends. */
  const missing = new Set<number>();
  const paint = (from: number, to: number, tone: Tone) => tones.fill(tone, from, to);

  /** What sits in braces, or the test of a rule. */
  const code = (from: number, text: string, rule: boolean) => {
    if (!rule && /^\s*#/.test(text)) {
      paint(from, from + text.length, 'note');
      return;
    }
    const test = rule || /^\s*(else\s+)?if\b/.test(text);
    let first = !rule;
    for (const { 0: word, index } of text.matchAll(WORD)) {
      const at = from + index;
      const tone = toneOf(word, first, test, names);
      paint(at, at + word.length, tone);
      if (tone === 'fun' && (word.startsWith('#') || isColor(word))) inks.set(at, word);
      if (tone === 'name' && notSent?.(word.replace(/%$/, ''))) missing.add(at + word.length);
      first = false;
    }
  };

  for (const tag of source.matchAll(TAG)) {
    const at = tag.index;
    paint(at, at + tag[0].length, 'brace');
    if (tag[1] !== undefined) code(at + 1, tag[1], false);
  }
  // The blocks and rules come first, with notes and empty lines after the
  // first of them.
  for (let start = 0; start < source.length; ) {
    let end = start;
    do end = lineEnd(source, end === start ? start : end + 1);
    while (end < source.length && source[end - 1] === '\\');
    const line = source.slice(start, end);
    const def = DEF.exec(line);
    if (def) {
      const [head, word, gap, name] = def;
      const at = start + word.length + gap.length;
      paint(start, start + word.length, 'key');
      paint(at, at + name.length, 'own');
      if (word === 'rule') code(start + head.length, line.slice(head.length), true);
    } else if (!/^\s*\{#/.test(line) && (line.trim() || start === 0)) break;
    start = end + 1;
  }

  const isBad = (i: number) => bad !== null && i >= bad.at && i < bad.at + bad.len;
  let at = 0;
  return source.split('\n').map((line) => {
    const runs: Run[] = [];
    for (let i = 0; i < line.length; ) {
      const from = at + i;
      let to = from + 1;
      while (
        to < at + line.length &&
        tones[to] === tones[from] &&
        !inks.has(to) &&
        isBad(to) === isBad(from) &&
        // A color shows under its own word alone.
        !(inks.has(from) && to >= from + (inks.get(from)?.length ?? 0))
      ) {
        to += 1;
      }
      const ink = inks.get(from);
      runs.push({
        text: source.slice(from, to),
        ...(tones[from] ? { tone: tones[from] } : {}),
        ...(ink ? { ink } : {}),
        ...(isBad(from) ? { bad: true } : {}),
        ...(missing.has(to) ? { missing: true } : {}),
      });
      i = to - at;
    }
    at += line.length + 1;
    return runs;
  });
}

function lineEnd(source: string, from: number): number {
  const end = source.indexOf('\n', from);
  return end < 0 ? source.length : end;
}

function toneOf(word: string, first: boolean, test: boolean, { blocks, rules }: Names): Tone {
  if (word.startsWith('"')) return 'string';
  if (word.startsWith('#')) return 'fun';
  if (/^\d/.test(word)) return 'number';
  if (heads.has(word) && (first || word === 'if')) return 'key';
  if (test && words.has(word)) return 'key';
  if (!first && word === 'on') return 'key';
  if (!first && !test && (looks.has(word) || isColor(word))) return 'fun';
  if (!first && !test && formats.has(word) && !blocks.has(word)) return 'fun';
  return blocks.has(word) || rules.has(word) ? 'own' : 'name';
}

// ---------------------------------------------------------------------
// The word at the cursor
// ---------------------------------------------------------------------

/** The line of a rule up to the cursor, where a test goes with no
 *  braces. */
const RULE_LINE = /^rule +[\w-]+ *= *(.*)$/;

/** The word at `caret` when it means something there, `hp%`. `value`
 *  is true at a place that takes a value: the first in braces, or
 *  anywhere in a test. */
export function wordAt(source: string, caret: number): { word: string; value: boolean } | null {
  const before = source.slice(0, caret);
  const line = before.slice(before.lastIndexOf('\n') + 1);
  const inner = /\{([^{}]*)$/.exec(line)?.[1];
  const rule = RULE_LINE.test(line);
  if ((inner === undefined && !rule) || inText(line) || /^\s*#/.test(inner ?? '')) return null;
  const start = /[\w:.-]*$/.exec(before)?.[0] ?? '';
  const rest = /^[\w:.-]*%?/.exec(source.slice(caret))?.[0] ?? '';
  const lead = (inner ?? '').slice(0, (inner ?? '').length - start.length);
  const value = inner === undefined || !lead.trim() || /^\s*(else\s+)?if\b/.test(lead);
  return { word: start + rest, value };
}

/** The end of `line` sits inside quotes. */
function inText(line: string): boolean {
  return /"[^"]*$/.test(line.replace(/\\./g, '').replace(/"[^"]*"/g, ''));
}

/** What a word of the language does, "draws it as a bar", or null. */
export function sayWord(word: string): string | null {
  if (Object.hasOwn(FUNS, word)) return FUNS[word].says;
  if (Object.hasOwn(SAYS, word)) return SAYS[word];
  if (isColor(word)) return 'sets the color';
  if ((STYLES as readonly string[]).includes(word)) return 'sets the style';
  return null;
}

/** You are still writing what the problem is about, so it is not one
 *  yet: braces with no end, or a test with nothing after its sign. */
export function stillWriting(problem: ScriptProblem, caret: number | null): boolean {
  return (
    caret !== null &&
    /has no [})]|Something is missing/.test(problem.msg) &&
    caret >= problem.at &&
    caret <= problem.at + problem.len + 1
  );
}

/** The line a place in the text is on, from 1. */
export function lineOf(source: string, at: number): number {
  return source.slice(0, at).split('\n').length;
}

// ---------------------------------------------------------------------
// The words that finish what you type
// ---------------------------------------------------------------------

export interface Offer {
  word: string;
  /** What it is, beside the word. */
  says: string;
  /** What goes in, when it is more than the word. */
  puts?: string;
}

export interface Offers {
  list: Offer[];
  /** The part of the text the word you pick takes the place of. */
  from: number;
  to: number;
}

const MOST = 40;

/** An offer, and the value it names. */
interface Named extends Offer {
  value?: string;
}

/** The words that can come at `caret`, best first, or null when none
 *  can. A value the game does not send says so. */
export function offersAt(
  source: string,
  caret: number,
  names: Names,
  values: readonly ValueInfo[],
  notSent?: NotSent,
): Offers | null {
  const before = source.slice(0, caret);
  const line = before.slice(before.lastIndexOf('\n') + 1);
  const rule = RULE_LINE.exec(line);
  const inner = /\{([^{}]*)$/.exec(line)?.[1] ?? (rule ? `if ${rule[1]}` : null);
  if (inner === null || inText(inner) || /^\s*#/.test(inner)) return null;
  const typed = /[\w:-]*%?$/.exec(inner)?.[0] ?? '';
  const lead = inner.slice(0, inner.length - typed.length);
  const q = typed.toLowerCase();
  const list = offers(lead, names, values)
    .filter(
      ({ word, says, puts }) =>
        (word !== q || puts) &&
        (word.startsWith(q) || (q.length > 1 && says.toLowerCase().includes(q))),
    )
    .sort((a, b) => Number(b.word.startsWith(q)) - Number(a.word.startsWith(q)))
    .slice(0, MOST)
    .map(
      ({ value, ...offer }): Offer =>
        value && notSent?.(value) ? { ...offer, says: `${offer.says}, not sent` } : offer,
    );
  return list.length > 0 ? { list, from: caret - typed.length, to: caret } : null;
}

/** What the signs of a test ask. */
const SIGNS: Readonly<Record<string, string>> = {
  'is not': 'is a different value',
  '<': 'is less than',
  '>': 'is more than',
};

function offers(lead: string, names: Names, values: readonly ValueInfo[]): Named[] {
  // A block of yours with no inputs stands alone. Any other takes the value before it.
  const own = (inputs: boolean): Offer[] =>
    [...names.blocks].flatMap(([word, count]) =>
      count > 0 === inputs ? { word, says: 'your block' } : [],
    );
  const named = values.map(
    ({ name, label, ask }): Named => ({
      word: name,
      says: label,
      value: name,
      ...(ask ? { puts: `${name}:` } : {}),
    }),
  );
  if (/^\s*$/.test(lead)) {
    return [
      { word: 'if', says: 'shows only while a test is true' },
      { word: 'else', says: 'shows when the test is not true', puts: 'else}' },
      { word: 'end', says: 'ends the if', puts: 'end}' },
      { word: 'right', says: 'moves the rest to the right edge', puts: 'right}' },
      ...own(false),
      ...named,
    ];
  }
  if (/^\s*else\s+$/.test(lead)) return [{ word: 'if', says: 'shows only while a test is true' }];
  if (/^\s*(else\s+)?if\b/.test(lead)) {
    if (!/(\b(if|and|or|xor|not|is|has)|[(<>=])\s*$/.test(lead)) {
      return ['and', 'or', 'xor', 'is', 'is not', 'has', '<', '>'].map((word) => ({
        word,
        says: SIGNS[word] ?? SAYS[word],
      }));
    }
    return [
      { word: 'not', says: 'is true when the test is not true' },
      ...[...names.rules].map((word) => ({ word, says: 'your rule' })),
      ...values.flatMap((info, i) =>
        info.type === 'gauge'
          ? [named[i], { word: `${info.name}%`, says: `${info.label} percent`, value: info.name }]
          : [named[i]],
      ),
    ];
  }
  if (/^\s*(end|new-line)\b/.test(lead)) return [];
  const [name = ''] = /[\w:.]+%?/.exec(lead) ?? [];
  const pct = name.endsWith('%');
  const info = valueInfo(name.replace(/%$/, ''));
  const full = info?.type === 'gauge' || info?.type === 'share';
  const list = (some: readonly string[], says: string) => some.map((word) => ({ word, says }));
  const last = /(#?[\w-]+)\s*(?:\d+\s*)?$/.exec(lead)?.[1];
  // A color comes next, and nothing else.
  const wantsInk = last === 'on' || last === 'to';
  const isInk =
    last !== undefined &&
    (isColor(last) || last.startsWith('#')) &&
    !/\bto\s+#?[\w-]+\s*$/.test(lead);
  return [
    ...(last === 'bar' ? list(LOOKS, 'bar') : []),
    ...(last === 'underline' ? list(LINES, 'underline') : []),
    ...(last === 'glow' ? [{ word: 'strong', says: SAYS.strong }] : []),
    ...(isInk ? [{ word: 'to', says: SAYS.to }] : []),
    ...(wantsInk ? [] : own(true)),
    ...(wantsInk
      ? []
      : Object.entries(FUNS)
          .filter(([, fun]) => fun.fits(info, pct))
          .map(([word, fun]) => ({ word, says: fun.says }))),
    ...(full && last !== 'to'
      ? [
          { word: 'by-fullness', says: 'five steps of color' },
          { word: 'by-tenths', says: 'ten steps of color' },
        ]
      : []),
    ...list(COLORS, 'color'),
    ...(wantsInk
      ? []
      : [
          ...list(STYLES, 'style'),
          ...FORMATS.map((word) => ({ word, says: SAYS[word] })),
          { word: 'on', says: 'background color' },
        ]),
  ];
}
