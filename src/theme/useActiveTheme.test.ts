import { describe, expect, it, vi } from 'vitest';
import { PHOSPHOR_ID, setPhosphorGlow } from './phosphor';
import { findTheme } from './themes';
import { activeThemeSnapshot } from './useActiveTheme';

// The theme on screen, set here without painting a window.
let current = 'gruvbox';
vi.mock('./theme', () => ({ getCurrentThemeId: () => current }));

describe('the theme a view draws from', () => {
  it('stays the same object for a theme with a stored palette', () => {
    current = 'gruvbox';
    expect(activeThemeSnapshot()).toBe(findTheme('gruvbox'));
    expect(activeThemeSnapshot()).toBe(activeThemeSnapshot());
  });

  it('is a new copy once the Phosphor glow moves, so a view redraws in it', () => {
    current = PHOSPHOR_ID;
    setPhosphorGlow('#7fd8ff');
    const arctic = activeThemeSnapshot();
    // It holds still while the glow does.
    expect(activeThemeSnapshot()).toBe(arctic);
    setPhosphorGlow('#c39bff');
    const violet = activeThemeSnapshot();
    expect(violet).not.toBe(arctic);
    expect(violet.xterm.brightBlack).not.toBe(arctic.xterm.brightBlack);
    expect(violet.xterm).toBe(findTheme(PHOSPHOR_ID).xterm);
    expect(violet.id).toBe(PHOSPHOR_ID);
    expect(violet.chrome?.accent).toBe('#c39bff');
  });
});
