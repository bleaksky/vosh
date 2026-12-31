import type { CSSProperties } from 'react';
import type { PromptShowState } from '../ipc/prompt';
import type { UiFields } from '../ipc/uiConfig';
import type {
  Vital,
  VitalOff,
  VitalsPicks,
  VitalsMeter,
  VitalsOptions,
  VitalsPlace,
  VitalsStyle,
  VitalsValues,
} from '../ipc/uiConfigVitals';
import type { CombatOpponent } from '../stores/gmcp/combatStore';
import { vitalPercent, type VitalSample, type Vitals } from '../stores/gmcp/vitalsStore';
import { ANSI_SLOTS } from '../theme/baseAnsi';
import type { ChromeTokens } from '../theme/chrome';
import { liftAtHue, mix, parseHex, toHex } from '../theme/color';
import type { XtermPalette } from '../theme/themes';
import { limitsOf, type VitalLimits } from './vitalTraits';

// How your vitals read in the panel footer and in the status line, from
// the rows under Settings, Vitals. Values picks
// the form of each number, Meter the line under it, and Warn before you
// run low the thresholds that color it. Kept pure for the unit tests.

/** A vital's color. Quiet at rest, warn in the middle third while Warn
 *  before you run low is on, danger when it runs low. Hidden while the
 *  game hides the value, a tertiary `?` that never warns. */
export type VitalTone = 'quiet' | 'warn' | 'danger' | 'hidden';

/** The Group pane's thirds, by whole percent: quiet from 67, warn from
 *  34, danger under 34. */
export function thirdsTone(pct: number): VitalTone {
  if (pct >= 67) return 'quiet';
  if (pct >= 34) return 'warn';
  return 'danger';
}

/** A vital's tone under its limits (limitsOf), by whole percent. While
 *  they hold, danger follows the vitals store's low latch in place of the
 *  red limit, under 20 percent until it climbs back to 25. A vital with
 *  no max stays quiet. */
export function vitalTone(
  current: number,
  max: number,
  low: boolean,
  limits: VitalLimits,
): VitalTone {
  if (max <= 0) return 'quiet';
  const pct = vitalPercent(current, max);
  if (limits.holds ? low : pct < limits.low) return 'danger';
  return pct < limits.warn ? 'warn' : 'quiet';
}

/** A vital's value in the form Values asks for: `186 / 1020`, `186`,
 *  or `18%` in whole percent. A vital with no max has no percent, so
 *  Percent shows the value alone. */
export function formatVital(values: VitalsValues, current: number, max: number): string {
  if (values === 'current') return String(current);
  if (values === 'percent') return max > 0 ? `${vitalPercent(current, max)}%` : String(current);
  return `${current} / ${max}`;
}

/** A vital the game hides, in the form Values asks for, with `?` for
 *  each number: `? / ?`, `?`, or `?%`. */
export function hiddenVital(values: VitalsValues): string {
  if (values === 'current') return '?';
  if (values === 'percent') return '?%';
  return '? / ?';
}

/** The widest a vital with this max reads, the vital at full. One line
 *  fits by it, so the row keeps its form while a value loses a digit in
 *  a fight. A hidden vital reads its hidden form. */
export function widestVital(values: VitalsValues, max: number, hidden = false): string {
  return hidden ? hiddenVital(values) : formatVital(values, max, max);
}

/** Meter fill in percent, unrounded so the meter moves smoothly. */
export function meterFill(current: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, (current / max) * 100));
}

/** How the vitals rows measure for a Meter choice, in CSS pixels. */
export interface VitalsGeometry {
  /** The row pitch. */
  row: number;
  /** Space above the 16 px text line inside a row. */
  rowTop: number;
  /** The meter's height. 0 draws no meter. */
  meter: number;
  /** Space between the text line and the meter. */
  meterGap: number;
  meterRadius: number;
  /** Space inside the footer above the first row and below the last. */
  padTop: number;
  padBottom: number;
}

const GEOMETRY: Record<VitalsMeter, VitalsGeometry> = {
  // The 2 px meter 1 px under the text on a 28 px pitch.
  line: { row: 28, rowTop: 4, meter: 2, meterGap: 1, meterRadius: 1, padTop: 8, padBottom: 11 },
  // Twice as thick and 2 px under the text, on the same pitch.
  bar: { row: 28, rowTop: 4, meter: 4, meterGap: 2, meterRadius: 2, padTop: 8, padBottom: 11 },
  // The panes' dense 22 px row with the text centered. 9 above and 13
  // below keep the text 12 and 16 from the footer's edges, as in Rows.
  none: { row: 22, rowTop: 3, meter: 0, meterGap: 0, meterRadius: 0, padTop: 9, padBottom: 13 },
};

export function vitalsGeometry(meter: VitalsMeter): VitalsGeometry {
  return GEOMETRY[meter];
}

/** The footer's height for `rows` rows, the 1 px line on top included.
 *  The footer holds this while it waits for your vitals, so logging in
 *  moves nothing. */
export function vitalsFooterHeight(geometry: VitalsGeometry, rows: number): number {
  return 1 + geometry.padTop + rows * geometry.row + geometry.padBottom;
}

/** The vitals you left on, in your order. */
export function vitalsOn(order: readonly Vital[], off: readonly VitalOff[]): Vital[] {
  return order.filter((vital) => !off.includes(vital));
}

/** The vitals the footer draws of the ones you left on (vitalsOn).
 *  Health always shows. Mana and Moves drop while the game sends no
 *  max for them, except while it hides your vitals, when it sends every
 *  max as 0. */
export function shownVitals(vitals: Vitals, on: readonly Vital[]): Vital[] {
  return on.filter((vital) => vitals.hidden || vital === 'hp' || vitals[maxOf(vital)] > 0);
}

/** Each vital's name in the footer. */
export const VITAL_LABELS: Record<Vital, string> = { hp: 'Health', mana: 'Mana', move: 'Moves' };
/** What your vitals say before the game sends any. */
export const VITALS_EMPTY = 'Your health, mana and moves show here.';

/** The short labels Classic and Inset write, as the first status bar
 *  did. */
export const VITAL_SHORT: Record<Vital, string> = { hp: 'HP', mana: 'MN', move: 'MV' };

/** Each style's name, as Settings and the vitals menu write it. */
export const VITALS_STYLE_LABELS: Readonly<Record<VitalsStyle, string>> = {
  health_first: 'Health first',
  full_bars: 'Full bars',
  one_chart: 'One chart',
  rows: 'Rows',
  line: 'One line',
  ledger: 'Ledger',
  classic: 'Classic',
  inset: 'Inset',
  gauges: 'Gauges',
  pips: 'Pips',
  bands: 'Bands',
  ladders: 'Ladders',
  blocks: 'Blocks',
  traces: 'Traces',
  ticks: 'Ticks',
  dashes: 'Dashes',
  dials: 'Dials',
  rings: 'Rings',
  vials: 'Vials',
  orbs: 'Orbs',
  candles: 'Candles',
  slats: 'Slats',
  text: 'Text',
};

/** The designs you can start from, as the vitals menu sets them apart
 *  with a line: the looks made for the pane, the rows and columns, the
 *  instruments, then Text. The other styles draw a profile that has one,
 *  and a meter picked for every vital gives them (vitalTraits.ts). */
export const VITALS_DESIGN_FAMILIES: readonly (readonly VitalsStyle[])[] = [
  ['health_first', 'full_bars', 'one_chart'],
  ['rows', 'gauges', 'line', 'ledger', 'classic', 'inset'],
  ['dials', 'rings'],
  ['text'],
];

export const VITALS_DESIGNS: readonly VitalsStyle[] = VITALS_DESIGN_FAMILIES.flat();

/** Each form of a number, as Settings and the vitals menu write it. */
export const VITALS_VALUES_LABELS: Readonly<Record<VitalsValues, string>> = {
  'current-max': 'Current and max',
  current: 'Current',
  percent: 'Percent',
};

/** What a pick of `style` saves. Rows and One line live in
 *  vitals_density, so an older build still reads them, and clear any
 *  style you picked before. While your vitals sit in the status line,
 *  Classic, Inset, Ticks and Dashes, which the status line draws too,
 *  set its style as well, so the pick shows where your vitals are. */
export function vitalsStylePick(style: VitalsStyle, place: VitalsPlace = 'panel'): UiFields {
  const fields: UiFields =
    style === 'rows' || style === 'line'
      ? { vitals_density: style, vitals_style: null }
      : { vitals_style: style };
  return { ...fields, ...statusFollows(style, place) };
}

/** The vitals styles the status line draws too. */
const STATUS_TOO = ['classic', 'inset', 'ticks', 'dashes'] as const;

/** The status line style a vitals pick or a move to the status line
 *  brings: Classic, Inset, Ticks or Dashes while your vitals sit
 *  there, else none. */
export function statusFollows(style: VitalsStyle, place: VitalsPlace): UiFields {
  return place === 'status' && (STATUS_TOO as readonly string[]).includes(style)
    ? { status_style: style as (typeof STATUS_TOO)[number] }
    : {};
}

/** One vital as every footer style draws it. */
export interface ShownVital {
  key: Vital;
  current: number;
  max: number;
  /** The form its number takes. */
  values: VitalsValues;
  /** The value in that form. */
  value: string;
  /** The widest the value reads, the vital at its max (widestVital). */
  widest: string;
  /** The mark's fill, null for an empty mark. */
  pct: number | null;
  tone: VitalTone;
}

/** The choices a row of a vital reads: the form of its number and its
 *  limits. */
export type RowOptions = Pick<VitalsOptions, 'values' | 'warn_thirds' | 'style' | 'each'>;

/** The vitals the footer draws (shownVitals), each in the Values form
 *  and the tone `options` ask for (vitalRows). */
export function shownRows(vitals: Vitals, on: readonly Vital[], options: RowOptions): ShownVital[] {
  return vitalRows(vitals, shownVitals(vitals, on), options);
}

/** Each of `keys` in the Values form and the tone `options` ask for. A
 *  hidden vital reads `?` over an empty mark and never warns. The
 *  status line draws every vital you left on this way, with or without
 *  a max. */
export function vitalRows(
  vitals: Vitals,
  keys: readonly Vital[],
  options: RowOptions,
): ShownVital[] {
  return keys.map((key) => {
    const current = vitals[key];
    const max = vitals[maxOf(key)];
    const values = options.each[key]?.values ?? options.values;
    const base = { key, current, max, values, widest: widestVital(values, max, vitals.hidden) };
    return vitals.hidden
      ? { ...base, value: hiddenVital(values), pct: null, tone: 'hidden' }
      : {
          ...base,
          value: formatVital(values, current, max),
          pct: meterFill(current, max),
          tone: vitalTone(current, max, vitals.low[key], limitsOf(options, key)),
        };
  });
}

/** The key of a vital's max in Char.Vitals. */
export function maxOf(vital: Vital): 'maxhp' | 'maxmana' | 'maxmove' {
  if (vital === 'hp') return 'maxhp';
  if (vital === 'mana') return 'maxmana';
  return 'maxmove';
}

/** How your opponent's health reads in the footer. */
export interface OpponentHealth {
  value: string;
  /** The meter's fill, null for an empty meter. */
  pct: number | null;
  /** The game withholds it, so it reads a quiet `?`. */
  hidden: boolean;
}

/** Your opponent's health: its percent, else the condition the game
 *  sends, else `?`. A health the game hides or sends nothing for reads
 *  `?` either way, so no style draws a blank. */
export function opponentHealth(
  combat: Pick<CombatOpponent, 'hp_pct' | 'condition' | 'hidden'>,
): OpponentHealth {
  if (!combat.hidden && combat.hp_pct !== null) {
    return { value: `${combat.hp_pct}%`, pct: combat.hp_pct, hidden: false };
  }
  if (!combat.hidden && combat.condition) {
    return { value: combat.condition, pct: null, hidden: false };
  }
  return { value: '?', pct: null, hidden: true };
}

/** The widest your opponent's health reads, at 100 percent, so a
 *  fight never moves a column. A condition or a `?` reads as itself. */
export function widestOpponentHealth(health: OpponentHealth): string {
  return health.pct === null ? health.value : '100%';
}

/** The contrast a vital's color holds on the panel, as a chat line's
 *  does (chatColors.ts). */
export const VITAL_COLOR_CONTRAST = 3;

/** The color each vital's label and mark draw in, for the vitals you
 *  gave one. A vital left out keeps the footer's own tones. */
export type VitalInks = Partial<Record<Vital, string>>;

/** The ground the footer draws on, from the theme's chrome tokens. */
export type VitalsGround = Pick<ChromeTokens, 'panel' | 'appearance'>;

/** Each color you picked for a vital, the play palette's
 *  slot lifted to 3:1 on the panel at its own hue, lighter on a dark
 *  theme and darker on a light one. Numbers never take it, so every
 *  value keeps the text color. A slot or panel that does not parse as
 *  hex draws as given. */
export function vitalInks(
  colors: VitalsPicks,
  palette: XtermPalette,
  ground: VitalsGround,
): VitalInks {
  const panel = parseHex(ground.panel);
  const dir = ground.appearance === 'dark' ? 1 : -1;
  const inks: VitalInks = {};
  for (const [vital, pick] of Object.entries(colors) as [Vital, number | string][]) {
    // A hex color is yours to the digit, so it draws as given.
    if (typeof pick === 'string') {
      inks[vital] = pick;
      continue;
    }
    const color = palette[ANSI_SLOTS[pick]];
    const rgb = parseHex(color);
    inks[vital] = rgb && panel ? toHex(liftAtHue(rgb, panel, VITAL_COLOR_CONTRAST, dir)) : color;
  }
  return inks;
}

/** The step of Color by how full a vital at `pct` percent draws in, as
 *  the first status bar did: green from 80, yellow from 60, orange from
 *  40, red from 20 and dark red under that. */
export type FillStep = 'green' | 'yellow' | 'orange' | 'red' | 'dark';

export function fillStep(pct: number): FillStep {
  if (pct >= 80) return 'green';
  if (pct >= 60) return 'yellow';
  if (pct >= 40) return 'orange';
  if (pct >= 20) return 'red';
  return 'dark';
}

/** The color of each `step` from the play palette, lifted to 3:1 on the
 *  panel as vitalInks lifts a pick. Orange sits halfway between the
 *  yellow and the red. Dark red is the red a third of the way to the
 *  panel, lifted back to 3:1 where that took it under, so it reads
 *  quieter than red and the label and number in it still read. */
export function fillColors(
  palette: XtermPalette,
  ground: VitalsGround,
): Readonly<Record<FillStep, string>> {
  const panel = parseHex(ground.panel);
  const dir = ground.appearance === 'dark' ? 1 : -1;
  const lift = (color: string) => {
    const rgb = parseHex(color);
    return rgb && panel ? toHex(liftAtHue(rgb, panel, VITAL_COLOR_CONTRAST, dir)) : color;
  };
  const green = lift(palette.green);
  const yellow = lift(palette.yellow);
  const red = lift(palette.red);
  const between = (a: string, b: string, t: number) => {
    const from = parseHex(a);
    const to = parseHex(b);
    return from && to ? toHex(mix(from, to, t)) : a;
  };
  return {
    green,
    yellow,
    orange: lift(between(yellow, red, 0.5)),
    red,
    dark: lift(between(red, ground.panel, 0.33)),
  };
}

/** `inks` with each of `rows` in its Color by how full step while
 *  `byFill` is on. A vital with no fill keeps its ink. */
export function inksByFill(
  inks: VitalInks,
  rows: readonly Pick<ShownVital, 'key' | 'pct'>[],
  byFill: boolean,
  palette: XtermPalette,
  ground: VitalsGround,
): VitalInks {
  if (!byFill) return inks;
  const colors = fillColors(palette, ground);
  const next: VitalInks = { ...inks };
  for (const row of rows) {
    if (row.pct !== null) next[row.key] = colors[fillStep(row.pct)];
  }
  return next;
}

/** How much each vital moved in your last Char.Vitals, from the one
 *  before it. A vital that held still is left out. */
export function vitalChanges(history: readonly VitalSample[]): Partial<Record<Vital, number>> {
  const last = history.at(-1);
  const before = history.at(-2);
  if (!last || !before) return {};
  const changes: Partial<Record<Vital, number>> = {};
  for (const vital of ['hp', 'mana', 'move'] as const) {
    const change = last.values[vital] - before.values[vital];
    if (change !== 0) changes[vital] = change;
  }
  return changes;
}

/** A change as Inset writes it: `▲ 12` for a gain and `▼ 30` for a
 *  loss, or nothing. */
export function changeText(change: number | undefined): string {
  if (!change) return '';
  return change > 0 ? `▲ ${change}` : `▼ ${-change}`;
}

/** A vital's value without its max, as a bar out of room writes it.
 *  Any other Values form, or a hidden vital, reads as it is. */
export function currentOnly(row: Pick<ShownVital, 'value' | 'current' | 'max' | 'tone'>): string {
  return row.tone !== 'hidden' && row.value === formatVital('current-max', row.current, row.max)
    ? String(row.current)
    : row.value;
}

/** The widest `row` reads without its max, its max alone, or its widest
 *  form while it shows no max. */
export function widestCurrent(
  row: Pick<ShownVital, 'value' | 'current' | 'max' | 'tone' | 'widest'>,
): string {
  return row.tone !== 'hidden' && row.value === formatVital('current-max', row.current, row.max)
    ? String(row.max)
    : row.widest;
}

/** A vital's percent, or nothing while the game hides it. */
export function percentText(row: Pick<ShownVital, 'pct' | 'tone'>): string {
  return row.pct === null || row.tone === 'hidden' ? '' : `${Math.round(row.pct)}%`;
}

export function changeClass(change: number | undefined): string {
  if (!change) return '';
  return change > 0 ? ' is-up' : ' is-down';
}

/** The color the Candles flame burns in: the palette's yellow on a dark
 *  theme, and a yellow leaning red on a light one, where the yellow
 *  alone reads brown. */
export function vitalsFlame(
  palette: XtermPalette,
  ground: Pick<VitalsGround, 'appearance'>,
): string {
  return ground.appearance === 'dark'
    ? palette.yellow
    : `color-mix(in oklab, ${palette.yellow} 45%, ${palette.red})`;
}

/** A vital's tone and color as the classes and the custom property
 *  the Ledger, Gauges and Pips rules in panel.css read: `is-low`,
 *  `is-warn` or `is-hidden` on `vitals-tone`, and `--vital-ink` for a
 *  color you picked. */
export function toneProps(
  tone: VitalTone,
  ink: string | undefined,
  className: string,
): { className: string; style?: CSSProperties } {
  const toned = tone === 'quiet' ? '' : ` is-${tone === 'danger' ? 'low' : tone}`;
  const classes = `${className} vitals-tone${toned}`;
  return ink
    ? { className: classes, style: { '--vital-ink': ink } as CSSProperties }
    : { className: classes };
}

/** Whether two names call the same mob, compared without case, as a
 *  target you set and the opponent Char.Combat names. */
export function sameMob(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** What the panel draws under its panes: every vital you left on, only
 *  your opponent's row in a fight, or nothing. With Show your vitals in
 *  on Status line it draws nothing and the panes reach the window's
 *  foot. While your prompt is pinned above the command line and Hide
 *  vitals while your prompt is pinned is on, it keeps the opponent row.
 *  Turning either off brings the vitals back. So does a pinned band with
 *  no prompt to show, with no capture or with prompts off in the game,
 *  since your vitals would then show nowhere. */
export function panelVitals(
  prompt: Pick<PromptShowState, 'show' | 'capture' | 'promptsOff'> | null,
  options: Pick<VitalsOptions, 'place' | 'hide_when_pinned'>,
): 'vitals' | 'opponent' | null {
  if (options.place === 'status') return null;
  const pinnedPrompt = prompt?.show === 'pinned' && prompt.capture && !prompt.promptsOff;
  return pinnedPrompt && options.hide_when_pinned ? 'opponent' : 'vitals';
}
