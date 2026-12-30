// How a cell of the pinned prompt band looks: its colors, weight and
// lines, resolved the way the renderer in use draws the same cell in the
// text. xterm draws bold 30 to 37 in their bright colors and dim at half
// strength. The native grid brightens bold named colors too, darkens dim
// to 60 percent in linear light, and draws bright colors in the bold face
// only while Bright bold is on.

import {
  fromLinear,
  hexOrBlack,
  indexedRgb,
  luminance,
  toHex,
  toLinear,
  toRgba,
  type Rgb,
} from '../theme/color';
import { fxPieces } from './cellFx';
import type { Cell, CellAttrs, CellColor } from './sgrCells';

export interface BandEnv {
  /** The 16 ANSI colors in use, in ANSI order, as #rrggbb. */
  palette: readonly string[];
  /** The terminal's text and ground colors. */
  fg: string;
  bg: string;
  /** The selection token and the text drawn on it. */
  selection: string;
  selectionText: string;
  renderer: 'xterm' | 'native';
  /** Bright bold, which only the native grid follows. */
  brightBold: boolean;
}

export interface BandCellLook {
  color: string;
  /** A ground of its own, drawn over the band. Null keeps the band. */
  background: string | null;
  bold: boolean;
  italic: boolean;
  /** The underline, or null: its CSS line style, and its own color, or
   *  null for the text color. */
  underline: { style: UnderlineLine; color: string | null } | null;
  /** A strikethrough, which every renderer draws as one straight line in
   *  the text color, whatever the underline's kind and color. */
  strike: boolean;
  /** SGR 5. The pinned band hides the glyph and both lines in the
   *  hidden half, as xterm and the native grid do. */
  blink: boolean;
  /** What no terminal draws, on a piece that asks for it. */
  fx?: LookFx;
}

/** A glow, round ends and a flash, resolved for a cell. */
export interface LookFx {
  /** The piece, as its cells name it. */
  id: number;
  glow: 'soft' | 'strong' | null;
  /** The color the cell is filled with, which glows in place of the
   *  letters on it, or null. */
  fill: string | null;
  pill: boolean;
  /** The color it flashes in over its ground, or null. */
  flash: string | null;
}

/** A CSS text-decoration-style an underline draws in. */
export type UnderlineLine = 'solid' | 'double' | 'wavy' | 'dotted' | 'dashed';

/** The CSS text-decoration-line of a look's lines together, for a view
 *  that draws them plain, or undefined with none. */
export function decorationLine(look: BandCellLook): string | undefined {
  const lines = [look.underline && 'underline', look.strike && 'line-through'].filter(Boolean);
  return lines.length > 0 ? lines.join(' ') : undefined;
}

function colorRgb(color: CellColor, palette: readonly string[]): Rgb {
  switch (color.kind) {
    case 'named':
    case 'indexed':
      return indexedRgb(color.n, palette);
    case 'rgb':
      return { r: color.r, g: color.g, b: color.b };
  }
}

/** A bright ANSI color, 8 to 15, named or indexed. */
function isBright(color: CellColor | null): boolean {
  return color !== null && color.kind !== 'rgb' && color.n >= 8 && color.n <= 15;
}

/** Bold brightens 30 to 37 to 90 to 97 on both renderers. */
function brightened(color: CellColor | null, bold: boolean): CellColor | null {
  if (bold && color?.kind === 'named' && color.n < 8) return { kind: 'named', n: color.n + 8 };
  return color;
}

const UNDERLINE_STYLES: readonly UnderlineLine[] = [
  'solid',
  'solid',
  'double',
  'wavy',
  'dotted',
  'dashed',
];

export function resolveCell(attrs: CellAttrs, env: BandEnv): BandCellLook {
  const fgColor = brightened(attrs.fg, attrs.bold);
  let fg: Rgb = fgColor ? colorRgb(fgColor, env.palette) : hexOrBlack(env.fg);
  if (attrs.dim && env.renderer === 'native') {
    const dimmed = (c: number) => fromLinear(toLinear(c) * 0.6);
    fg = { r: dimmed(fg.r), g: dimmed(fg.g), b: dimmed(fg.b) };
  }
  const bgRgb: Rgb | null = attrs.bg ? colorRgb(attrs.bg, env.palette) : null;
  let color: string;
  let background: string | null;
  const { fx } = attrs;
  if (attrs.inverse) {
    color = toHex(bgRgb ?? hexOrBlack(env.bg));
    background = toHex(fg);
  } else {
    color = toHex(fg);
    background = bgRgb ? toHex(bgRgb) : null;
  }
  const fill = background;
  if (fx?.tint && background === null) {
    // See through, so it takes the band your prompt sits on.
    background = toRgba(inkRgb(fx.ink, fg, env), isDark(env.bg) ? 0.24 : 0.18);
  }
  if (attrs.dim && env.renderer === 'xterm') color = toRgba(hexOrBlack(color), 0.5);
  // xterm hides concealed text. The native grid draws it.
  if (attrs.hidden && env.renderer === 'xterm') color = 'transparent';
  const bold = env.renderer === 'native' && isBright(fgColor) ? env.brightBold : attrs.bold;
  // Both renderers draw each kind of underline in its own color.
  return {
    color,
    background,
    bold,
    italic: attrs.italic,
    underline:
      attrs.underline > 0
        ? {
            style: UNDERLINE_STYLES[attrs.underline],
            color: attrs.underlineColor ? toHex(colorRgb(attrs.underlineColor, env.palette)) : null,
          }
        : null,
    strike: attrs.strike,
    blink: attrs.blink,
    ...(fx && {
      fx: {
        id: fx.id,
        glow: fx.glow,
        fill,
        pill: fx.pill,
        flash: fx.flash ? flashColor(fill, inkRgb(fx.ink, fg, env), env) : null,
      },
    }),
  };
}

function isDark(ground: string): boolean {
  return luminance(hexOrBlack(ground)) < 0.4;
}

/** The color of the bar a cell is in, or `own` outside one. */
function inkRgb(ink: CellColor | null | undefined, own: Rgb, env: BandEnv): Rgb {
  if (ink === undefined) return own;
  return ink ? colorRgb(ink, env.palette) : hexOrBlack(env.fg);
}

/** What a cell flashes in: a filled one goes toward white on a dark
 *  ground and toward black on a light one, and the rest take the color
 *  of the piece. */
function flashColor(fill: string | null, ink: Rgb, env: BandEnv): string {
  if (fill === null) return toRgba(ink, 0.62);
  return isDark(env.bg) ? 'rgba(255, 255, 255, 0.6)' : 'rgba(0, 0, 0, 0.45)';
}

/** One row of the band as runs of cells that look alike, each with the
 *  column it starts at and how many columns it takes. */
export interface BandRun {
  col: number;
  cols: number;
  text: string;
  look: BandCellLook;
  /** Each character on its own, with its column, so glyphs a fallback
   *  font draws wider or narrower never shift the ones after them. */
  glyphs: BandGlyph[];
  /** The ends of a piece with round ends that this run holds. */
  ends?: { left: boolean; right: boolean };
  /** The gradient of its letters, for text drawn as one. */
  ink?: string;
}

export interface BandGlyph {
  col: number;
  cols: number;
  ch: string;
  /** Its own color, in a gradient. */
  color?: string;
}

/** A gradient from the left to the right, as CSS. */
const across = (from: string, to: string) => `linear-gradient(90deg, ${from}, ${to})`;

export function bandRuns(row: Cell[], env: BandEnv, limit: number): BandRun[] {
  const runs: BandRun[] = [];
  let col = 0;
  // Cells one code set share their attributes, so only the first resolves.
  let attrs: CellAttrs | null = null;
  let look: BandCellLook | null = null;
  let fx = false;
  for (const cell of row) {
    if (col >= limit) break;
    if (cell.ch === '') {
      col += 1;
      continue;
    }
    const last = runs[runs.length - 1];
    let same = true;
    if (look === null || cell.attrs !== attrs) {
      attrs = cell.attrs;
      look = resolveCell(attrs, env);
      fx ||= attrs.fx !== undefined;
      same = JSON.stringify(last?.look) === JSON.stringify(look) && !gradient(row[last.col], cell);
    }
    const glyph = { col, cols: cell.width, ch: cell.ch };
    if (same && last !== undefined && last.col + last.cols === col) {
      last.cols += cell.width;
      last.text += cell.ch;
      last.glyphs.push(glyph);
    } else {
      runs.push({ col, cols: cell.width, text: cell.ch, look, glyphs: [glyph] });
    }
    col += cell.width;
  }
  return fx ? drawFx(runs, row, env) : runs;
}

/** One of two cells side by side runs to a color the other does not. */
function gradient(a: Cell, b: Cell): boolean {
  const to = ({ attrs: { fx } }: Cell) => JSON.stringify([fx?.fgTo, fx?.bgTo]);
  return to(a) !== to(b);
}

/** `runs` with what their pieces have over the whole of them: a gradient
 *  from one end to the other, and round ends. */
function drawFx(runs: BandRun[], row: Cell[], env: BandEnv): BandRun[] {
  const pieces = fxPieces(row);
  return runs.map((run) => {
    const { attrs } = row[run.col];
    const { fx } = attrs;
    const piece = fx && pieces.get(fx.id);
    if (!fx || !piece) return run;
    const { start, cols } = piece;
    const drawn: BandRun = fx.pill
      ? {
          ...run,
          ends: { left: run.col === start, right: run.col + run.cols === start + cols },
        }
      : run;
    if (fx.fgTo === undefined && fx.bgTo === undefined) return drawn;
    const from = run.look;
    const to = resolveCell(
      {
        ...attrs,
        fg: fx.fgTo === undefined ? attrs.fg : fx.fgTo,
        bg: fx.bgTo === undefined ? attrs.bg : fx.bgTo,
      },
      env,
    );
    const share = (col: number, of: number) => (of > 0 ? (col - start) / of : 0);
    const look = { ...from };
    if (from.background && to.background && from.background !== to.background) {
      const at = (col: number) => blend(from.background!, to.background!, share(col, cols));
      look.background = across(at(run.col), at(run.col + run.cols));
      if (from.fx?.fill) look.fx = { ...from.fx, fill: at(run.col + run.cols / 2) };
    }
    if (from.color === to.color) return { ...drawn, look };
    const letter = (col: number) => blend(from.color, to.color, share(col, cols - 1));
    return {
      ...drawn,
      look,
      glyphs: run.glyphs.map((glyph) => ({ ...glyph, color: letter(glyph.col) })),
      ink: across(letter(run.col), letter(run.col + run.cols - 1)),
    };
  });
}

/** The color `share` of the way from one to the other. */
function blend(from: string, to: string, share: number): string {
  const part = Math.min(1, Math.max(0, share));
  if (part === 0) return from;
  if (part === 1) return to;
  return `color-mix(in srgb, ${to} ${Math.round(part * 1000) / 10}%, ${from})`;
}
