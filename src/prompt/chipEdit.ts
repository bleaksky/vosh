// The prompt card's editor works on units: each character of a text
// part is one unit, and so is each value, the start and the end of a
// group, a line break and a push to the right edge. Codes alone draw
// nothing and have no unit. The caret sits between units, 0 before the
// first. Each edit is planned here as ops for the engine, with where
// the caret goes once the new design comes back: counted from the end,
// since an edit at the caret leaves every unit after it as it was. Pure,
// so PromptChips.tsx stays about the field.

import type {
  PromptColorChoice,
  PromptEditOp,
  PromptFormatChoice,
  PromptPiece,
  PromptPieceKind,
  PromptSpot,
  PromptStyleChoice,
  PromptWhen,
} from '../ipc/promptDesign';
import { NOWHERE, wholeGroups, type Pointing } from './promptPieces';

export type ChipPiece = Pick<
  PromptPiece,
  'piece' | 'kind' | 'literal' | 'text' | 'pair' | 'shows' | 'bold' | 'italic' | 'underline'
>;

export type UnitKind = 'char' | 'chip' | 'open' | 'end' | 'nl' | 'right';

/** One unit. `offset` and `ch` are a character's place in its text part
 *  and the character, 0 and '' for any other unit. */
export interface Unit {
  kind: UnitKind;
  piece: number;
  offset: number;
  ch: string;
}

/** The caret is `focus`. With `anchor` apart from it, the units between
 *  them are selected. */
export interface ChipSelection {
  anchor: number;
  focus: number;
}

/** What an edit sends, and where the selection goes once the new design
 *  comes back: the caret `fromEnd` units before the end, and the anchor
 *  `start` units after the start, or at the caret. */
export interface Plan {
  ops: PromptEditOp[];
  fromEnd: number;
  start?: number;
}

function unitKind(kind: PromptPieceKind): UnitKind | null {
  switch (kind) {
    case 'codes':
      return null;
    case 'text':
      return 'char';
    case 'if':
    case 'if_not':
      return 'open';
    case 'end':
      return 'end';
    case 'nl':
      return 'nl';
    case 'right':
      return 'right';
    default:
      return 'chip';
  }
}

/** The characters of a text part, each a whole code point. */
export function charsOf(piece: Pick<PromptPiece, 'literal'> | undefined): string[] {
  return Array.from(piece?.literal ?? '');
}

/** Every unit of a design, in order. */
export function unitsOf(pieces: readonly ChipPiece[]): Unit[] {
  const out: Unit[] = [];
  for (const p of pieces) {
    const kind = unitKind(p.kind);
    if (kind === null) continue;
    if (kind === 'char') {
      charsOf(p).forEach((ch, offset) => out.push({ kind, piece: p.piece, offset, ch }));
    } else {
      out.push({ kind, piece: p.piece, offset: 0, ch: '' });
    }
  }
  return out;
}

/** The selection's first unit and the unit past its last. */
export function rangeOf(sel: ChipSelection): [number, number] {
  return sel.anchor <= sel.focus ? [sel.anchor, sel.focus] : [sel.focus, sel.anchor];
}

/** The selection kept inside `count` units. */
export function clampSelection(sel: ChipSelection, count: number): ChipSelection {
  const keep = (n: number) => Math.max(0, Math.min(n, count));
  return { anchor: keep(sel.anchor), focus: keep(sel.focus) };
}

export function caretAt(at: number): ChipSelection {
  return { anchor: at, focus: at };
}

// ---------------------------------------------------------------------
// Spots and places
// ---------------------------------------------------------------------

/** The spot before unit `at`, where a span that starts there starts. */
function spotStart(units: readonly Unit[], pieces: readonly ChipPiece[], at: number): PromptSpot {
  const u = units[at];
  if (!u) return { piece: endPiece(units, pieces), offset: 0 };
  return { piece: u.piece, offset: u.kind === 'char' ? u.offset : 0 };
}

/** The spot past unit `at - 1`, where a span that ends there ends. */
function spotEnd(units: readonly Unit[], at: number): PromptSpot {
  const u = units[at - 1];
  if (!u) return { piece: 0, offset: 0 };
  return u.kind === 'char'
    ? { piece: u.piece, offset: u.offset + 1 }
    : { piece: u.piece + 1, offset: 0 };
}

/** The place past the last unit: after its piece, so codes that end
 *  the design stay last. */
function endPiece(units: readonly Unit[], pieces: readonly ChipPiece[]): number {
  const last = units[units.length - 1];
  return last ? last.piece + 1 : pieces.length;
}

/** Where the caret at `at` adds something: into the text on its left,
 *  else before the unit on its right. */
export function caretSpot(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  at: number,
): PromptSpot {
  return at > 0 ? spotEnd(units, at) : spotStart(units, pieces, at);
}

function midText(pieces: readonly ChipPiece[], s: PromptSpot): boolean {
  const p = pieces[s.piece];
  return p?.kind === 'text' && s.offset > 0 && s.offset < charsOf(p).length;
}

/** The splits that happen, each once, in order. */
function mids(pieces: readonly ChipPiece[], spots: readonly PromptSpot[]): PromptSpot[] {
  const seen = new Set<string>();
  return spots
    .filter((s) => midText(pieces, s))
    .filter((s) => {
      const key = `${s.piece}:${s.offset}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.piece - b.piece || a.offset - b.offset);
}

/** The place, between pieces, that spot `s` becomes once the text
 *  splits at every spot of `spots`. */
export function placeAfterSplit(
  pieces: readonly ChipPiece[],
  spots: readonly PromptSpot[],
  s: PromptSpot,
): number {
  const before = mids(pieces, spots).filter(
    (m) => m.piece < s.piece || (m.piece === s.piece && m.offset < s.offset),
  ).length;
  return s.offset === 0 ? s.piece + before : s.piece + 1 + before;
}

/** Each piece once the text splits at every spot of `spots`. */
export function splitPieces(
  pieces: readonly ChipPiece[],
  spots: readonly PromptSpot[],
): Pick<ChipPiece, 'kind' | 'shows'>[] {
  const cuts = mids(pieces, spots);
  return pieces.flatMap((p) => {
    const n = cuts.filter((m) => m.piece === p.piece).length;
    return Array.from({ length: n + 1 }, () => ({ kind: p.kind, shows: p.shows }));
  });
}

/** Units `a` to `b` as pieces once the text splits at their ends: the
 *  first piece and the one past the last. */
function span(units: readonly Unit[], pieces: readonly ChipPiece[], a: number, b: number) {
  const from = spotStart(units, pieces, a);
  const to = spotEnd(units, b);
  const split = [from, to];
  return {
    split,
    first: placeAfterSplit(pieces, split, from),
    end: placeAfterSplit(pieces, split, to),
  };
}

function batch(split: PromptSpot[], ops: PromptEditOp[]): PromptEditOp {
  return { op: 'batch', split, ops };
}

// ---------------------------------------------------------------------
// Edits
// ---------------------------------------------------------------------

/** Take out units `a` to `b`. */
export function cutPlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  a: number,
  b: number,
): Plan | null {
  if (a >= b) return null;
  const s = span(units, pieces, a, b);
  if (s.end <= s.first) return null;
  return {
    ops: [batch(s.split, [{ op: 'cut', from: s.first, to: s.end - 1 }])],
    fromEnd: units.length - b,
  };
}

/** Put what `make` adds at the caret, in place of a selection. */
function addPlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  make: (at: number) => PromptEditOp,
): Plan {
  const [a, b] = rangeOf(sel);
  const fromEnd = units.length - b;
  if (a < b) {
    const s = span(units, pieces, a, b);
    return {
      ops: [batch(s.split, [{ op: 'cut', from: s.first, to: s.end - 1 }, make(s.first)])],
      fromEnd,
    };
  }
  const spot = caretSpot(units, pieces, a);
  return { ops: [batch([spot], [make(placeAfterSplit(pieces, [spot], spot))])], fromEnd };
}

/** Typing `text`: it joins the text on the caret's left, else the text
 *  on its right, else it starts a text part of its own. */
export function typePlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  text: string,
): Plan | null {
  if (text === '') return null;
  const [a, b] = rangeOf(sel);
  if (a < b) return addPlan(units, pieces, sel, (at) => ({ op: 'insert_text', at, text }));
  const fromEnd = units.length - a;
  const left = units[a - 1];
  if (left?.kind === 'char') {
    const chars = charsOf(pieces[left.piece]);
    chars.splice(left.offset + 1, 0, text);
    return { ops: [{ op: 'set_text', piece: left.piece, text: chars.join('') }], fromEnd };
  }
  const right = units[a];
  if (right?.kind === 'char' && right.offset === 0) {
    const chars = charsOf(pieces[right.piece]);
    return { ops: [{ op: 'set_text', piece: right.piece, text: text + chars.join('') }], fromEnd };
  }
  const at = placeAfterSplit(pieces, [], caretSpot(units, pieces, a));
  return { ops: [{ op: 'insert_text', at, text }], fromEnd };
}

/** A line break or a push to the right edge at the caret. */
export function breakPlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  kind: 'nl' | 'right',
): Plan {
  return addPlan(units, pieces, sel, (at) =>
    kind === 'nl' ? { op: 'insert_nl', at } : { op: 'insert_right', at },
  );
}

/** A value at the caret. */
export function valuePlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  field: string,
  format?: PromptFormatChoice,
): Plan {
  return addPlan(units, pieces, sel, (at) =>
    format ? { op: 'insert_field', at, field, format } : { op: 'insert_field', at, field },
  );
}

/** Design text, from a copy or anywhere, at the caret. A line of plain
 *  text that ends becomes a line break. */
export function pastePlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  text: string,
): Plan | null {
  const template = text.replace(/\r\n?/g, '\n').replace(/\n/g, '%{nl}').replace(/\t/g, ' ');
  if (template === '') return null;
  return addPlan(units, pieces, sel, (at) => ({ op: 'paste', at, template }));
}

/** Backspace: the selection, else the unit, word or line before the
 *  caret. */
export function backPlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  how: 'unit' | 'word' | 'line',
): Plan | null {
  const [a, b] = rangeOf(sel);
  if (a < b) return cutPlan(units, pieces, a, b);
  const from = how === 'word' ? wordStart(units, a) : how === 'line' ? lineStart(units, a) : a - 1;
  return from < 0 ? null : cutPlan(units, pieces, from, a);
}

/** Delete: the selection, else the unit, word or line after the
 *  caret. */
export function forwardPlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  how: 'unit' | 'word' | 'line',
): Plan | null {
  const [a, b] = rangeOf(sel);
  if (a < b) return cutPlan(units, pieces, a, b);
  const to = how === 'word' ? wordEnd(units, a) : how === 'line' ? lineEnd(units, a) : a + 1;
  return to > units.length ? null : cutPlan(units, pieces, a, to);
}

/** The selection widened to whole groups, so a group never gets only
 *  its start or its end. */
export function wholeUnits(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  a: number,
  b: number,
): [number, number] {
  b = Math.min(b, units.length);
  if (a >= b) return [a, b];
  const [from, to] = wholeGroups(pieces, units[a].piece, units[b - 1].piece);
  let start = a;
  let end = b;
  if (from < units[a].piece)
    start = Math.max(
      0,
      units.findIndex((u) => u.piece >= from),
    );
  if (to > units[b - 1].piece) {
    const past = units.findIndex((u) => u.piece > to);
    end = past < 0 ? units.length : past;
  }
  return [start, end];
}

/** Show the selection only while `when` holds, as one group. The
 *  selection widens to whole groups, and stays on the new group. */
export function whenPlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  when: PromptWhen,
  field?: string,
): Plan | null {
  const [a, b] = wholeUnits(units, pieces, ...rangeOf(sel));
  if (a >= b) return null;
  const s = span(units, pieces, a, b);
  const op: PromptEditOp =
    field === undefined
      ? { op: 'set_when_all', from: s.first, to: s.end - 1, when }
      : { op: 'set_when_all', from: s.first, to: s.end - 1, when, field };
  return { ops: [batch(s.split, [op])], start: a, fromEnd: units.length - b };
}

/** One color on the selected words and values, on their text, ground
 *  or underline. */
export function colorPlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  color: PromptColorChoice,
  layer: 'fg' | 'bg' = 'fg',
): Plan | null {
  const [a, b] = rangeOf(sel);
  if (a >= b) return null;
  const s = span(units, pieces, a, b);
  const after = splitPieces(pieces, s.split);
  const ops: PromptEditOp[] = [];
  for (let i = s.first; i < s.end; i++) {
    if (!after[i]?.shows) continue;
    ops.push(
      layer === 'bg'
        ? { op: 'set_color', piece: i, color, background: true }
        : { op: 'set_color', piece: i, color },
    );
  }
  if (ops.length === 0) return null;
  return { ops: [batch(s.split, ops)], start: a, fromEnd: units.length - b };
}

/** Whether every part of the selection that shows has `style`. */
export function allHave(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  style: 'bold' | 'italic' | 'underline',
): boolean {
  const [a, b] = rangeOf(sel);
  const touched = new Set(units.slice(a, b).map((u) => u.piece));
  const shown = [...touched].map((i) => pieces[i]).filter((p) => p?.shows);
  return shown.length > 0 && shown.every((p) => p[style]);
}

/** Bold, italic or underline on the selection, or off when every part
 *  of it already has it. */
export function stylePlan(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
  style: 'bold' | 'italic' | 'underline',
): Plan | null {
  const [a, b] = rangeOf(sel);
  if (a >= b) return null;
  const s = span(units, pieces, a, b);
  const on = !allHave(units, pieces, sel, style);
  const choice: PromptStyleChoice = style;
  return {
    ops: [
      batch(s.split, [{ op: 'set_style_all', from: s.first, to: s.end - 1, style: choice, on }]),
    ],
    start: a,
    fromEnd: units.length - b,
  };
}

/** The selection once the design `plan` made comes back with `count`
 *  units. */
export function landed(plan: Plan, count: number): ChipSelection {
  const focus = Math.max(0, count - plan.fromEnd);
  return { anchor: plan.start ?? focus, focus };
}

// ---------------------------------------------------------------------
// Moving the caret
// ---------------------------------------------------------------------

function isSpace(u: Unit | undefined): boolean {
  return u?.kind === 'char' && /\s/u.test(u.ch);
}

function isWord(u: Unit | undefined): boolean {
  return u?.kind === 'char' && /[\p{L}\p{N}_]/u.test(u.ch);
}

/** The start of the word before `at`. A value is a word of its own. */
export function wordStart(units: readonly Unit[], at: number): number {
  let i = at;
  while (i > 0 && isSpace(units[i - 1])) i--;
  if (i > 0 && units[i - 1].kind !== 'char') return i - 1;
  const word = isWord(units[i - 1]);
  while (
    i > 0 &&
    units[i - 1].kind === 'char' &&
    !isSpace(units[i - 1]) &&
    isWord(units[i - 1]) === word
  ) {
    i--;
  }
  return i;
}

/** The end of the word after `at`. */
export function wordEnd(units: readonly Unit[], at: number): number {
  let i = at;
  while (i < units.length && isSpace(units[i])) i++;
  if (i < units.length && units[i].kind !== 'char') return i + 1;
  const word = isWord(units[i]);
  while (
    i < units.length &&
    units[i].kind === 'char' &&
    !isSpace(units[i]) &&
    isWord(units[i]) === word
  ) {
    i++;
  }
  return i;
}

/** The start of the line of your design the caret is on. */
export function lineStart(units: readonly Unit[], at: number): number {
  let i = at;
  while (i > 0 && units[i - 1].kind !== 'nl') i--;
  return i;
}

/** The end of the line the caret is on, before its line break. */
export function lineEnd(units: readonly Unit[], at: number): number {
  let i = at;
  while (i < units.length && units[i].kind !== 'nl') i++;
  return i;
}

/** The units of the group whose start or end is unit `at`: its start to
 *  past its end, or to the end of the design when it has no end. */
export function groupUnits(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  at: number,
): [number, number] | null {
  const u = units[at];
  if (!u || (u.kind !== 'open' && u.kind !== 'end')) return null;
  const open = u.kind === 'open' ? u.piece : pieces[u.piece]?.pair;
  if (open === null || open === undefined) return null;
  const close = pieces[open]?.pair ?? pieces.length;
  const start = units.findIndex((x) => x.piece === open);
  const endAt = units.findIndex((x) => x.piece === close);
  return [start, endAt < 0 ? units.length : endAt + 1];
}

// ---------------------------------------------------------------------
// The card's pick
// ---------------------------------------------------------------------

/** The part the card shows the settings of for a selection: the part at
 *  the caret, the one part selected, or several as whole groups. */
export function pointingOf(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
): Pointing {
  const [a, b] = rangeOf(sel);
  if (a === b) {
    const near = [units[a - 1], units[a]].find((u) => u?.kind === 'char' || u?.kind === 'chip');
    return near ? { picked: near.piece, caret: null } : NOWHERE;
  }
  const first = units[a]?.piece;
  const last = units[b - 1]?.piece;
  if (first === undefined || last === undefined) return NOWHERE;
  if (first === last) return { picked: first, caret: null };
  const [from, to] = wholeGroups(pieces, first, last);
  return from === to ? { picked: from, caret: null } : { picked: from, caret: null, last: to };
}

/** The selection for a part picked elsewhere, as on your prompt: its
 *  units, or the caret where it sits when it has none. Null with
 *  nothing picked. */
export function selectionOf(units: readonly Unit[], pointing: Pointing): ChipSelection | null {
  if (pointing.picked !== null) {
    const from = pointing.picked;
    const to = pointing.last ?? from;
    const inside = units.flatMap((u, i) => (u.piece >= from && u.piece <= to ? [i] : []));
    if (inside.length > 0) return { anchor: inside[0], focus: inside[inside.length - 1] + 1 };
    const past = units.findIndex((u) => u.piece > to);
    return caretAt(past < 0 ? units.length : past);
  }
  if (pointing.caret !== null) {
    const place = pointing.caret;
    const past = units.findIndex((u) => u.piece >= place);
    return caretAt(past < 0 ? units.length : past);
  }
  return null;
}

// ---------------------------------------------------------------------
// Copy
// ---------------------------------------------------------------------

/** The design text of the selection, for the clipboard: whole parts as
 *  they are written, with their codes, the words of a part cut short
 *  alone, and a group's start and end only when both are in it. */
export function copyText(
  units: readonly Unit[],
  pieces: readonly ChipPiece[],
  sel: ChipSelection,
): string {
  const [a, b] = rangeOf(clampSelection(sel, units.length));
  if (a >= b) return '';
  const first = units[a].piece;
  const last = units[b - 1].piece;
  const inside = (i: number) => i >= first && i <= last;
  let out = '';
  for (let i = first; i <= last; i++) {
    const p = pieces[i];
    if (!p) continue;
    if (p.kind === 'text') {
      const chosen = units.slice(a, b).filter((u) => u.piece === i);
      out +=
        chosen.length === charsOf(p).length
          ? p.text
          : chosen
              .map((u) => u.ch)
              .join('')
              .replace(/%/g, '%%');
    } else if (p.kind === 'if' || p.kind === 'if_not' || p.kind === 'end') {
      if (p.pair !== null && inside(p.pair)) out += p.text;
    } else {
      out += p.text;
    }
  }
  return out;
}

/** The word unit `at` sits in, for a double click: a run of letters and
 *  digits, a run of spaces, or the one unit. */
export function wordAt(units: readonly Unit[], at: number): [number, number] {
  const u = units[at];
  if (!u || u.kind !== 'char') return [at, at + 1];
  const same = (x: Unit | undefined) =>
    x?.kind === 'char' && isWord(x) === isWord(u) && isSpace(x) === isSpace(u);
  if (!isWord(u) && !isSpace(u)) return [at, at + 1];
  let a = at;
  let b = at + 1;
  while (a > 0 && same(units[a - 1])) a--;
  while (b < units.length && same(units[b])) b++;
  return [a, b];
}

/** What a value's chip reads: its name, with the form it shows when
 *  that form is not the plain value, such as Health bar or Health %. */
export function chipName(piece: Pick<PromptPiece, 'label' | 'format'>): string {
  switch (piece.format) {
    case 'bar':
    case 'inset':
    case 'classic':
      return `${piece.label} bar`;
    case 'pct':
    case 'pct_game':
    case 'percent':
      return `${piece.label} %`;
    case 'cur_max':
      return `${piece.label} and max`;
    case 'max':
      return `Max ${piece.label.toLowerCase()}`;
    default:
      return piece.label;
  }
}
