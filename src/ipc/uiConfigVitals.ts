// Your vitals options as the config holds them and as the bus carries
// them, and the events that bring a new pick or a new vitals text.

import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { VITALS_OPTIONS_CHANGED, VITALS_TEXT_CHANGED } from './events';
import type { UiConfig } from './uiConfig';

/** How the vitals under the panel's panes lay out. `rows` gives each
 *  vital its own row. `line` sets Health, Mana, and Moves side by side
 *  on one row. */
export const VITALS_DENSITIES = ['rows', 'line'] as const;

export type VitalsDensity = (typeof VITALS_DENSITIES)[number];

/** Coerce an unknown vitals density back to rows. */
export function normalizeVitalsDensity(value: unknown): VitalsDensity {
  return value === 'line' ? 'line' : 'rows';
}

/** What each vital's value shows. `current-max` reads `186 / 1020`,
 *  `current` reads `186`, and `percent` reads `18%`. */
export const VITALS_VALUES = ['current-max', 'current', 'percent'] as const;

export type VitalsValues = (typeof VITALS_VALUES)[number];

/** Coerce an unknown value form back to current and max. */
export function normalizeVitalsValues(value: unknown): VitalsValues {
  return value === 'current' || value === 'percent' ? value : 'current-max';
}

/** The meter under each vital. `line` is the 2 px meter, `bar` the
 *  4 px one, and `none` drops the meters and tightens the rows. */
export const VITALS_METERS = ['line', 'bar', 'none'] as const;

export type VitalsMeter = (typeof VITALS_METERS)[number];

/** Coerce an unknown meter back to the line. */
export function normalizeVitalsMeter(value: unknown): VitalsMeter {
  return value === 'bar' || value === 'none' ? value : 'line';
}

/** The styles, in the order the 0.99 gallery had. Rows and One line are the
 *  two densities, and vitals_style holds the others. */
export const VITALS_STYLES = [
  'health_first',
  'full_bars',
  'one_chart',
  'rows',
  'line',
  'ledger',
  'classic',
  'inset',
  'gauges',
  'pips',
  'bands',
  'ladders',
  'blocks',
  'traces',
  'ticks',
  'dashes',
  'dials',
  'rings',
  'vials',
  'orbs',
  'candles',
  'slats',
  'text',
] as const;

export type VitalsStyle = (typeof VITALS_STYLES)[number];

/** The styles vitals_style saves. Rows and One line stay in
 *  vitals_density, so a build without styles still reads your look. A
 *  build reads a name it does not know as none and draws your density.
 *  Mirrors VITALS_STYLES in src-tauri/src/profile/ui.rs. */
const SAVED_VITALS_STYLES = [
  'health_first',
  'full_bars',
  'one_chart',
  'ledger',
  'classic',
  'inset',
  'gauges',
  'pips',
  'bands',
  'ladders',
  'blocks',
  'traces',
  'ticks',
  'dashes',
  'dials',
  'rings',
  'vials',
  'orbs',
  'candles',
  'slats',
  'text',
] as const;

export type SavedVitalsStyle = (typeof SAVED_VITALS_STYLES)[number];

/** Coerce an unknown saved style back to null, which draws the
 *  density. */
export function normalizeVitalsStyle(value: unknown): SavedVitalsStyle | null {
  return SAVED_VITALS_STYLES.find((style) => style === value) ?? null;
}

/** The style your vitals draw in, the one you picked or else your
 *  density, so a player who never picks sees today's look. */
export function shownStyle(config: Pick<UiConfig, 'vitals_style' | 'vitals_density'>): VitalsStyle {
  return config.vitals_style ?? config.vitals_density;
}

/** Where your vitals show, under the panel's panes or in the status
 *  line. */
export const VITALS_PLACES = ['panel', 'status'] as const;

export type VitalsPlace = (typeof VITALS_PLACES)[number];

/** Coerce an unknown place back to the panel. */
export function normalizeVitalsPlace(value: unknown): VitalsPlace {
  return value === 'status' ? 'status' : 'panel';
}

/** Your vitals in today's order. */
export const VITALS = ['hp', 'mana', 'move'] as const;

export type Vital = (typeof VITALS)[number];

/** Keep each known vital once, in the order given, and add any missing
 *  after them in today's order. */
export function normalizeVitalsOrder(value: unknown): Vital[] {
  const given = Array.isArray(value) ? (value as unknown[]) : [];
  const kept: Vital[] = [];
  for (const name of [...given, ...VITALS]) {
    const vital = VITALS.find((v) => v === name);
    if (vital && !kept.includes(vital)) kept.push(vital);
  }
  return kept;
}

/** What vitals_off can hold, each vital and your opponent's row. */
export const VITALS_OFF = [...VITALS, 'opponent'] as const;

export type VitalOff = (typeof VITALS_OFF)[number];

/** Keep each known name once, in the order of VITALS_OFF. */
export function normalizeVitalsOff(value: unknown): VitalOff[] {
  const given = Array.isArray(value) ? (value as unknown[]) : [];
  return VITALS_OFF.filter((name) => given.includes(name));
}

/** Where your opponent's row sits in a fight. */
export const VITALS_OPPONENT_PLACES = ['top', 'bottom'] as const;

export type VitalsOpponent = (typeof VITALS_OPPONENT_PLACES)[number];

/** Coerce an unknown opponent place back to the top. */
export function normalizeVitalsOpponent(value: unknown): VitalsOpponent {
  return value === 'bottom' ? 'bottom' : 'top';
}

/** How your opponent shows in a fight. `row`, the default, gives it a
 *  row in the style of your vitals, and `chart` draws your health above
 *  a line and your opponent's below, one column a round. Mirrors
 *  VITALS_FIGHTS in src-tauri/src/profile/ui.rs. */
export const VITALS_FIGHTS = ['row', 'chart'] as const;

export type VitalsFight = (typeof VITALS_FIGHTS)[number];

/** Coerce an unknown way to show your opponent back to the row. */
export function normalizeVitalsFight(value: unknown): VitalsFight {
  return value === 'chart' ? 'chart' : 'row';
}

/** Each vital's color as an ANSI slot from 0 to 15. A vital left out
 *  takes Default. */
export type VitalsColors = Partial<Record<Vital, number>>;

/** Keep the colors of known vitals that name a slot from 0 to 15. */
export function normalizeVitalsColors(value: unknown): VitalsColors {
  const given = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const colors: VitalsColors = {};
  for (const vital of VITALS) {
    const slot = given[vital];
    if (typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot <= 15) {
      colors[vital] = slot;
    }
  }
  return colors;
}

/** Each vital's exact color, lowercase `#rrggbb`, in place of a slot. */
export type VitalsHex = Partial<Record<Vital, string>>;

/** Keep the hex colors of known vitals, each a lowercase `#rrggbb`. */
export function normalizeVitalsHex(value: unknown): VitalsHex {
  const given = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const colors: VitalsHex = {};
  for (const vital of VITALS) {
    const color = given[vital];
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) {
      colors[vital] = color.toLowerCase();
    }
  }
  return colors;
}

/** The color each vital draws in: an ANSI slot from 0 to 15, or an
 *  exact `#rrggbb`. A vital left out takes Default. */
export type VitalsPicks = Partial<Record<Vital, number | string>>;

/** The picks the vitals draw with. A hex color wins its vital's slot,
 *  and Theme colors only leaves a vital with a hex color on Default. */
export function vitalsPicksOf(
  slots: VitalsColors,
  hex: VitalsHex,
  themeOnly: boolean,
): VitalsPicks {
  const picks: VitalsPicks = {};
  for (const vital of VITALS) {
    const pick = hex[vital] === undefined ? slots[vital] : themeOnly ? undefined : hex[vital];
    if (pick !== undefined) picks[vital] = pick;
  }
  return picks;
}

/** Keep the picks of known vitals, a slot from 0 to 15 or a hex color. */
function normalizeVitalsPicks(value: unknown): VitalsPicks {
  return { ...normalizeVitalsColors(value), ...normalizeVitalsHex(value) };
}

/** The meters one vital can take, in the order Settings shows them.
 *  Mirrors VITAL_METERS in src-tauri/src/profile/ui.rs. */
export const VITAL_METERS = [
  'line',
  'bar',
  'ticks',
  'dashes',
  'blocks',
  'pips',
  'ladder',
  'band',
  'candle',
  'none',
  'dial',
  'ring',
  'orb',
  'vial',
  'slats',
] as const;

export type VitalMeter = (typeof VITAL_METERS)[number];

/** The size of one vital's number. */
export const VITAL_SIZES = ['small', 'medium', 'large'] as const;

export type VitalSize = (typeof VITAL_SIZES)[number];

/** The part of the row one vital uses. */
export const VITAL_WIDTHS = ['full', 'half', 'third'] as const;

export type VitalWidth = (typeof VITAL_WIDTHS)[number];

/** What you changed for one vital alone. A choice left out follows the
 *  design of all your vitals (src/panel/vitalTraits.ts). */
export interface VitalOwn {
  meter?: VitalMeter;
  /** Show the last minute as a small chart. */
  minute?: boolean;
  size?: VitalSize;
  width?: VitalWidth;
  values?: VitalsValues;
  /** The vital turns yellow below this percent, and never at 0. */
  warn?: number;
  /** The vital turns red below this percent, and never at 0. */
  low?: number;
}

export type VitalsEach = Partial<Record<Vital, VitalOwn>>;

/** Keep the known choices of known vitals, and drop a vital with
 *  nothing left. */
export function normalizeVitalsEach(value: unknown): VitalsEach {
  const given = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const each: VitalsEach = {};
  for (const vital of VITALS) {
    const raw = given[vital];
    if (!raw || typeof raw !== 'object') continue;
    const own = normalizeVitalOwn(raw as Record<string, unknown>);
    if (Object.keys(own).length > 0) each[vital] = own;
  }
  return each;
}

function normalizeVitalOwn(raw: Record<string, unknown>): VitalOwn {
  const own: VitalOwn = {};
  const meter = VITAL_METERS.find((m) => m === raw.meter);
  if (meter) own.meter = meter;
  if (typeof raw.minute === 'boolean') own.minute = raw.minute;
  const size = VITAL_SIZES.find((s) => s === raw.size);
  if (size) own.size = size;
  const width = VITAL_WIDTHS.find((w) => w === raw.width);
  if (width) own.width = width;
  const values = VITALS_VALUES.find((v) => v === raw.values);
  if (values) own.values = values;
  if (isLimit(raw.warn)) own.warn = raw.warn;
  if (isLimit(raw.low)) own.low = raw.low;
  return own;
}

function isLimit(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

/** How many earlier vitals texts Vosh keeps. */
const VITALS_TEXT_PREVIOUS = 2;

/** Drop blank and repeated texts and keep the newest two. */
export function normalizeVitalsTextPrevious(value: unknown): string[] {
  const given = Array.isArray(value) ? (value as unknown[]) : [];
  const kept: string[] = [];
  for (const text of given) {
    if (kept.length === VITALS_TEXT_PREVIOUS) break;
    if (typeof text === 'string' && text.length > 0 && !kept.includes(text)) kept.push(text);
  }
  return kept;
}

/** Every vitals choice the footer, the status line and the menu draw
 *  from, as one event payload, so a pick moves them together. The
 *  status line reads the values and the warning, never the meter. Your
 *  vitals text comes on its own event, rendered (src/ipc/vitals.ts). */
export interface VitalsOptions {
  /** The style shown, your pick or else your density. */
  style: VitalsStyle;
  place: VitalsPlace;
  order: Vital[];
  off: VitalOff[];
  opponent: VitalsOpponent;
  /** How your opponent shows in a fight. */
  fight: VitalsFight;
  /** What each vital draws in, with Theme colors only applied. */
  colors: VitalsPicks;
  values: VitalsValues;
  meter: VitalsMeter;
  /** Warn under two thirds and turn danger under one third, like the
   *  Group pane. Off keeps danger under 20 percent. */
  warn_thirds: boolean;
  /** Hide the panel's vitals while your prompt is pinned. */
  hide_when_pinned: boolean;
  /** Show each hit: the part a hit took stays pale for a moment. */
  hit: boolean;
  /** Color by how full, in place of the colors picked for each vital. */
  by_fill: boolean;
  /** The glyphs Blocks draws its bars with. */
  glyphs: VitalsGlyphs;
  /** What you changed for one vital alone. */
  each: VitalsEach;
}

/** The glyphs Blocks can draw its bars with. `blocks` fills cells and
 *  draws the last in eighths. The others draw a filled glyph and an
 *  empty one, as the June client did. Mirrors VITALS_GLYPHS in
 *  src-tauri/src/profile/ui.rs. */
export const VITALS_GLYPHS = [
  'blocks',
  'shade',
  'medium',
  'braille',
  'braille_thin',
  'line',
] as const;

export type VitalsGlyphs = (typeof VITALS_GLYPHS)[number];

/** Coerce unknown glyphs back to blocks. */
export function normalizeVitalsGlyphs(value: unknown): VitalsGlyphs {
  return VITALS_GLYPHS.find((glyphs) => glyphs === value) ?? 'blocks';
}

/** What Reset to default on the Vitals page puts back. Every vital
 *  on in today's order, green health and blue mana as a new install
 *  has them (NEW_INSTALL_VITALS_COLORS in src-tauri/src/profile/set.rs),
 *  your opponent on top, Current and max, Line, and the warning, Show each hit and Color by
 *  how full off, with Blocks in full blocks. Your style, where your
 *  vitals show and Hide vitals while your prompt is pinned stay as they
 *  are. */
export const DEFAULT_VITALS_CUSTOM: Pick<
  UiConfig,
  | 'vitals_order'
  | 'vitals_off'
  | 'vitals_colors'
  | 'vitals_hex'
  | 'vitals_theme_only'
  | 'vitals_opponent'
  | 'vitals_fight'
  | 'vitals_values'
  | 'vitals_meter'
  | 'vitals_warn_thirds'
  | 'vitals_hit'
  | 'vitals_by_fill'
  | 'vitals_glyphs'
  | 'vitals_each'
> = {
  vitals_order: [...VITALS],
  vitals_off: [],
  vitals_colors: { hp: 2, mana: 4 },
  vitals_hex: {},
  vitals_theme_only: false,
  vitals_opponent: 'top',
  vitals_fight: 'row',
  vitals_values: 'current-max',
  vitals_meter: 'line',
  vitals_warn_thirds: false,
  vitals_hit: false,
  vitals_by_fill: false,
  vitals_glyphs: 'blocks',
  vitals_each: {},
};

/** The fields of the config VitalsOptions reads. */
type VitalsFields =
  | 'vitals_style'
  | 'vitals_density'
  | 'vitals_place'
  | 'vitals_order'
  | 'vitals_off'
  | 'vitals_opponent'
  | 'vitals_fight'
  | 'vitals_colors'
  | 'vitals_hex'
  | 'vitals_theme_only'
  | 'vitals_values'
  | 'vitals_meter'
  | 'vitals_warn_thirds'
  | 'vitals_hide_when_pinned'
  | 'vitals_hit'
  | 'vitals_by_fill'
  | 'vitals_glyphs'
  | 'vitals_each';

/** The vitals options a config holds. */
export function vitalsOptionsOf(config: Pick<UiConfig, VitalsFields>): VitalsOptions {
  return {
    style: shownStyle(config),
    place: config.vitals_place,
    order: config.vitals_order,
    off: config.vitals_off,
    opponent: config.vitals_opponent,
    fight: config.vitals_fight,
    colors: vitalsPicksOf(config.vitals_colors, config.vitals_hex, config.vitals_theme_only),
    values: config.vitals_values,
    meter: config.vitals_meter,
    warn_thirds: config.vitals_warn_thirds,
    hide_when_pinned: config.vitals_hide_when_pinned,
    hit: config.vitals_hit,
    by_fill: config.vitals_by_fill,
    glyphs: config.vitals_glyphs,
    each: config.vitals_each,
  };
}

export const DEFAULT_VITALS_OPTIONS: VitalsOptions = vitalsOptionsOf({
  ...DEFAULT_VITALS_CUSTOM,
  // A profile that saved no color draws its vitals in none.
  vitals_colors: {},
  vitals_style: null,
  vitals_density: 'rows',
  vitals_place: 'panel',
  vitals_hide_when_pinned: true,
});

/** Read vitals options off the bus, filling anything missing or
 *  unknown with the defaults. */
export function normalizeVitalsOptions(raw: unknown): VitalsOptions {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    style: VITALS_STYLES.find((style) => style === o.style) ?? 'rows',
    place: normalizeVitalsPlace(o.place),
    order: normalizeVitalsOrder(o.order),
    off: normalizeVitalsOff(o.off),
    opponent: normalizeVitalsOpponent(o.opponent),
    fight: normalizeVitalsFight(o.fight),
    colors: normalizeVitalsPicks(o.colors),
    values: normalizeVitalsValues(o.values),
    meter: normalizeVitalsMeter(o.meter),
    warn_thirds: o.warn_thirds === true,
    hide_when_pinned: o.hide_when_pinned !== false,
    hit: o.hit === true,
    by_fill: o.by_fill === true,
    glyphs: normalizeVitalsGlyphs(o.glyphs),
    each: normalizeVitalsEach(o.each),
  };
}

/** Hear new vitals options, your style and every choice under Layout,
 *  Vitals, saved from Settings or the menu, or the ones a profile
 *  switch brings. */
export async function subscribeVitalsOptionsChanged(
  cb: (value: VitalsOptions) => void,
): Promise<UnlistenFn> {
  return listen<unknown>(VITALS_OPTIONS_CHANGED, (event) => {
    cb(normalizeVitalsOptions(event.payload));
  });
}

/** Your vitals text and the earlier ones, as one event payload. */
export type VitalsTextChange = Pick<
  UiConfig,
  'vitals_text' | 'vitals_text_previous' | 'vitals_script' | 'vitals_script_previous'
>;

export function vitalsTextOf(config: VitalsTextChange): VitalsTextChange {
  return {
    vitals_text: config.vitals_text,
    vitals_text_previous: config.vitals_text_previous,
    vitals_script: config.vitals_script,
    vitals_script_previous: config.vitals_script_previous,
  };
}

/** Hear a new vitals text, saved from Settings or the vitals text card,
 *  or the one a profile switch brings. */
export async function subscribeVitalsTextChanged(
  cb: (value: VitalsTextChange) => void,
): Promise<UnlistenFn> {
  return listen<unknown>(VITALS_TEXT_CHANGED, (event) => {
    const raw = event.payload as Partial<Record<keyof VitalsTextChange, unknown>> | null;
    cb({
      vitals_text: typeof raw?.vitals_text === 'string' ? raw.vitals_text : '',
      vitals_text_previous: normalizeVitalsTextPrevious(raw?.vitals_text_previous),
      vitals_script: typeof raw?.vitals_script === 'string' ? raw.vitals_script : null,
      vitals_script_previous: normalizeVitalsTextPrevious(raw?.vitals_script_previous),
    });
  });
}
