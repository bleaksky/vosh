import { describe, expect, it } from 'vitest';
import { DEFAULT_GLASS_LOOK, glassLookOf, normalizeGlassLook } from './glassLook';
import { normalizeGlassBlur, normalizeGlassOpacity, normalizeShadeStrength } from './uiConfig';

describe('glass look', () => {
  it('reads a broadcast look and puts a default in for anything unknown', () => {
    expect(normalizeGlassLook(null)).toEqual(DEFAULT_GLASS_LOOK);
    expect(
      normalizeGlassLook({
        glass: 'terminal',
        opacity: 45,
        blur: 55,
        shade: 'edges',
        strength: 85,
        covers: 'window',
      }),
    ).toEqual({
      glass: 'terminal',
      opacity: 45,
      blur: 55,
      shade: 'edges',
      strength: 85,
      covers: 'window',
    });
    expect(
      normalizeGlassLook({ glass: 'frosted', blur: 'heavy', shade: 'top', covers: 'panel' }),
    ).toEqual(DEFAULT_GLASS_LOOK);
  });

  it('holds the opacity and the strength to their ranges in steps of 5', () => {
    expect(normalizeGlassOpacity(12)).toBe(30);
    expect(normalizeGlassOpacity(62)).toBe(60);
    expect(normalizeGlassOpacity(63)).toBe(65);
    expect(normalizeGlassOpacity(400)).toBe(100);
    expect(normalizeGlassOpacity('half')).toBe(70);
    expect(normalizeShadeStrength(-3)).toBe(0);
    expect(normalizeShadeStrength(101)).toBe(100);
    expect(normalizeShadeStrength(undefined)).toBe(60);
    expect(normalizeGlassBlur(0)).toBe(0);
    expect(normalizeGlassBlur(33)).toBe(35);
    expect(normalizeGlassBlur(250)).toBe(100);
    expect(normalizeGlassBlur('soft')).toBe(20);
  });

  it('takes the look from a config', () => {
    expect(
      glassLookOf({
        glass: 'panels',
        glass_opacity: 40,
        glass_blur: 0,
        shade: 'left',
        shade_strength: 25,
        shade_covers: 'terminal',
      }),
    ).toEqual({
      glass: 'panels',
      opacity: 40,
      blur: 0,
      shade: 'left',
      strength: 25,
      covers: 'terminal',
    });
  });
});
