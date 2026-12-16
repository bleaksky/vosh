import { describe, expect, it } from 'vitest';
import { mix, parseHex, toHex } from '../theme/color';
import { findTheme, themeTokens } from '../theme/themes';
import { nativeThemeOf } from './terminalTheme';
import { echoBandFor, washFieldsFor } from './paneTheme';
import { ECHO_TINT } from './xterm/xtermWash';

// The band behind the echo of a command you send, which both renderers
// paint: xterm through its wash fields, the native grid through
// native_surface_set_echo_band.

const NIGHT = 'foxberry-night';

describe('echoBandFor', () => {
  const tokens = themeTokens(findTheme(NIGHT));

  it('draws no band for None', () => {
    expect(echoBandFor(NIGHT, true, { band: 'none', bandColor: '#e6e1f4' })).toBeNull();
  });

  it('takes the selected row color for Theme', () => {
    expect(echoBandFor(NIGHT, true, { band: 'theme', bandColor: null })).toBe(tokens.selrow);
  });

  it('carries the terminal ground a little toward the accent for Slight tint', () => {
    const ground = parseHex(nativeThemeOf(findTheme(NIGHT), true, false).background)!;
    const want = toHex(mix(ground, parseHex(tokens.accent)!, 0.14));
    expect(echoBandFor(NIGHT, true, { band: 'tint', bandColor: null })).toBe(want);
  });

  it('takes your color for Your own, or the theme band while you have none', () => {
    expect(echoBandFor(NIGHT, true, { band: 'own', bandColor: '#E6E1F4' })).toBe('#e6e1f4');
    expect(echoBandFor(NIGHT, true, { band: 'own', bandColor: null })).toBe(tokens.selrow);
  });

  it('gives xterm the band as the field of the echo signal', () => {
    // The echo mark store starts at its defaults, with no band.
    expect(washFieldsFor(NIGHT, true).has(ECHO_TINT)).toBe(false);
  });
});
