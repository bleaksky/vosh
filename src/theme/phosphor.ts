// Phosphor, a theme drawn in one color at several strengths on a dark
// ground tinted to match, as an old screen glows. The Glow color in
// Settings picks the color, saved as phosphor_glow. The game's colors
// become strengths of it, except red and yellow, which stay for danger
// and warnings. Brighter slots draw stronger, so bold and bright text
// still stand out.

import { parseHex, toHex, type Rgb } from './color';
import type { XtermPalette } from './themes';

/** The id of the Phosphor theme. */
export const PHOSPHOR_ID = 'phosphor';

/** The glow a profile starts with, Arctic. Rust holds the same default
 *  (default_phosphor_glow in profile/ui.rs). */
export const DEFAULT_PHOSPHOR_GLOW = '#7fd8ff';

/** The presets beside the Glow color dial. */
export const PHOSPHOR_PRESETS: readonly { label: string; glow: string }[] = [
  { label: 'Arctic', glow: '#7fd8ff' },
  { label: 'Green', glow: '#5cff8a' },
  { label: 'Amber', glow: '#ffb000' },
  { label: 'Violet', glow: '#c39bff' },
];

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function toHsl({ r, g, b }: Rgb): Hsl {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rr
      ? (gg - bb) / d + (gg < bb ? 6 : 0)
      : max === gg
        ? (bb - rr) / d + 2
        : (rr - gg) / d + 4;
  return { h: h * 60, s, l };
}

function fromHsl({ h, s, l }: Hsl): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

/** The hue of a glow, 0 to 360, for the dial. */
export function glowHue(glow: string): number {
  return Math.round(toHsl(parseHex(glow) ?? parseHex(DEFAULT_PHOSPHOR_GLOW)!).h);
}

/** The glow at `hue` with the strength of the presets, for the dial. */
export function glowAtHue(hue: number): string {
  return toHex(fromHsl({ h: ((hue % 360) + 360) % 360, s: 1, l: 0.72 }));
}

/** A valid glow as `#rrggbb`, else the default. */
export function normalizePhosphorGlow(raw: unknown): string {
  const rgb = typeof raw === 'string' ? parseHex(raw) : null;
  return rgb && /^#?[0-9a-f]{6}$/i.test(String(raw).trim()) ? toHex(rgb) : DEFAULT_PHOSPHOR_GLOW;
}

let glowNow = DEFAULT_PHOSPHOR_GLOW;
let redYellowNow = true;
let paletteNow: XtermPalette | null = null;
const glowListeners = new Set<() => void>();

/** The glow Phosphor draws in now. */
export function phosphorGlow(): string {
  return glowNow;
}

/** Draw Phosphor in `glow`, from the Glow color setting. Listeners hear
 *  a glow that moved. */
export function setPhosphorGlow(raw: unknown): void {
  const glow = normalizePhosphorGlow(raw);
  if (glow === glowNow) return;
  glowNow = glow;
  paletteNow = null;
  for (const listener of glowListeners) listener();
}

/** Keep red and yellow as their own colors, or draw them in the glow
 *  too, from the Keep red and yellow setting. Listeners hear a change. */
export function setPhosphorRedYellow(keep: boolean): void {
  if (keep === redYellowNow) return;
  redYellowNow = keep;
  paletteNow = null;
  for (const listener of glowListeners) listener();
}

/** Hear each new glow, and each change to Keep red and yellow. Returns
 *  the call that stops listening. */
export function onPhosphorGlowChanged(listener: () => void): () => void {
  glowListeners.add(listener);
  return () => {
    glowListeners.delete(listener);
  };
}

/** The palette of Phosphor in the glow it draws in now. The same object
 *  until the glow or Keep red and yellow changes. */
export function phosphorPaletteNow(): XtermPalette {
  paletteNow ??= phosphorPalette(glowNow, redYellowNow);
  return paletteNow;
}

/** The palette of Phosphor in `glow`. Red and yellow keep their own
 *  colors for danger and warnings, unless `keepRedYellow` is false, which
 *  draws them as strengths of the glow too, yellow the brightest. */
export function phosphorPalette(glow: string, keepRedYellow = true): XtermPalette {
  const { h, s } = toHsl(parseHex(glow) ?? parseHex(DEFAULT_PHOSPHOR_GLOW)!);
  // A gray glow has no hue to tint with, so it stays gray.
  const sat = Math.min(1, s);
  const at = (l: number, satShare = 1) => toHex(fromHsl({ h, s: sat * satShare, l }));
  return {
    background: at(0.05, 0.45),
    foreground: at(0.78),
    cursor: at(0.72),
    cursorAccent: at(0.05, 0.45),
    selectionBackground: at(0.24, 0.6),
    selectionForeground: at(0.94),
    black: at(0.14, 0.4),
    red: keepRedYellow ? '#ff5f56' : at(0.7),
    green: at(0.68),
    yellow: keepRedYellow ? '#ffd23f' : at(0.88),
    blue: at(0.56),
    magenta: at(0.62),
    cyan: at(0.72),
    white: at(0.76),
    brightBlack: at(0.4, 0.4),
    brightRed: keepRedYellow ? '#ff8a80' : at(0.78),
    brightGreen: at(0.82),
    brightYellow: keepRedYellow ? '#ffe680' : at(0.94),
    brightBlue: at(0.7),
    brightMagenta: at(0.76),
    brightCyan: at(0.86),
    brightWhite: at(0.95),
  };
}
