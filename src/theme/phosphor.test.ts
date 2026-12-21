import { describe, expect, it } from 'vitest';
import { contrast, parseHex } from './color';
import {
  DEFAULT_PHOSPHOR_GLOW,
  glowAtHue,
  glowHue,
  normalizePhosphorGlow,
  phosphorPalette,
  PHOSPHOR_PRESETS,
} from './phosphor';

describe('phosphor', () => {
  it('draws the game colors in the glow, red and yellow aside, on a dark tinted ground', () => {
    for (const { glow } of PHOSPHOR_PRESETS) {
      const p = phosphorPalette(glow);
      expect(p.red).toBe('#ff5f56');
      expect(p.yellow).toBe('#ffd23f');
      const bg = parseHex(p.background)!;
      expect(Math.max(bg.r, bg.g, bg.b)).toBeLessThan(40);
      // Body text and every glow slot read on the ground.
      for (const slot of ['foreground', 'green', 'cyan', 'white', 'brightWhite'] as const) {
        expect(contrast(parseHex(p[slot])!, bg)).toBeGreaterThan(4.5);
      }
      // Bright slots draw stronger than their plain ones.
      const lum = (hex: string) => {
        const c = parseHex(hex)!;
        return c.r + c.g + c.b;
      };
      expect(lum(p.brightGreen)).toBeGreaterThan(lum(p.green));
      expect(lum(p.brightBlack)).toBeGreaterThan(lum(p.black));
    }
  });

  it('draws red and yellow in the glow too when you turn Keep red and yellow off', () => {
    for (const { glow } of PHOSPHOR_PRESETS) {
      const p = phosphorPalette(glow, false);
      const bg = parseHex(p.background)!;
      expect(p.red).not.toBe('#ff5f56');
      expect(p.yellow).not.toBe('#ffd23f');
      // Each takes the glow's hue, and still reads on the ground.
      for (const slot of ['red', 'yellow', 'brightRed', 'brightYellow'] as const) {
        expect(Math.abs(glowHue(p[slot]) - glowHue(glow))).toBeLessThanOrEqual(2);
        expect(contrast(parseHex(p[slot])!, bg)).toBeGreaterThan(4.5);
      }
      expect(p.green).toBe(phosphorPalette(glow).green);
    }
  });

  it('keeps a glow as hex and turns the dial into a glow and back', () => {
    expect(normalizePhosphorGlow('#FFB000')).toBe('#ffb000');
    expect(normalizePhosphorGlow('#ffb00')).toBe(DEFAULT_PHOSPHOR_GLOW);
    expect(normalizePhosphorGlow('amber')).toBe(DEFAULT_PHOSPHOR_GLOW);
    expect(normalizePhosphorGlow(undefined)).toBe(DEFAULT_PHOSPHOR_GLOW);
    for (const hue of [0, 40, 140, 200, 270]) {
      expect(Math.abs(glowHue(glowAtHue(hue)) - hue)).toBeLessThanOrEqual(1);
    }
    expect(glowHue('#7fd8ff')).toBe(198);
  });
});
