// What the settings of a block change: how a value shows, its look, when
// it shows, the text before and after it, and blocks of your own.

import type {
  Script,
  ScriptArm,
  ScriptDef,
  ScriptExpr,
  ScriptFun,
  ScriptIf,
  ScriptPaint,
  ScriptTest,
  ScriptUnderline,
  ScriptUnit,
  ScriptValue,
} from '../../ipc/promptScript';
import { arms, change, eachDrawn, text, Work, type Tree } from './tree';
import { firstName, valueInfo, type ValueInfo } from './values';

export type BlockDef = Extract<ScriptDef, { d: 'block' }>;
export type RuleDef = Extract<ScriptDef, { d: 'rule' }>;
export type BlockCall = Extract<ScriptFun, { n: 'block' }>;

/** A function that draws a value a number of characters wide. */
export type WideFun = Extract<ScriptFun, { n: 'bar' | 'spark' | 'inset' | 'classic' }>;

export function ownBlocks(script: Script): BlockDef[] {
  return (script.defs ?? []).filter((def): def is BlockDef => def.d === 'block');
}

export function rulesOf(script: Script): RuleDef[] {
  return (script.defs ?? []).filter((def): def is RuleDef => def.d === 'rule');
}

const named = (n: string): ScriptExpr => ({ k: 'name', n });
const has = (e: ScriptExpr): ScriptTest => ({ k: 'has', e });
const LOW: ScriptTest = {
  k: 'cmp',
  o: '<',
  a: { k: 'name', n: 'hp', pct: true },
  b: { k: 'num', v: 30 },
};

export function valueUnit(name: string): ScriptValue {
  return { t: 'val', e: named(name), fns: [], st: {} };
}

/** What the list can put in: a value, one of your blocks, or a thing of
 *  the layout. */
export type Piece = { value: string } | 'line' | 'right' | 'group';

export function pieceUnit(piece: Piece): ScriptUnit {
  if (piece === 'line') return { t: 'nl' };
  if (piece === 'right') return { t: 'right', st: {} };
  if (piece === 'group') {
    return {
      t: 'if',
      arms: [{ c: structuredClone(LOW), l: [text('low health', { fg: 'red' })] }],
    };
  }
  return valueUnit(piece.value);
}

/** The unit the list shows beside a value. */
export function sampleUnit(info: ValueInfo): ScriptValue {
  return valueUnit(firstName(info));
}

// How a value shows.

/** One way to show a value: the functions it takes, and its percent. */
export interface Form {
  label: string;
  fns: readonly FormFun[];
  pct?: boolean;
}

type FormFun =
  | 'bar'
  | 'inset'
  | 'classic'
  | 'spark'
  | 'of-max'
  | 'short'
  | 'thousands'
  | 'grouped'
  | 'upper'
  | 'cap'
  | 'names'
  | 'seconds'
  | 'game';

/** The functions a value keeps when it shows another way. */
const KEPT: readonly ScriptFun['n'][] = [
  'trunc',
  'pad',
  'or',
  'game-color',
  'off',
  'zero',
  'plus-minus',
];

/** The functions that draw a strip, which can fill the other way. */
const STRIPS: readonly FormFun[] = ['bar', 'inset', 'classic', 'spark'];

const form = (label: string, fns: readonly FormFun[] = [], pct = false): Form => ({
  label,
  fns,
  ...(pct ? { pct } : {}),
});
const BARS = [form('Bar', ['bar']), form('Inset', ['inset']), form('Classic', ['classic'])];

/** The ways a value can show, the plain one first. */
export function formsOf(val: ScriptValue): Form[] {
  if (val.e.k !== 'name') return [];
  const info = valueInfo(val.e.n);
  if (!info) return [];
  const forms: Form[] = [];
  switch (info.type) {
    case 'gauge':
      forms.push(form('Number'), form('Of max', ['of-max']), form('Percent', [], true));
      // How much is left to a level reads better short than as a strip.
      if (info.name === 'tnl') forms.push(BARS[0], form('Short', ['short']));
      else forms.push(...BARS, form('Last minute', ['spark']));
      break;
    case 'share':
      forms.push(form('Percent'), ...BARS);
      break;
    case 'num':
      forms.push(form('Number'));
      if (!info.imm) {
        forms.push(form('Commas', ['grouped']), form('Short', ['short']));
        forms.push(form('Thousands', ['thousands']));
      }
      break;
    case 'count':
      forms.push(form('Count'), form('Names', ['names']));
      break;
    case 'text':
      forms.push(form('As it is'));
      if (info.secs) forms.push(form('Seconds', ['seconds']));
      else forms.push(form('Capital first', ['cap']), form('Capitals', ['upper']));
      break;
    case 'change':
      forms.push(form('Change'));
      break;
    case 'flag':
      forms.push(form('Words'));
      break;
  }
  if (info.game) forms.push(form('Words of the game', ['game']));
  return forms;
}

/** The block of yours a value goes through. */
export function blockCall(val: ScriptValue): BlockCall | undefined {
  return val.fns.find((f): f is BlockCall => f.n === 'block');
}

/** Whether what is left of a value shows, `{tnl bar 10 flip}`. */
export function isFlipped(val: ScriptValue): boolean {
  return val.fns.some((f) => f.n === 'flip');
}

export function formIsOn(val: ScriptValue, to: Form): boolean {
  if (blockCall(val) || (val.e.k === 'name' && !!val.e.pct) !== !!to.pct) return false;
  const shown = val.fns.map((f) => f.n).filter((n) => n !== 'flip' && !KEPT.includes(n));
  return shown.join() === to.fns.join();
}

function formFun(name: FormFun): ScriptFun {
  if (name === 'spark') return { n: name, width: 14 };
  if (name === 'bar' || name === 'inset' || name === 'classic') return { n: name, width: 10 };
  return { n: name };
}

function withPct(e: ScriptExpr, pct: boolean): ScriptExpr {
  return e.k === 'name' ? { k: 'name', n: e.n, ...(pct ? { pct } : {}) } : e;
}

/** The value shown another way, with its look and what it is cut to. A
 *  flip stays from one bar to the next, and a first bar of the experience
 *  to your next level has one, so it gets longer as the level comes. */
export function withForm(val: ScriptValue, to: Form): ScriptValue {
  const strip = to.fns.some((name) => STRIPS.includes(name));
  const flip = wideFun(val) ? isFlipped(val) : val.e.k === 'name' && val.e.n === 'tnl';
  return {
    ...val,
    e: withPct(val.e, !!to.pct),
    fns: [
      ...to.fns.map((name) => val.fns.find((f) => f.n === name) ?? formFun(name)),
      ...(strip && flip ? [{ n: 'flip' } as const] : []),
      ...val.fns.filter((f) => KEPT.includes(f.n)),
    ],
  };
}

/** The value through a block of yours, each other input its own name
 *  until you say. */
export function throughBlock(val: ScriptValue, own: BlockDef): ScriptValue {
  const now = blockCall(val);
  if (now?.name === own.name) return val;
  const args = own.inputs.slice(1).map((s): ScriptExpr => ({ k: 'str', s }));
  return { ...val, e: withPct(val.e, false), fns: [{ n: 'block', name: own.name, args }] };
}

export function wideFun(val: ScriptValue): WideFun | undefined {
  return val.fns.find(
    (f): f is WideFun => f.n === 'bar' || f.n === 'spark' || f.n === 'inset' || f.n === 'classic',
  );
}

export const WIDTH = { min: 1, max: 60, stock: 10 };

export function clampWidth(width: number): number {
  return Math.max(WIDTH.min, Math.min(WIDTH.max, Math.round(width)));
}

/** Change the selected value. */
export function setValue(tree: Tree, fn: (val: ScriptValue) => ScriptValue): Tree {
  return change(tree, (w) => {
    if (w.sel && w.one?.t === 'val') w.sel.l[w.sel.a] = fn(w.one);
  });
}

export function setWidth(tree: Tree, width: number): Tree {
  return setValue(tree, (val) => ({
    ...val,
    fns: val.fns.map((f) => (f === wideFun(val) ? { ...f, width: clampWidth(width) } : f)),
  }));
}

export function setLook(tree: Tree, look: string): Tree {
  return setValue(tree, (val) => ({
    ...val,
    fns: val.fns.map((f) => {
      if (f.n !== 'bar') return f;
      const { look: _, ...rest } = f;
      return look === 'blocks' ? rest : { ...rest, look };
    }),
  }));
}

/** Turn a bar around, so it gets longer as the number goes down, or
 *  back. */
export function toggleFlip(tree: Tree): Tree {
  return setValue(tree, (val) => {
    const fns = val.fns.filter((f) => f.n !== 'flip');
    if (fns.length === val.fns.length) {
      fns.splice(fns.findIndex((f) => f === wideFun(val)) + 1, 0, { n: 'flip' });
    }
    return { ...val, fns };
  });
}

/** Cut a text to `most` characters, or with null show all of it. */
export function setTrunc(tree: Tree, most: number | null): Tree {
  return setValue(tree, (val) => {
    const fns = val.fns.filter((f) => f.n !== 'trunc');
    return { ...val, fns: most ? [...fns, { n: 'trunc', v: most }] : fns };
  });
}

/** Take the color the game gives the value, in its own words, or your
 *  color again. */
export function toggleGameColor(tree: Tree): Tree {
  return setValue(tree, (val) => {
    const off = val.fns.filter((f) => f.n !== 'game-color');
    if (off.length !== val.fns.length) return { ...val, fns: off };
    const { fg: _, fg_to: __, ...st } = val.st;
    const worded: ScriptFun[] = off.some((f) => f.n === 'game') ? off : [{ n: 'game' }, ...off];
    return { ...val, st, fns: [...worded, { n: 'game-color' }] };
  });
}

// The look.

export type StyleFlag =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'blink'
  | 'dim'
  | 'reverse'
  | 'tint'
  | 'pill'
  | 'flash';

/** The looks that stand behind the letters. A block has one of them. */
const GROUNDS: readonly StyleFlag[] = ['reverse', 'tint', 'pill'];

/** The look the picked blocks share: null for a color that differs. */
export interface SharedLook {
  /** The look of the first of them. */
  st: ScriptPaint;
  fg: string | null;
  bg: string | null;
  /** The second color of a gradient, empty with none. */
  fgTo: string | null;
  bgTo: string | null;
}

export function sharedLook(units: readonly ScriptUnit[]): SharedLook {
  let look: SharedLook | null = null;
  eachDrawn(units, ({ st }) => {
    if (!look) {
      look = {
        st,
        fg: st.fg ?? '',
        bg: st.bg ?? '',
        fgTo: st.fg_to ?? '',
        bgTo: st.bg_to ?? '',
      };
      return;
    }
    if ((st.fg ?? '') !== look.fg) look.fg = null;
    if ((st.bg ?? '') !== look.bg) look.bg = null;
    if ((st.fg_to ?? '') !== look.fgTo) look.fgTo = null;
    if ((st.bg_to ?? '') !== look.bgTo) look.bgTo = null;
  });
  return look ?? { st: {}, fg: '', bg: '', fgTo: '', bgTo: '' };
}

function paintPicked(tree: Tree, fn: (st: ScriptPaint) => ScriptPaint): Tree {
  return change(tree, (w) =>
    eachDrawn(w.picked, (unit) => {
      unit.st = fn(unit.st);
    }),
  );
}

/** Color the picked blocks. No ink is your terminal's text, or no
 *  background. */
export function setInk(tree: Tree, side: 'fg' | 'bg', ink: string): Tree {
  return change(tree, (w) =>
    eachDrawn(w.picked, (unit) => {
      const { [side]: _, ...rest } = unit.st;
      if (ink) {
        unit.st = { ...rest, [side]: ink };
      } else {
        // With no color a gradient has nothing to start from.
        const { [TO[side]]: __, ...bare } = rest;
        unit.st = bare;
      }
      // Your color takes the place of the game's.
      if (side === 'fg' && unit.t === 'val') {
        unit.fns = unit.fns.filter((f) => f.n !== 'game-color');
      }
    }),
  );
}

const TO = { fg: 'fg_to', bg: 'bg_to' } as const;

/** Run the color of the picked blocks to a second one, or with no ink
 *  back to one color. */
export function setInkTo(tree: Tree, side: 'fg' | 'bg', ink: string): Tree {
  return paintPicked(tree, (st) => {
    const { [TO[side]]: _, ...rest } = st;
    if (!ink) return rest;
    return { ...rest, [side]: rest[side] ?? 'plain', [TO[side]]: ink };
  });
}

/** Glow the picked blocks, or stop when all of them glow this way. */
export function toggleGlow(tree: Tree, glow: 'soft' | 'strong'): Tree {
  let all = true;
  eachDrawn(new Work(tree, false).picked, (unit) => {
    all = all && unit.st.glow === glow;
  });
  return paintPicked(tree, ({ glow: _, ...rest }) => (all ? rest : { ...rest, glow }));
}

/** Turn a style on for every picked block, or off when all have it. */
export function toggleFlag(tree: Tree, flag: StyleFlag | 'underline'): Tree {
  let all = true;
  const view = new Work(tree, false);
  eachDrawn(view.picked, (unit) => {
    all = all && !!unit.st[flag];
  });
  return paintPicked(tree, (st) => {
    const { [flag]: now, ...rest } = st;
    if (all) return rest;
    return flag === 'underline'
      ? { ...rest, underline: (now as ScriptPaint['underline']) ?? {} }
      : { ...(GROUNDS.includes(flag) ? noGround(rest) : rest), [flag]: true };
  });
}

function noGround(st: ScriptPaint): ScriptPaint {
  const { reverse: _, tint: __, pill: ___, ...rest } = st;
  return rest;
}

/** Underline with a kind of line, or take the underline off when every
 *  picked block has that kind. */
export function toggleUnderline(tree: Tree, kind: Exclude<ScriptUnderline, 'single'>): Tree {
  let all = true;
  eachDrawn(new Work(tree, false).picked, (unit) => {
    all = all && unit.st.underline?.kind === kind;
  });
  return paintPicked(tree, (st) => {
    const { underline, ...rest } = st;
    return all ? rest : { ...rest, underline: { ...underline, kind } };
  });
}

export function setUnderlineInk(tree: Tree, ink: string): Tree {
  return paintPicked(tree, (st) => {
    const { ink: _, ...line } = st.underline ?? {};
    return { ...st, underline: ink ? { ...line, ink } : line };
  });
}

// When it shows.

export type WhenKind = 'always' | 'has' | 'fight' | 'calm' | 'own';

const isFight = (c: ScriptTest) => c.k === 'has' && c.e.k === 'name' && c.e.n === 'fight';

export function kindOf(c: ScriptTest | null, rules: readonly RuleDef[]): WhenKind {
  if (!c) return 'always';
  if (isFight(c)) return 'fight';
  if (c.k === 'not' && isFight(c.c)) return 'calm';
  const { k } = c;
  if (k !== 'has' || c.e.k !== 'name') return 'own';
  const { n } = c.e;
  return rules.some((rule) => rule.name === n) ? 'own' : 'has';
}

/** The `if` that says when the selection shows, and the arm it is in. */
export interface Owner {
  n: ScriptIf;
  l: ScriptUnit[];
  i: number;
  arm: number;
}

/** A selected group is its own owner. A value's is the group that holds
 *  only it and text, and a selection's the group it fills. */
export function ownerOf(w: Work): Owner | null {
  if (!w.sel) return null;
  const only = w.one;
  if (only?.t === 'if') return { n: only, l: w.sel.l, i: w.sel.a, arm: 0 };
  const up = w.parent(w.sel.l);
  const n = up?.l[up.i];
  if (!up || n?.t !== 'if') return null;
  const fills =
    only?.t === 'val'
      ? w.sel.l.filter((unit) => unit.t !== 'text' && unit.t !== 'nl').length === 1
      : w.picked.length === w.sel.l.length;
  return fills ? { n, ...up } : null;
}

/** The arm of the owner whose test the selection shows under. */
export function armOf(owner: Owner | null): ScriptArm | null {
  return owner?.n.arms[owner.arm] ?? null;
}

/** Put the selection in a group with a test. With `stay` the value in it
 *  stays selected, else the group is. */
function wrap(w: Work, c: ScriptTest, stay: boolean): void {
  if (!w.sel) return;
  const { l, a, b } = w.sel;
  const body = l.splice(a, b - a);
  l.splice(a, 0, { t: 'if', arms: [{ c, l: body }] });
  w.sel = stay ? { l: body, a: 0, b: body.length } : { l, a, b: a + 1 };
}

function unwrap(w: Work, owner: Owner): void {
  if (!w.sel) return;
  const body = owner.n.arms[owner.arm].l;
  const { a, b, l } = w.sel;
  owner.l.splice(owner.i, 1, ...body);
  w.sel =
    l === owner.l
      ? { l: owner.l, a: owner.i, b: owner.i + body.length }
      : { l: owner.l, a: owner.i + a, b: owner.i + b };
}

/** What a value's own test looks at: the value, and not its percent. */
const shownValue = (val: ScriptValue): ScriptExpr => withPct(structuredClone(val.e), false);

function firstValue(units: readonly ScriptUnit[]): ScriptValue | null {
  let first: ScriptValue | null = null;
  eachDrawn(units, (unit) => {
    if (!first && unit.t === 'val' && unit.e.k === 'name') first = unit;
  });
  return first;
}

export function setWhen(tree: Tree, kind: WhenKind): Tree {
  return change(tree, (w) => {
    const owner = ownerOf(w);
    if (kind === 'always') {
      if (owner && armOf(owner)) unwrap(w, owner);
      return;
    }
    const only = w.one;
    const val = only?.t === 'val' ? only : null;
    let c: ScriptTest;
    if (kind === 'fight') c = has(named('fight'));
    else if (kind === 'calm') c = { k: 'not', c: has(named('fight')) };
    else if (kind === 'own') c = structuredClone(LOW);
    else {
      const of = val ?? firstValue(w.picked);
      c = has(of ? shownValue(of) : named('tank'));
    }
    const arm = armOf(owner);
    if (arm) arm.c = c;
    else wrap(w, c, !!val);
  });
}

// The test, by the way to a test inside it.

export type TestPath = readonly number[];

const isJoin = (c: ScriptTest): c is Extract<ScriptTest, { l: ScriptTest[] }> =>
  c.k === 'and' || c.k === 'or' || c.k === 'xor';

/** `c` with the test at `path` changed, or with null taken out. A join
 *  left with one test becomes that test. */
export function testAt(
  c: ScriptTest,
  path: TestPath,
  fn: (c: ScriptTest) => ScriptTest | null,
): ScriptTest | null {
  if (path.length === 0) return fn(c);
  if (!isJoin(c)) return c;
  const [at, ...rest] = path;
  const l = c.l.flatMap((inner, i) => {
    if (i !== at) return [inner];
    const next = testAt(inner, rest, fn);
    return next ? [next] : [];
  });
  return l.length === 1 ? l[0] : { ...c, l };
}

/** Change the test the selection shows under. */
export function setTest(
  tree: Tree,
  path: TestPath,
  fn: (c: ScriptTest) => ScriptTest | null,
): Tree {
  return change(tree, (w) => {
    const arm = armOf(ownerOf(w));
    if (!arm) return;
    arm.c = testAt(arm.c, path, fn) ?? arm.c;
  });
}

export const newTest = (): ScriptTest => has(named('tank'));

/** The group + Group puts in a join, joined the other way. */
export function newGroup(inside: ScriptTest): ScriptTest {
  return { k: inside.k === 'or' ? 'and' : 'or', l: [newTest(), has(named('opponent'))] };
}

// The text before and after a value, which hides with it.

const textOf = (units: readonly ScriptUnit[]) =>
  units.map((unit) => (unit.t === 'text' ? unit.s : '')).join('');

export type Side = 'before' | 'after';

/** The text on one side of the selected value, in the group that shows
 *  only it. */
export function aroundOf(w: Work, side: Side): string {
  const owner = ownerOf(w);
  if (!w.sel || w.one?.t !== 'val' || !owner || w.sel.l === owner.l) return '';
  const { l, a } = w.sel;
  return textOf(side === 'before' ? l.slice(0, a) : l.slice(a + 1));
}

export function setAround(tree: Tree, side: Side, words: string): Tree {
  return change(tree, (w) => {
    const owner = ownerOf(w);
    const val = w.one;
    if (!w.sel || val?.t !== 'val') return;
    if (!owner || w.sel.l === owner.l) {
      if (!words) return;
      wrap(w, has(shownValue(val)), true);
    }
    const { l, a } = w.sel;
    const units = side === 'before' ? l.slice(0, a) : l.slice(a + 1);
    const near = units.find((unit) => unit.t === 'text');
    const rest = units.filter((unit) => unit.t !== 'text');
    const put = words ? [text(words, near?.t === 'text' ? { ...near.st } : {})] : [];
    if (side === 'before') {
      const front = [...rest, ...put];
      l.splice(0, a, ...front);
      w.sel = { l, a: front.length, b: front.length + 1 };
    } else {
      l.splice(a + 1, units.length, ...put, ...rest);
    }
  });
}

/** Change the words of the selected text, which keeps the look of its
 *  first block. */
export function setWords(tree: Tree, words: string): Tree {
  if (!words) return tree;
  return change(tree, (w) => {
    if (!w.sel) return;
    const { l, a, b } = w.sel;
    const first = l[a];
    l.splice(a, b - a, text(words, first.t === 'text' ? first.st : {}));
    w.sel = { l, a, b: a + 1 };
    w.car = null;
  });
}

/** Set what shows while the test is not true. */
export function setElse(tree: Tree, words: string): Tree {
  return change(tree, (w) => {
    const owner = ownerOf(w);
    if (!owner) return;
    const first = owner.n.other?.[0];
    if (words) owner.n.other = [text(words, first?.t === 'text' ? first.st : {})];
    else delete owner.n.other;
  });
}

/** Select the group the selection is in. */
export function selectGroup(tree: Tree): Tree {
  const up = tree.sel?.path[tree.sel.path.length - 1];
  if (!tree.sel || !up) return tree;
  return { ...tree, sel: { path: tree.sel.path.slice(0, -1), a: up[0], b: up[0] + 1 }, car: null };
}

// Blocks of your own.

/** The name a block can take from what you typed. */
export function blockName(typed: string): string {
  return typed
    .trim()
    .toLowerCase()
    .replace(/[^\w-]+/g, '-')
    .replace(/^[^a-z]+/, '');
}

/** A name no block or rule of the script has: `tag`, then `tag2`. */
export function freeName(script: Script, name: string): string {
  const taken = new Set([...ownBlocks(script), ...rulesOf(script)].map((def) => def.name));
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name}${n}`)) n += 1;
  return `${name}${n}`;
}

/** A copy of any part of a script with each object put through `fn`. */
function mapped<T>(node: T, fn: (node: Record<string, unknown>) => unknown): T {
  if (Array.isArray(node)) return node.map((x) => mapped(x, fn)) as T;
  if (!node || typeof node !== 'object') return node;
  const found = fn(node as Record<string, unknown>);
  if (found !== undefined) return found as T;
  return Object.fromEntries(Object.entries(node).map(([k, x]) => [k, mapped(x, fn)])) as T;
}

/** The names of the values some units use. */
function namesIn(units: readonly ScriptUnit[]): Set<string> {
  const names = new Set<string>();
  mapped(units, (node) => {
    if (node.k === 'name' && typeof node.n === 'string') names.add(node.n);
    return undefined;
  });
  return names;
}

/** Keep the selection as a block of your own named `name`, and put it in
 *  the place of the selection. With one value in it the block takes a value, so it
 *  works on others too. */
export function saveAsBlock(tree: Tree, name: string): Tree {
  return change(tree, (w) => {
    if (!w.sel) return;
    const owner = ownerOf(w);
    let { l, a, b } = w.sel;
    const only = w.one;
    // A value goes with the text that hides with it.
    if (only?.t === 'val' && owner && owner.l !== l) {
      l = owner.l;
      a = owner.i;
      b = owner.i + 1;
    }
    const body = l.slice(a, b);
    const names = namesIn(body);
    const of =
      only?.t === 'val' && only.e.k === 'name' ? only.e.n : names.size === 1 ? [...names][0] : null;
    const def: BlockDef = of
      ? {
          d: 'block',
          name,
          inputs: ['x'],
          l: mapped(body, (node) =>
            node.k === 'name' && node.n === of ? { ...node, n: 'x' } : undefined,
          ),
        }
      : { d: 'block', name, inputs: [], l: structuredClone(body) };
    const call = of
      ? { ...valueUnit(of), fns: [{ n: 'block', name, args: [] } satisfies BlockCall] }
      : valueUnit(name);
    w.script.defs = [...(w.script.defs ?? []), def];
    l.splice(a, b - a, call);
    w.sel = { l, a, b: a + 1 };
    w.car = null;
  });
}

/** The block of yours the selected value is or goes through. */
export function ownBlockOf(script: Script, val: ScriptValue): BlockDef | null {
  const call = blockCall(val);
  const name = call?.name ?? (val.e.k === 'name' ? val.e.n : null);
  return ownBlocks(script).find((own) => own.name === name) ?? null;
}

/** Words a block was given draw as text once they are out of it. */
function wordsAsText(units: ScriptUnit[]): ScriptUnit[] {
  return units.map((unit) => {
    if (unit.t === 'val' && unit.e.k === 'str' && unit.fns.length === 0) {
      return text(unit.e.s, unit.st);
    }
    if (unit.t === 'if') {
      for (const list of arms(unit)) list.splice(0, list.length, ...wordsAsText(list));
    }
    return unit;
  });
}

/** Put what a block of yours holds in the place of the selected value. */
export function splitBlock(tree: Tree): Tree {
  return change(tree, (w) => {
    const val = w.one;
    if (!w.sel || val?.t !== 'val') return;
    const own = ownBlockOf(w.script, val);
    if (!own) return;
    const args = blockCall(val)?.args ?? [];
    const inputs = new Map(
      own.inputs.map((input, i): [string, ScriptExpr | undefined] => [
        input,
        i === 0 ? val.e : args[i - 1],
      ]),
    );
    const body = mapped(own.l, (node) => {
      const e = node.k === 'name' ? inputs.get(String(node.n)) : undefined;
      if (!e) return undefined;
      return node.pct ? withPct(structuredClone(e), true) : structuredClone(e);
    });
    // The look it had around it stays on what it holds.
    eachDrawn(body, (unit) => {
      unit.st = { ...val.st, ...unit.st };
    });
    const units = wordsAsText(body);
    const { l, a } = w.sel;
    l.splice(a, 1, ...units);
    w.sel = { l, a, b: a + units.length };
  });
}

/** Put another script in at the caret, its blocks and rules too. One with
 *  a name yours has already takes a new name, unless they are the same. */
export function paste(tree: Tree, from: Script): Tree {
  const mine = new Map(
    [...ownBlocks(tree.script), ...rulesOf(tree.script)].map((def) => [def.name, def]),
  );
  const names = new Map<string, string>();
  const all: Script = { defs: [...(tree.script.defs ?? [])], l: [] };
  for (const def of from.defs ?? []) {
    if (def.d === 'note') continue;
    const here = mine.get(def.name);
    if (here && JSON.stringify(here) === JSON.stringify(def)) continue;
    const name = freeName(all, def.name);
    if (name !== def.name) names.set(def.name, name);
    all.defs?.push({ ...def, name });
  }
  const renamed = <T>(node: T): T =>
    mapped(node, (inner) => {
      if (inner.n === 'block' && names.has(String(inner.name))) {
        return { ...inner, name: names.get(String(inner.name)), args: renamed(inner.args) };
      }
      if (inner.k === 'name' && names.has(String(inner.n))) {
        return { ...inner, n: names.get(String(inner.n)) };
      }
      return undefined;
    });
  const old = tree.script.defs?.length ?? 0;
  const defs = (all.defs ?? []).map((def, i) => (i < old ? def : renamed(def)));
  return change(tree, (w) => {
    if (defs.length > 0) w.script.defs = structuredClone(defs);
    const at = w.end;
    if (w.sel && !w.car) {
      const { l, a, b } = w.sel;
      l.splice(a, b - a);
      at.l = l;
      at.i = a;
    }
    const put = w.insert(at, renamed(structuredClone(from.l)));
    w.sel = put.b > put.a ? put : null;
    w.car = null;
  });
}

/** The selection as a script of its own, with the saved blocks and rules it can
 *  use. */
export function pickedScript(tree: Tree): Script {
  const l = new Work(tree, false).picked;
  const defs = tree.script.defs ?? [];
  const used = new Set<string>();
  const look = (node: unknown) =>
    mapped(node, (inner) => {
      const name = inner.n === 'block' ? inner.name : inner.k === 'name' ? inner.n : null;
      if (typeof name === 'string' && !used.has(name)) {
        used.add(name);
        for (const def of defs) if (def.d !== 'note' && def.name === name) look(def);
      }
      return undefined;
    });
  look(l);
  const kept = defs.filter((def) => def.d !== 'note' && used.has(def.name));
  return { ...(kept.length > 0 ? { defs: kept } : {}), l };
}
