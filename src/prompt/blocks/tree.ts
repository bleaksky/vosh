// The script the Blocks editor works on, and every change it makes to it.
// A list of units is a line of blocks. An `if` holds one list for each of
// its arms, and the path to a list names the arms to go through.
//
// Each change copies the script, works on the copy, and tidies it: text
// with one look that ends up side by side joins, and text with nothing in
// it goes. The selection and the caret move with their blocks.

import type { Script, ScriptIf, ScriptPaint, ScriptText, ScriptUnit } from '../../ipc/promptScript';

/** The way to a list: the unit in each list above it, and its arm. */
export type Path = readonly (readonly [unit: number, arm: number])[];

/** The blocks from `a` up to `b` in a list. */
export interface Range {
  path: Path;
  a: number;
  b: number;
}

/** A place between two blocks of a list, before the one at `i`. With
 *  `o` it is inside the text at `i`, after that many characters. */
export interface Place {
  path: Path;
  i: number;
  o?: number;
}

export interface Tree {
  script: Script;
  sel: Range | null;
  car: Place | null;
}

/** The lists of an `if`, with the one for `else` last. */
export function arms(unit: ScriptIf): ScriptUnit[][] {
  return [...unit.arms.map((arm) => arm.l), ...(unit.other ? [unit.other] : [])];
}

/** The list a path leads to, or null when the script changed under it. */
export function listAt(script: Script, path: Path): ScriptUnit[] | null {
  let list: ScriptUnit[] | undefined = script.l;
  for (const [at, arm] of path) {
    const unit: ScriptUnit | undefined = list[at];
    list = unit?.t === 'if' ? arms(unit)[arm] : undefined;
    if (!list) return null;
  }
  return list;
}

/** The selected units. */
export function picked(tree: Tree): ScriptUnit[] {
  if (!tree.sel) return [];
  return listAt(tree.script, tree.sel.path)?.slice(tree.sel.a, tree.sel.b) ?? [];
}

/** The selected unit when there is just one. */
export function one(tree: Tree): ScriptUnit | null {
  const units = picked(tree);
  return units.length === 1 ? units[0] : null;
}

export function samePath(p: Path, q: Path): boolean {
  return p.length === q.length && p.every(([at, arm], i) => at === q[i][0] && arm === q[i][1]);
}

export function samePlace(p: Place | null, q: Place | null): boolean {
  return p === q || (!!p && !!q && p.i === q.i && p.o === q.o && samePath(p.path, q.path));
}

/** Two looks draw the same. */
export function sameLook(p: ScriptPaint, q: ScriptPaint): boolean {
  const flat = (st: ScriptPaint) =>
    JSON.stringify(
      Object.entries(st)
        .filter(([, v]) => v !== undefined && v !== false)
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  return flat(p) === flat(q);
}

/** A look that draws where a block starts and stops, so two blocks side
 *  by side are not one. */
function hasEnds(st: ScriptPaint): boolean {
  return !!(st.pill || st.fg_to || st.bg_to);
}

/** Every text and value in `units`, the ones inside each `if` too. */
export function eachDrawn(
  units: readonly ScriptUnit[],
  visit: (unit: Extract<ScriptUnit, { t: 'text' | 'val' }>) => void,
): void {
  for (const unit of units) {
    if (unit.t === 'if') for (const list of arms(unit)) eachDrawn(list, visit);
    else if (unit.t === 'text' || unit.t === 'val') visit(unit);
  }
}

/** A piece of the prompt or of a saved block has a look that no terminal
 *  has, so it shows only on the page. */
export function hasPageLook({ defs = [], l }: Script): boolean {
  let found = false;
  for (const units of [l, ...defs.flatMap((def) => (def.d === 'block' ? [def.l] : []))]) {
    eachDrawn(units, ({ st }) => {
      found ||= !!(st.glow || st.flash || st.tint || st.pill || st.fg_to || st.bg_to);
    });
  }
  return found;
}

/** Every unit with its place, each before the units inside it, which is
 *  how the backend counts them. */
export function eachUnit(
  script: Script,
  visit: (unit: ScriptUnit, path: Path, i: number, count: number) => void,
): void {
  let count = 0;
  const walk = (list: ScriptUnit[], path: Path) =>
    list.forEach((unit, i) => {
      visit(unit, path, i, count++);
      if (unit.t === 'if') arms(unit).forEach((inner, arm) => walk(inner, [...path, [i, arm]]));
    });
  walk(script.l, []);
}

export const text = (s: string, st: ScriptPaint = {}): ScriptText => ({ t: 'text', s, st });

/** A range or a place in the lists themselves, while a change works. */
interface Held {
  l: ScriptUnit[];
  a: number;
  b: number;
}

interface Spot {
  l: ScriptUnit[];
  i: number;
  o?: number;
}

interface Parent {
  l: ScriptUnit[];
  i: number;
  arm: number;
}

/** A change under way. `sel` and `car` point into the copy's own lists,
 *  so they hold while units before them come and go in other lists. */
export class Work {
  readonly script: Script;
  sel: Held | null = null;
  car: Spot | null = null;

  /** With `copy` false it is for reading only, over the tree itself. */
  constructor(tree: Tree, copy = true) {
    this.script = copy ? structuredClone(tree.script) : tree.script;
    if (tree.sel) {
      const l = listAt(this.script, tree.sel.path);
      if (l) this.sel = { l, a: tree.sel.a, b: tree.sel.b };
    }
    if (tree.car) this.car = this.spot(tree.car);
  }

  /** The place in this copy's lists. */
  spot(place: Place): Spot | null {
    const l = listAt(this.script, place.path);
    return l && { l, i: place.i, ...(place.o === undefined ? {} : { o: place.o }) };
  }

  held(range: Range): Held | null {
    const l = listAt(this.script, range.path);
    return l && { l, a: range.a, b: range.b };
  }

  /** The selected units. */
  get picked(): ScriptUnit[] {
    return this.sel ? this.sel.l.slice(this.sel.a, this.sel.b) : [];
  }

  get one(): ScriptUnit | null {
    return this.sel && this.sel.b - this.sel.a === 1 ? this.sel.l[this.sel.a] : null;
  }

  /** The `if` a list belongs to, or null for the prompt itself. */
  parent(list: ScriptUnit[]): Parent | null {
    let found: Parent | null = null;
    const walk = (l: ScriptUnit[]) =>
      l.forEach((unit, i) => {
        if (unit.t !== 'if' || found) return;
        arms(unit).forEach((inner, arm) => {
          if (inner === list) found = { l, i, arm };
          else walk(inner);
        });
      });
    walk(this.script.l);
    return found;
  }

  private path(list: ScriptUnit[]): Path | null {
    if (list === this.script.l) return [];
    const up = this.parent(list);
    const above = up && this.path(up.l);
    return above && up ? [...above, [up.i, up.arm]] : null;
  }

  /** Where new units go: the caret, after the selection, or the end. */
  get end(): Spot {
    if (this.car) return this.car;
    if (this.sel) return { l: this.sel.l, i: this.sel.b };
    return { l: this.script.l, i: this.script.l.length };
  }

  /** Put units at a place, inside a text by splitting it, and return the
   *  range they take. */
  insert(at: Spot, units: ScriptUnit[]): Held {
    let { i } = at;
    const inside = at.l[i];
    if (at.o !== undefined && inside?.t === 'text' && at.o > 0) {
      const rest = inside.s.slice(at.o);
      inside.s = inside.s.slice(0, at.o);
      i += 1;
      if (rest) at.l.splice(i, 0, text(rest, { ...inside.st }));
    }
    at.l.splice(i, 0, ...units);
    return { l: at.l, a: i, b: i + units.length };
  }

  /** The tree after the change. */
  done(): Tree {
    this.tidy(this.script.l);
    const sel = this.sel;
    let range: Range | null = null;
    if (sel) {
      const path = this.path(sel.l);
      const b = Math.min(sel.b, sel.l.length);
      if (path && sel.a < b) range = { path, a: sel.a, b };
    }
    const car = this.car;
    let place: Place | null = null;
    if (car) {
      const path = this.path(car.l);
      if (path) {
        place = { path, i: Math.min(car.i, car.l.length) };
        if (car.o !== undefined) place.o = car.o;
      }
    }
    return { script: this.script, sel: range, car: place };
  }

  /** Join text with one look and drop empty text, here and in every list
   *  inside. */
  private tidy(list: ScriptUnit[]): void {
    const out: ScriptUnit[] = [];
    // Where each unit went, and the characters its text now starts after.
    const to: number[] = [];
    const after: number[] = [];
    list.forEach((unit) => {
      const last = out[out.length - 1];
      if (
        unit.t === 'text' &&
        last?.t === 'text' &&
        (!unit.s || (sameLook(last.st, unit.st) && !hasEnds(unit.st)))
      ) {
        to.push(out.length - 1);
        after.push(last.s.length);
        last.s += unit.s;
        return;
      }
      if (last?.t === 'text' && last.s === '') {
        out.pop();
        for (let k = to.length - 1; k >= 0 && to[k] === out.length; k--) after[k] = 0;
      }
      to.push(out.length);
      after.push(0);
      out.push(unit);
    });
    if (out.length > 0) {
      const last = out[out.length - 1];
      if (last.t === 'text' && last.s === '') out.pop();
    }
    const { sel, car } = this;
    if (sel?.l === list && sel.b > sel.a) {
      const b = to[sel.b - 1];
      sel.a = to[sel.a] ?? out.length;
      sel.b = Math.min(out.length, (b ?? out.length - 1) + 1);
    }
    if (car?.l === list) {
      const { i, o } = car;
      const base = after[i] ?? 0;
      if (i < to.length) {
        car.i = to[i];
        if (o !== undefined || base > 0) car.o = base + (o ?? 0);
      } else {
        car.i = out.length;
        delete car.o;
      }
      if (out[car.i]?.t !== 'text') delete car.o;
    }
    list.splice(0, list.length, ...out);
    for (const unit of list) if (unit.t === 'if') for (const inner of arms(unit)) this.tidy(inner);
  }
}

/** The tree after `fn` changed a copy of it. */
export function change(tree: Tree, fn: (work: Work) => void): Tree {
  const work = new Work(tree);
  fn(work);
  return work.done();
}

/** Two places as one range: climb to the list they share. */
export function between(p: Place, q: Place): Range | null {
  const climb = ({ path, i }: Place): Range[] => {
    const all: Range[] = [{ path, a: i, b: i }];
    for (let at = path.length - 1; at >= 0; at--) {
      all.push({ path: path.slice(0, at), a: path[at][0], b: path[at][0] + 1 });
    }
    return all;
  };
  const others = climb(q);
  for (const from of climb(p)) {
    const to = others.find((other) => samePath(other.path, from.path));
    if (to) {
      const range = {
        path: from.path,
        a: Math.min(from.a, to.a),
        b: Math.max(from.b, to.b),
      };
      return range.b > range.a ? range : null;
    }
  }
  return null;
}

/** A place is inside one of the units of a range. */
export function within(place: Place, range: Range): boolean {
  return place.path.length > range.path.length && holds(range, place.path, place.i);
}

/** The unit at `i` of `path` is one of a range, or inside one. */
export function holds(range: Range, path: Path, i: number): boolean {
  if (path.length < range.path.length) return false;
  if (!samePath(path.slice(0, range.path.length), range.path)) return false;
  const at = path[range.path.length]?.[0] ?? i;
  return at >= range.a && at < range.b;
}

/** Move the units of a range to a place. A group never moves into
 *  itself, and a move that changes nothing is none. */
export function move(tree: Tree, from: Range, to: Place): Tree {
  const home = samePath(from.path, to.path) && to.i >= from.a && to.i <= from.b;
  if (home || within(to, from)) return tree;
  return change(tree, (w) => {
    const source = w.held(from);
    const target = w.spot(to);
    if (!source || !target) return;
    const units = source.l.splice(source.a, source.b - source.a);
    let { i } = target;
    if (target.l === source.l && i > source.a) i -= units.length;
    target.l.splice(i, 0, ...units);
    w.sel = { l: target.l, a: i, b: i + units.length };
    w.car = null;
  });
}

/** Move the selection one block left or right, out of its group past the
 *  last one. */
export function nudge(tree: Tree, by: -1 | 1): Tree {
  const { sel } = tree;
  const list = sel && listAt(tree.script, sel.path);
  if (!sel || !list) return tree;
  if (by < 0 ? sel.a === 0 : sel.b === list.length) {
    const up = sel.path[sel.path.length - 1];
    if (!up) return tree;
    return move(tree, sel, { path: sel.path.slice(0, -1), i: by < 0 ? up[0] : up[0] + 1 });
  }
  return move(tree, sel, { path: sel.path, i: by < 0 ? sel.a - 1 : sel.b + 1 });
}

/** Take the selection out and leave the caret in its place. */
export function remove(tree: Tree): Tree {
  if (!tree.sel) return tree;
  return change(tree, (w) => {
    if (!w.sel) return;
    const { l, a, b } = w.sel;
    l.splice(a, b - a);
    w.sel = null;
    w.car = { l, i: a };
  });
}

/** Put units in and select them. */
export function insert(tree: Tree, units: ScriptUnit[], at?: Place): Tree {
  return change(tree, (w) => {
    const spot = (at && w.spot(at)) ?? w.end;
    w.sel = w.insert(spot, units);
    w.car = null;
  });
}

/** Type a character. It replaces a selected text or a selection of
 *  several blocks, goes after a selected value or group, and then goes on
 *  in the text it started, which stays selected. */
export function type(tree: Tree, typed: string): Tree {
  return change(tree, (w) => {
    let look: ScriptPaint | null = null;
    if (w.sel && !w.car) {
      const { l, a, b } = w.sel;
      const only = w.one;
      if (only && only.t !== 'text') {
        w.car = { l, i: b };
      } else {
        const first = l[a];
        if (first.t === 'text') look = { ...first.st };
        l.splice(a, b - a);
        w.car = { l, i: a };
      }
    }
    const spot = w.end;
    const { l, i, o } = spot;
    const into = o === undefined ? undefined : l[i];
    const before = l[i - 1];
    if (into?.t === 'text' && o !== undefined) {
      into.s = into.s.slice(0, o) + typed + into.s.slice(o);
      w.car = { l, i, o: o + typed.length };
      w.sel = { l, a: i, b: i + 1 };
    } else if (!look && before?.t === 'text') {
      before.s += typed;
      w.car = { l, i: i - 1, o: before.s.length };
      w.sel = { l, a: i - 1, b: i };
    } else {
      const next = l[i];
      const st = look ?? (next?.t === 'text' ? { ...next.st } : {});
      l.splice(i, 0, text(typed, st));
      w.car = { l, i, o: typed.length };
      w.sel = { l, a: i, b: i + 1 };
    }
  });
}

/** Backspace, or Delete with `forward`. It takes the selection out, or
 *  the character beside the caret while you type in a text. Next to a
 *  group, or at the end of one, it selects the group first. */
export function erase(tree: Tree, forward: boolean): Tree {
  const { sel, car } = tree;
  if (!car) return sel ? remove(tree) : tree;
  const list = listAt(tree.script, car.path);
  if (!list) return tree;
  const here = car.o === undefined ? undefined : list[car.i];
  if (here?.t === 'text' && car.o !== undefined) {
    const at = forward ? car.o : car.o - 1;
    if (at >= 0 && at < here.s.length) {
      return change(tree, (w) => {
        const unit = w.car?.l[w.car.i];
        if (!w.car || unit?.t !== 'text') return;
        unit.s = unit.s.slice(0, at) + unit.s.slice(at + 1);
        if (unit.s) {
          w.car.o = at;
        } else {
          w.car = { l: w.car.l, i: w.car.i };
          w.sel = null;
        }
      });
    }
  }
  const at = forward ? (here ? car.i + 1 : car.i) : car.i - 1;
  const beside = list[at];
  if (!beside) {
    const up = car.path[car.path.length - 1];
    if (!up) return tree;
    return { ...tree, sel: { path: car.path.slice(0, -1), a: up[0], b: up[0] + 1 }, car: null };
  }
  if (beside.t === 'if') {
    return { ...tree, sel: { path: car.path, a: at, b: at + 1 }, car: null };
  }
  return change(tree, (w) => {
    const l = w.car?.l;
    if (!l) return;
    const unit = l[at];
    if (unit.t === 'text' && unit.s.length > 1) {
      unit.s = forward ? unit.s.slice(1) : unit.s.slice(0, -1);
      w.car = { l, i: at, o: forward ? 0 : unit.s.length };
      w.sel = { l, a: at, b: at + 1 };
    } else {
      l.splice(at, 1);
      w.car = { l, i: at };
      w.sel = null;
    }
  });
}

/** Select the block before or after the selection or the caret, going in
 *  and out of groups. With `grow` the selection grows to it instead. */
export function step(tree: Tree, by: -1 | 1, grow: boolean): Tree {
  const all: { path: Path; i: number }[] = [];
  eachUnit(tree.script, (unit, path, i) => {
    if (unit.t !== 'note') all.push({ path, i });
  });
  if (all.length === 0) return tree;
  const { sel, car } = tree;
  const at = (path: Path, i: number) =>
    all.findIndex((unit) => unit.i === i && samePath(unit.path, path));
  if (sel && grow) {
    const list = listAt(tree.script, sel.path);
    const edge = by < 0 ? sel.a - 1 : sel.b;
    if (!list || edge < 0 || edge >= list.length) return tree;
    return { ...tree, sel: { ...sel, ...(by < 0 ? { a: edge } : { b: edge + 1 }) }, car: null };
  }
  let next: number;
  if (sel) next = by < 0 ? at(sel.path, sel.a) - 1 : at(sel.path, sel.b - 1) + 1;
  else if (car) {
    const after = at(car.path, car.i);
    const before = at(car.path, car.i - 1);
    if (by < 0) next = before >= 0 ? before : after - 1;
    else next = after >= 0 ? after : before + 1;
  } else next = by < 0 ? all.length - 1 : 0;
  const to = all[Math.max(0, Math.min(all.length - 1, next))];
  return { ...tree, sel: { path: to.path, a: to.i, b: to.i + 1 }, car: null };
}
