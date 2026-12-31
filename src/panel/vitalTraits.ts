import {
  type Vital,
  type VitalMeter,
  type VitalOwn,
  type VitalSize,
  type VitalsEach,
  type VitalsMeter,
  type VitalsOptions,
  type VitalsStyle,
  type VitalWidth,
} from '../ipc/uiConfigVitals';

// How one vital draws. Your design gives each vital a meter, a size, a
// width and a chart or none (designTraits), and what you changed for one
// vital goes over that (vitalTraits). While nothing differs the design
// draws all your vitals, as it always did. Once something does,
// vitalsPlan lays your vitals in rows, and each part of a row is a style
// that already draws those choices, or a cell (VitalCell.tsx). So a
// vital you did not change keeps its look, and a meter picked for every
// vital gives the style of that name. Kept pure for the unit tests.

export interface VitalTraits {
  meter: VitalMeter;
  /** Show the last minute as a small chart. */
  minute: boolean;
  size: VitalSize;
  width: VitalWidth;
}

/** The three looks made for the Vitals pane. */
export function isLook(style: VitalsStyle): boolean {
  return style === 'health_first' || style === 'full_bars' || style === 'one_chart';
}

/** The meter of each style that draws one mark for each vital. */
const OWN_METER: Partial<Record<VitalsStyle, VitalMeter>> = {
  full_bars: 'bar',
  classic: 'bar',
  inset: 'bar',
  gauges: 'bar',
  pips: 'pips',
  bands: 'band',
  ladders: 'ladder',
  blocks: 'blocks',
  candles: 'candle',
  ticks: 'ticks',
  dashes: 'dashes',
  traces: 'none',
  rings: 'ring',
  dials: 'dial',
  vials: 'vial',
  orbs: 'orb',
  slats: 'slats',
};

/** The styles that stand your vitals in columns. */
const COLUMNS: readonly VitalsStyle[] = ['line', 'ledger', 'dials', 'vials', 'orbs', 'slats'];

/** The column styles that head each vital with small capitals. */
const CAPS: readonly VitalsStyle[] = ['ledger', 'dials', 'vials', 'orbs', 'slats'];

/** The width of each of `count` vitals that share a row. */
function shareOf(count: number): VitalWidth {
  return count <= 1 ? 'full' : count === 2 ? 'half' : 'third';
}

/** What your design gives the vital at `index` of `count`. */
export function designTraits(
  { style, meter }: Pick<VitalsOptions, 'style' | 'meter'>,
  index: number,
  count: number,
): VitalTraits {
  if (style === 'health_first') {
    return index === 0
      ? { meter: 'line', minute: true, size: 'large', width: 'full' }
      : { meter: 'line', minute: false, size: 'small', width: count === 2 ? 'full' : 'half' };
  }
  if (style === 'one_chart') {
    return { meter: 'line', minute: true, size: 'medium', width: shareOf(count) };
  }
  return {
    meter: OWN_METER[style] ?? meter,
    minute: style === 'traces',
    size: style === 'ledger' ? 'medium' : 'small',
    width: COLUMNS.includes(style) ? shareOf(count) : 'full',
  };
}

/** How the vital at `index` of `count` draws, your changes over the
 *  design. */
export function vitalTraits(
  options: Pick<VitalsOptions, 'style' | 'meter' | 'each'>,
  vital: Vital,
  index: number,
  count: number,
): VitalTraits {
  const base = designTraits(options, index, count);
  const own = options.each[vital] ?? {};
  return {
    meter: own.meter ?? base.meter,
    minute: own.minute ?? base.minute,
    size: own.size ?? base.size,
    width: own.width ?? base.width,
  };
}

function sameTraits(a: VitalTraits, b: VitalTraits): boolean {
  return a.meter === b.meter && a.minute === b.minute && a.size === b.size && a.width === b.width;
}

/** The choices of `own` a new design replaces. Your number, your limits
 *  and your colors stay as you set them. */
export function withoutTraits(each: VitalsEach): VitalsEach {
  const kept: VitalsEach = {};
  for (const [vital, own] of Object.entries(each) as [Vital, VitalOwn][]) {
    const { meter: _m, minute: _n, size: _s, width: _w, ...rest } = own;
    if (Object.keys(rest).length > 0) kept[vital] = rest;
  }
  return kept;
}

/** `each` without a number form for any vital. */
export function withoutValues(each: VitalsEach): VitalsEach {
  const kept: VitalsEach = {};
  for (const [vital, own] of Object.entries(each) as [Vital, VitalOwn][]) {
    const { values: _values, ...rest } = own;
    if (Object.keys(rest).length > 0) kept[vital] = rest;
  }
  return kept;
}

/** `each` with the choices of `change` set for `vital`. A choice given
 *  as undefined goes back to the design. */
export function withOwn(
  each: VitalsEach,
  vital: Vital,
  change: { [K in keyof VitalOwn]: VitalOwn[K] | undefined },
): VitalsEach {
  const own = Object.fromEntries(
    Object.entries({ ...each[vital], ...change }).filter(([, value]) => value !== undefined),
  ) as VitalOwn;
  const { [vital]: _old, ...others } = each;
  return Object.keys(own).length > 0 ? { ...others, [vital]: own } : others;
}

/** Where a vital turns yellow and red, in percent. 0 is off. */
export interface VitalLimits {
  warn: number;
  low: number;
  /** Red holds until the vital goes back up to 25 percent, as the low
   *  mark of a vital always did under 20. */
  holds: boolean;
}

/** The limits of `vital`: yours, else those of its design. The looks
 *  made for the pane warn you about your health from two thirds and turn
 *  each vital red under one third. The others turn red under 20 percent,
 *  or follow the thirds for a profile that asked for it. */
export function limitsOf(
  { style, warn_thirds, each }: Pick<VitalsOptions, 'style' | 'warn_thirds' | 'each'>,
  vital: Vital,
): VitalLimits {
  const thirds = warn_thirds || isLook(style);
  const own = each[vital];
  return {
    warn: own?.warn ?? (warn_thirds || (isLook(style) && vital === 'hp') ? 67 : 0),
    low: own?.low ?? (thirds ? 34 : 20),
    holds: own?.low === undefined && !thirds,
  };
}

/** A style draws `keys`, side by side for a column style. */
export interface StylePart {
  kind: 'style';
  style: Exclude<VitalsStyle, 'text'>;
  /** The meter of Rows and Ledger. */
  meter: VitalsMeter;
  keys: Vital[];
  /** The part of the row it uses, in sixths. */
  span: number;
}

/** A cell draws one vital. */
export interface CellPart {
  kind: 'cell';
  key: Vital;
  traits: VitalTraits;
  span: number;
}

export type PlanPart = StylePart | CellPart;

/** One row of your vitals, its parts from left to right. */
export type PlanRow = PlanPart[];

const SPANS: Readonly<Record<VitalWidth, number>> = { full: 6, half: 3, third: 2 };

/** The style that draws a small vital on a row of its own with `meter`.
 *  Rows draws the bar thin, and the others draw it as the pill of
 *  Gauges. A round meter has none. */
function rowStyle(design: VitalsStyle, meter: VitalMeter): Exclude<VitalsStyle, 'text'> | null {
  switch (meter) {
    case 'line':
    case 'none':
      return 'rows';
    case 'bar':
      return design === 'rows' ? 'rows' : 'gauges';
    case 'ticks':
    case 'dashes':
    case 'blocks':
    case 'pips':
      return meter;
    case 'ladder':
      return 'ladders';
    case 'band':
      return 'bands';
    case 'candle':
      return 'candles';
    default:
      return null;
  }
}

/** The style that draws `traits` as a column under small capitals. */
function columnStyle(traits: VitalTraits): Exclude<VitalsStyle, 'text'> | null {
  if (traits.minute) return null;
  const { meter } = traits;
  if (traits.size === 'medium') {
    return meter === 'line' || meter === 'bar' || meter === 'none' ? 'ledger' : null;
  }
  if (traits.size === 'large') return null;
  return meter === 'dial'
    ? 'dials'
    : meter === 'vial'
      ? 'vials'
      : meter === 'orb'
        ? 'orbs'
        : meter === 'slats'
          ? 'slats'
          : null;
}

/** The style that draws one vital, or null for a cell. */
function styleOf(
  design: Exclude<VitalsStyle, 'text'>,
  traits: VitalTraits,
  base: VitalTraits,
): Exclude<VitalsStyle, 'text'> | null {
  // The first two draw each vital as a cell already, and One line drops
  // a name that a cell has the room for.
  if (design === 'health_first' || design === 'one_chart') return null;
  if (design !== 'line' && sameTraits(traits, base)) return design;
  if (traits.width !== 'full') return CAPS.includes(design) ? columnStyle(traits) : null;
  if (traits.size !== 'small') return null;
  if (traits.minute) return traits.meter === 'none' ? 'traces' : null;
  return rowStyle(design, traits.meter);
}

const isColumns = (style: VitalsStyle) => COLUMNS.includes(style);

/** The meter a style part of Rows or Ledger draws. */
function partMeter(meter: VitalMeter): VitalsMeter {
  return meter === 'bar' || meter === 'none' ? meter : 'line';
}

/** The rows your vitals `keys` draw in, or null while the design draws
 *  them all. */
export function vitalsPlan(
  options: Pick<VitalsOptions, 'style' | 'meter' | 'each'>,
  keys: readonly Vital[],
): PlanRow[] | null {
  const design = options.style;
  // Most profiles change no vital, so a look at the numbers ends here.
  if (design === 'text' || keys.every((key) => options.each[key] === undefined)) return null;
  const drawn = keys.map((key, i) => ({
    key,
    traits: vitalTraits(options, key, i, keys.length),
    base: designTraits(options, i, keys.length),
  }));
  if (drawn.every(({ traits, base }) => sameTraits(traits, base))) return null;
  const rows: PlanRow[] = [];
  for (const { key, traits, base } of drawn) {
    const style = styleOf(design, traits, base);
    const span = SPANS[traits.width];
    const row = rows.at(-1);
    const used = row ? row.reduce((sum, part) => sum + part.span, 0) : 6;
    if (style === null) {
      const part: CellPart = { kind: 'cell', key, traits, span };
      if (row && used + span <= 6) row.push(part);
      else rows.push([part]);
      continue;
    }
    const meter = partMeter(traits.meter);
    const same = (part: PlanPart | undefined): part is StylePart =>
      part?.kind === 'style' && part.style === style && part.meter === meter;
    // The rings of the vitals you did not change stay in one glyph.
    const rings = style === 'rings' ? rows.flat().find(same) : undefined;
    const last = row?.at(-1);
    if (rings) rings.keys.push(key);
    else if (isColumns(style) && row && used + span <= 6) {
      if (same(last)) {
        last.keys.push(key);
        last.span += span;
      } else row.push({ kind: 'style', style, meter, keys: [key], span });
    } else if (!isColumns(style) && same(last)) last.keys.push(key);
    else rows.push([{ kind: 'style', style, meter, keys: [key], span }]);
  }
  return rows;
}

/** Whether a cell of `design` heads its vital with small capitals. */
export function headsWithCaps(design: VitalsStyle): boolean {
  return CAPS.includes(design);
}
