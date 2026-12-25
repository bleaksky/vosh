// The prompt card's decisions: which step it opens on, what its header
// and More menu offer, the copy that says where your codes came from,
// how the candidate box names each value, the rows the start list
// shows, how another game's numbers take names, and where the card sits
// over your prompt. Pure, so the components stay about layout.

import { profileDisplayName } from '../lib/characterProfiles';
import { listJoin, possessive } from '../lib/text';
import { startSources, type Source } from './blocks/starts';
import { parseSgrCells, textCells, type Cell } from '../terminal/sgrCells';
import type { SessionIdentity } from '../ipc/characters';
import type {
  PromptCapture,
  PromptCaptureCheck,
  PromptCaptureSource,
  PromptCheckRead,
  PromptConfig,
  PromptDesign,
  PromptLastSeen,
  PromptLineNumber,
  PromptPreset,
} from '../ipc/prompt';
import type { GamePromptSeen } from '../stores/gmcp/gamePromptStore';

/** The card's steps. `codes-entry` asks for your setting, `codes` reads
 *  the codes the game sent, `point` asks which line is your prompt on
 *  another game and `name` names its numbers, `start` is the start list
 *  on first use, and `rest` the card at rest on every later open. */
export type CardStep = 'codes-entry' | 'codes' | 'point' | 'name' | 'start' | 'rest';

/** True when the profile reads a prompt. */
export function hasCapture(capture: PromptCapture): boolean {
  return capture.kind !== 'none';
}

/** The pattern the old capture trigger left, which the codes replace. */
function isMigrated(capture: PromptCapture): boolean {
  return capture.kind === 'regex' && capture.source === 'migrated';
}

/** Where the card opens. With no capture it asks for one: on The
 *  Forsaken Lands it reads the codes the game sent, or asks for them
 *  when the game sent none this session, and on any other game it
 *  points at the line. The pattern your old capture trigger left counts
 *  as none there, so the codes replace it. Otherwise it rests. */
export function openingStep(input: {
  capture: PromptCapture;
  forsaken: boolean;
  gameSent: boolean;
}): CardStep {
  const { capture, forsaken, gameSent } = input;
  if (hasCapture(capture) && !(forsaken && isMigrated(capture))) return 'rest';
  if (!forsaken) return 'point';
  return gameSent ? 'codes' : 'codes-entry';
}

/** Where Use Forsaken Lands prompt codes… goes on another host: the
 *  codes the game sent this session, as on the game's own host, or your
 *  setting when it sent none. */
export function codeReaderStep(gameSent: boolean): CardStep {
  return openingStep({ capture: { kind: 'none' }, forsaken: true, gameSent });
}

export type MoreItemId = 'change-codes' | 'point' | 'use-codes' | 'forget';

export type MoreItem = { id: MoreItemId; label: string; danger?: boolean } | 'separator';

export const CHANGE_CODES = { id: 'change-codes', label: 'Change codes…' } as const;
export const POINT = { id: 'point', label: 'Point at the line instead…' } as const;
export const USE_CODES = { id: 'use-codes', label: 'Use Forsaken Lands prompt codes…' } as const;
export const FORGET = { id: 'forget', label: "Remove your game's prompt", danger: true } as const;

/** What More in the card's header offers. On The Forsaken Lands: Change
 *  codes… only when the game sent no prompt setting this session, then
 *  Point at the line instead…. On another game: the code reader. Then
 *  Remove your game's prompt after a separator, once the profile has a
 *  capture. The capture steps that read codes offer nothing, and
 *  pointing at the line offers no second way to point at it. */
export function moreItems(input: {
  step: CardStep;
  forsaken: boolean;
  gameSent: boolean;
  capture: PromptCapture;
}): MoreItem[] {
  const { step, forsaken, gameSent, capture } = input;
  if (step === 'codes' || step === 'codes-entry') return [];
  const items: MoreItem[] = [];
  if (forsaken) {
    if (!gameSent) items.push(CHANGE_CODES);
    if (step !== 'point' && step !== 'name') items.push(POINT);
  } else {
    items.push(USE_CODES);
  }
  if (hasCapture(capture)) {
    if (items.length > 0) items.push('separator');
    items.push(FORGET);
  }
  return items;
}

/** `Saved for` the logged in character when it owns the profile, else
 *  for the profile by its display name. */
export function savedForName(identity: SessionIdentity | null, active: string): string {
  const character = identity?.character?.trim();
  if (character && identity?.claimed_by === active) return `Saved for ${character}`;
  return `Saved for ${profileDisplayName(active)}`;
}

/** A time as #prompt says it, `5:04`, with no day half. */
export function clockTime(at: Date): string {
  const hour = at.getHours() % 12 || 12;
  return `${hour}:${String(at.getMinutes()).padStart(2, '0')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** The source line on the codes step while the game sent your codes. */
export function codesSourceLine(game: GamePromptSeen | null): string | null {
  if (!game) return null;
  const when = game.atLogin ? 'when you logged in' : `at ${clockTime(new Date(game.receivedAt))}`;
  return `The game sent these codes ${when}. If you change them in the game, Vosh uses the new ones.`;
}

/** Where Vosh saw your setting when the game sent none this session: the
 *  reply to prompt you typed today, or your log from an earlier day. */
export function lastSeenLine(seen: PromptLastSeen | null, now: Date): string | null {
  if (!seen?.at) return null;
  const at = new Date(seen.at);
  if (Number.isNaN(at.getTime())) return null;
  if (sameDay(at, now)) return `Vosh saw it when you typed prompt at ${clockTime(at)}.`;
  return `Vosh found it in your log from ${MONTHS[at.getMonth()]} ${at.getDate()}.`;
}

/** The title and body of the setting step: Vosh saw your setting, it
 *  shows the codes the profile holds for Change codes…, or it asks for
 *  your setting. */
export function entryCopy(seenLine: string | null, saved = false): { title: string; body: string } {
  if (seenLine) {
    return {
      title: 'Is this your prompt setting?',
      body: `${seenLine} It reads the codes, so you never write a pattern.`,
    };
  }
  if (saved) {
    return {
      title: 'Is this your prompt setting?',
      body: 'Vosh reads the codes, so you never write a pattern.',
    };
  }
  return {
    title: 'What is your prompt setting?',
    body: 'Type prompt in the game and Vosh reads the answer. You can also paste it here.',
  };
}

/** The capture Use these codes saves. */
export function savedCapture(
  report: { prompt: string; fprompt: string },
  source: PromptCaptureSource,
  seenAt: string,
): PromptCapture {
  return {
    kind: 'aabahran',
    prompt: report.prompt,
    fprompt: report.fprompt,
    follow_game: true,
    seen_at: seenAt,
    source,
  };
}

/** A capture saved for the first time in this profile: before it the
 *  profile read nothing, or only the pattern the old trigger left. */
export function firstCapture(was: PromptCapture): boolean {
  return was.kind === 'none' || (was.kind === 'regex' && was.source === 'migrated');
}

/** The table once the card saves capture `next`. The draw switch stays
 *  as you set it, so reading your prompt never starts drawing your own.
 *  Only Draw your prompt, the Settings switch, the palette or
 *  `#prompt draw on` turns it on. */
export function withCapture(config: PromptConfig, next: PromptCapture): PromptConfig {
  return { ...config, capture: next };
}

/** `at` as RFC 3339 local time with its offset, as the backend writes
 *  `seen_at`. */
export function localStamp(at: Date): string {
  const pad = (n: number) => String(Math.abs(Math.trunc(n))).padStart(2, '0');
  const offset = -at.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return (
    `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}` +
    `T${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}` +
    `${sign}${pad(offset / 60)}:${pad(offset % 60)}`
  );
}

// ---------------------------------------------------------------------
// The candidate box
// ---------------------------------------------------------------------

/** The candidate box's geometry: 10 above the first line, 17.5 per
 *  line, its names 4 under it in rows 15 tall and 2 apart, 6 between
 *  lines, 10.5 under the last. */
const BOX_TOP = 10;
const LINE_H = 17.5;
const NAME_GAP = 4;
const NAME_ROW = 15;
const NAME_ROW_GAP = 2;
const LINE_GAP = 6;
const BOX_BOTTOM = 10.5;
/** A name closer than this to the one before it takes the second row. */
const NAME_SPACE = 8;
/** The text's left edge in the box. */
export const BOX_TEXT_X = 10;

export interface PlacedLabel {
  /** The mark's index in the read. */
  mark: number;
  label: string;
  left: number;
  top: number;
  row: 0 | 1;
  warn: boolean;
}

export interface PlacedLabels {
  labels: PlacedLabel[];
  /** The top of each line in the box. */
  lineTops: number[];
  /** How many rows of names each line takes, 0 to 2. */
  nameRows: number[];
}

/** The cells before character `index` of `line`, a wide character two. */
export function cellsBefore(line: string, index: number): number {
  return textCells(Array.from(line).slice(0, index).join(''));
}

/** Where each name goes under the line it names: under its first
 *  character, `cellW` per cell from the box's text edge. A name that
 *  would come within 8 px of the one before it on the first row takes
 *  the second row. */
export function placeLabels(
  read: PromptCheckRead,
  cellW: number,
  measure: (label: string) => number,
): PlacedLabels {
  const lines = read.plain.split('\n');
  const labels: PlacedLabel[] = [];
  const nameRows: number[] = lines.map(() => 0);
  const lineTops: number[] = [];
  const rights: number[] = lines.map(() => Number.NEGATIVE_INFINITY);
  const perLine: PlacedLabel[][] = lines.map(() => []);
  read.marks.forEach((mark, index) => {
    const line = lines[mark.line] ?? '';
    const left = BOX_TEXT_X + cellsBefore(line, mark.start) * cellW;
    const width = measure(mark.label);
    const first = left >= rights[mark.line] + NAME_SPACE;
    if (first) rights[mark.line] = left + width;
    const row: 0 | 1 = first ? 0 : 1;
    nameRows[mark.line] = Math.max(nameRows[mark.line], row + 1);
    const placed: PlacedLabel = {
      mark: index,
      label: mark.label,
      left,
      top: 0,
      row,
      warn: mark.warn,
    };
    perLine[mark.line]?.push(placed);
    labels.push(placed);
  });
  let top = BOX_TOP;
  lines.forEach((_, i) => {
    lineTops.push(top);
    const namesTop = top + LINE_H + NAME_GAP;
    for (const label of perLine[i]) {
      label.top = namesTop + label.row * (NAME_ROW + NAME_ROW_GAP);
    }
    top += lineHeight(nameRows[i]) + LINE_GAP;
  });
  return { labels, lineTops, nameRows };
}

function lineHeight(rows: number): number {
  if (rows === 0) return LINE_H;
  return LINE_H + NAME_GAP + NAME_ROW + (rows > 1 ? NAME_ROW_GAP + NAME_ROW : 0);
}

/** The box's height for the lines and names placed. */
export function boxHeight(placed: PlacedLabels): number {
  const lines = placed.nameRows.reduce((sum, rows) => sum + lineHeight(rows), 0);
  return BOX_TOP + lines + LINE_GAP * Math.max(0, placed.nameRows.length - 1) + BOX_BOTTOM;
}

/** The rows of a prompt as the game sent it, as cells. */
export function readRows(read: PromptCheckRead): Cell[][] {
  const rows = parseSgrCells(read.raw);
  const lines = read.plain.split('\n');
  while (rows.length < lines.length) rows.push([]);
  return rows.slice(0, lines.length);
}

/** Each line's marks in cell columns. */
export function readMarks(read: PromptCheckRead): { from: number; to: number; warn: boolean }[][] {
  const lines = read.plain.split('\n');
  return lines.map((line, i) =>
    read.marks
      .filter((m) => m.line === i)
      .map((m) => ({
        from: cellsBefore(line, m.start),
        to: cellsBefore(line, m.end),
        warn: m.warn,
      })),
  );
}

/** The legend's two columns, filled down the first and then the second,
 *  the first taking the odd row. */
export function legendColumns<T>(rows: readonly T[]): [T[], T[]] {
  const half = Math.ceil(rows.length / 2);
  return [rows.slice(0, half), rows.slice(half)];
}

/** The note that names the immortal prefix the prompt shows. */
export function prefixNote(read: PromptCheckRead | null): string | null {
  if (!read) return null;
  const lines = read.plain.split('\n');
  const parts: string[] = [];
  for (const [field, word] of [
    ['wizi', 'Wizi'],
    ['incog', 'Incog'],
  ] as const) {
    const mark = read.marks.find((m) => m.field === field);
    if (!mark) continue;
    const value = Array.from(lines[mark.line] ?? '')
      .slice(mark.start, mark.end)
      .join('');
    parts.push(`(${word} ${value})`);
  }
  if (parts.length === 0) return null;
  const both = parts.length > 1;
  return `The game puts ${listJoin(parts)} in front. Vosh reads ${both ? 'those' : 'that'} too.`;
}

/** The note that says the codes replace the pattern your old capture
 *  trigger left. */
export function migratedNote(capture: PromptCapture): string | null {
  return isMigrated(capture) ? 'This replaces the pattern from your old capture trigger.' : null;
}

/** The match line, a sentence to a line beside the stepper. */
export function matchSentences(text: string): string[] {
  return text
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** The lines of the match copy: each sentence on its own line, so
 *  the fight count sits under the match, but the empty ring copy as one
 *  paragraph that wraps. */
export function matchLines(check: PromptCaptureCheck): string[] {
  return check.total === 0 ? [check.text] : matchSentences(check.text);
}

/** How the match line reads: a check for a clean match, a warn dot for a
 *  poor one, and nothing before the first prompt. */
export function matchTone(check: PromptCaptureCheck): 'ok' | 'warn' | 'none' {
  if (check.total === 0) return 'none';
  return check.matched > 0 && check.false_matches === 0 ? 'ok' : 'warn';
}

// ---------------------------------------------------------------------
// The start list
// ---------------------------------------------------------------------

/** A design to start from, in the older codes or as a script. */
export type StartRow = Pick<Source, 'id' | 'label' | 'text' | 'codes'>;

/** The rows of the start list, in order: Vosh's default, Yours and Your
 *  design before that, then the presets in their order, the designs other
 *  profiles hold for From another profile, and Start empty. */
export function startRows(
  presets: readonly PromptPreset[],
  config: PromptConfig,
  designs: readonly PromptDesign[],
): { rows: StartRow[]; others: StartRow[]; empty: StartRow | null } {
  const names = new Map<string, string>([
    ...presets.map(({ id, label }) => [id, label] as const),
    ...designs.map(
      ({ profile, display_name }) =>
        [`profile:${profile}`, `${possessive(profileDisplayName(display_name))} prompt`] as const,
    ),
  ]);
  const all = startSources(config, presets, designs).map(
    ({ id, label, text, codes }): StartRow => ({ id, label: names.get(id) ?? label, text, codes }),
  );
  const isOther = ({ id }: StartRow) => id.startsWith('profile:');
  return {
    rows: all.filter((row) => row.id !== 'empty' && !isOther(row)),
    others: all.filter(isOther),
    empty: all.find((row) => row.id === 'empty') ?? null,
  };
}

// ---------------------------------------------------------------------
// Naming another game's numbers
// ---------------------------------------------------------------------

export interface NumberButton {
  /** The number it names, the first of a pair. */
  index: number;
  label: string;
  aria: string;
}

/** One button under each pair of a value and its max, and under each
 *  number on its own, named for the value it reads. */
export function numberButtons(numbers: readonly PromptLineNumber[]): NumberButton[] {
  const out: NumberButton[] = [];
  numbers.forEach((n, i) => {
    if (n.max) return;
    const max = numbers[i + 1]?.max ? numbers[i + 1] : null;
    const named = n.name.length > 0 && !/^n\d+$/.test(n.name);
    const label = named ? n.label : n.name.length > 0 ? 'Name this number' : 'Left out';
    const what = max ? `${n.text} of ${max.text}` : n.text;
    const aria = named ? `${what} is ${n.label}` : `${what} is not named`;
    out.push({ index: i, label, aria });
  });
  return out;
}

/** The name buttons' geometry: the first row 35.5 down the box,
 *  each button 20 tall with its label 6 in from its left, a 2 px gap, a
 *  12 px chevron and 4 at its right, in a box 66 tall. A further row
 *  goes 2 under the one above, as the names on the codes step do. */
const NAME_BUTTON_TOP = 35.5;
const NAME_BUTTON_H = 20;
const NAME_BUTTON_ROW_GAP = 2;
const NAME_BUTTON_INSET = 6;
const NAME_BUTTON_CHROME = 6 + 2 + 12 + 4;
const NAME_BOX_H = 66;
/** A button closer than this to the one before it takes another row. Its
 *  own padding keeps the labels 14 px or more apart past the chevron. */
const NAME_BUTTON_SPACE = 4;

export interface PlacedNameButton {
  index: number;
  left: number;
  right: number;
  top: number;
}

/** Where each name button goes under the number it names: its label
 *  under the number's first cell, on the first row where it comes no
 *  closer than 4 px to the button before it, so the buttons for a
 *  Wizi, an Incog and the health beside them never draw over each other.
 *  Returns the box's height for the rows they take. */
export function placeNameButtons(
  buttons: readonly { index: number; col: number; label: string }[],
  cellW: number,
  measure: (label: string) => number,
): { buttons: PlacedNameButton[]; height: number } {
  const rights: number[] = [];
  const placed = buttons.map(({ index, col, label }) => {
    const left = BOX_TEXT_X + col * cellW - NAME_BUTTON_INSET;
    const right = left + measure(label) + NAME_BUTTON_CHROME;
    let row = rights.findIndex((edge) => left >= edge + NAME_BUTTON_SPACE);
    if (row < 0) row = rights.length;
    rights[row] = right;
    return {
      index,
      left,
      right,
      top: NAME_BUTTON_TOP + row * (NAME_BUTTON_H + NAME_BUTTON_ROW_GAP),
    };
  });
  const rows = Math.max(1, rights.length);
  return {
    buttons: placed,
    height: NAME_BOX_H + (rows - 1) * (NAME_BUTTON_H + NAME_BUTTON_ROW_GAP),
  };
}

/** The names of every number after naming the one at `index`, with its
 *  max when it is the first of a pair. An empty name leaves both out. */
export function namesFor(
  numbers: readonly PromptLineNumber[],
  index: number,
  name: string,
): string[] {
  const names = numbers.map((n) => n.name);
  names[index] = name;
  if (numbers[index + 1]?.max) names[index + 1] = name ? `max${name}` : '';
  return names;
}

export interface NameChoice {
  name: string;
  label: string;
  package?: string;
}

/** The name menu's choices: the vitals Vosh knows, then the values the
 *  game sends over GMCP that it has no name for. Other name… and Leave
 *  out follow them. */
export function nameChoices(gmcp: readonly { name: string; package: string }[]): NameChoice[][] {
  const known: NameChoice[] = [
    { name: 'hp', label: 'Health' },
    { name: 'mana', label: 'Mana' },
    { name: 'move', label: 'Moves' },
  ];
  const sent = gmcp.map((g) => ({ name: g.name, label: g.name, package: g.package }));
  return sent.length > 0 ? [known, sent] : [known];
}

// ---------------------------------------------------------------------
// Where the card sits
// ---------------------------------------------------------------------

/** How far above your prompt the card ends. */
const CARD_GAP = 4;
/** How far under the top of the terminal the card may reach. */
const CARD_TOP_MARGIN = 8;

/** Where the card ends, as CSS `bottom` from the window's bottom, and
 *  the most it may be tall. In the text and lifted it ends 4 px above
 *  the row right above your prompt's first row, so no row is cut in
 *  half next to the line you edit, and with no open row it sits as it
 *  would over a prompt on the last row. Pinned, it ends 4 px above the
 *  band's first row. */
export function cardAnchor(input: {
  pinned: boolean;
  /** The client y of the open row's first row. */
  promptTop: number | null;
  /** The client y of the terminal's last row. */
  lastRowTop: number;
  /** The client y of the pinned band's first row. */
  bandRowTop: number | null;
  cellH: number;
  /** The client y of the terminal area's top. */
  areaTop: number;
  viewportH: number;
}): { bottom: number; maxHeight: number } {
  const edge =
    input.pinned && input.bandRowTop !== null
      ? input.bandRowTop - CARD_GAP
      : (input.promptTop ?? input.lastRowTop) - input.cellH - CARD_GAP;
  return {
    bottom: input.viewportH - edge,
    maxHeight: Math.max(0, edge - (input.areaTop + CARD_TOP_MARGIN)),
  };
}

// ---------------------------------------------------------------------
// Where its menus open
// ---------------------------------------------------------------------

/** Where a menu opens from its button: under it with their right edges
 *  together (More), above it with their left edges together (Presets),
 *  above it with their right edges together (the preview), under it with
 *  their left edges together (a name), or beside a row (From another
 *  profile). */
export type MenuPlace = 'below-end' | 'above-start' | 'above-end' | 'below-start' | 'beside';

/** How far a menu sits from its button, and from the window's edge. */
const GAP = 4;
const EDGE = 8;

/** Where a menu `size` goes beside `anchor`, kept inside the window. A
 *  menu that opens above or below its button opens on the other side
 *  when its own side has no room for it and the other side has. With
 *  room on neither side, it opens on the side with more and scrolls in
 *  `maxHeight`, so it never covers its button. */
export function menuPosition(
  anchor: { left: number; top: number; right: number; bottom: number },
  size: { width: number; height: number },
  place: MenuPlace,
  viewport: { width: number; height: number },
): { left: number; top: number; maxHeight?: number } {
  let left: number;
  let top: number;
  let height = size.height;
  let maxHeight: number | undefined;
  if (place === 'beside') {
    left = anchor.right + GAP;
    top = anchor.top - 6;
  } else {
    left = place === 'below-end' || place === 'above-end' ? anchor.right - size.width : anchor.left;
    const roomAbove = anchor.top - GAP - EDGE;
    const roomBelow = viewport.height - EDGE - anchor.bottom - GAP;
    const wantsAbove = place === 'above-start' || place === 'above-end';
    const [own, other] = wantsAbove ? [roomAbove, roomBelow] : [roomBelow, roomAbove];
    let above = wantsAbove;
    if (own < height) {
      if (other >= height || other > own) above = !wantsAbove;
      const room = Math.max(0, Math.max(own, other));
      if (room < height) {
        height = room;
        maxHeight = room;
      }
    }
    top = above ? anchor.top - GAP - height : anchor.bottom + GAP;
  }
  const pos = {
    left: Math.max(EDGE, Math.min(left, viewport.width - size.width - EDGE)),
    top: Math.max(EDGE, Math.min(top, viewport.height - height - EDGE)),
  };
  return maxHeight === undefined ? pos : { ...pos, maxHeight };
}

/** The table once you pick `row` in the start list. Picking a start is
 *  how you ask Vosh to draw it, so drawing turns on. Same as the game
 *  follows the game from then on, and any other start is a design of your
 *  own. */
export function withStart(
  config: PromptConfig,
  { id, text, codes }: Pick<StartRow, 'id' | 'text' | 'codes'>,
): PromptConfig {
  const { script: _, ...rest } = config;
  const design = codes ? { template: text } : { script: text };
  return { ...rest, ...design, draw: true, mirror: id === 'game' };
}

/** What a request to open the card asks for: the view to open on, the
 *  design's parts or its text, or a step that tells Vosh what your
 *  game's prompt holds: your codes, the codes of The Forsaken Lands on
 *  another game, or pointing at the line. */
export type CardRequestView = 'design' | 'text' | StepView;
export type StepView = 'codes' | 'use-codes' | 'point';

/** A request to open the card, counted so the card, open already, hears
 *  the same request again, such as Edit the prompt as text… after you went
 *  back to the parts. */
export interface CardRequest {
  view: CardRequestView;
  at: number;
}

export function nextCardRequest(prev: CardRequest | null, view: CardRequestView): CardRequest {
  return { view, at: (prev?.at ?? 0) + 1 };
}

/** A sample cut to a column `column` px wide, as text-overflow ellipsis
 *  cuts it: whole when its cells fit, else the cells that fit with the
 *  ellipsis after them, with the hair a fit needs, and the column's
 *  whole width. */
export function sampleCut(
  total: number,
  cellW: number,
  column: number,
): { kept: number; width: number } {
  const round = (n: number) => Math.round(n * 100) / 100;
  if (total * cellW <= column + 0.01) return { kept: total, width: round(total * cellW) };
  return { kept: Math.max(0, Math.ceil(column / cellW - 1e-6) - 2), width: column };
}
