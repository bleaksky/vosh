import { useSyncExternalStore } from 'react';
import { getCurrentThemeId } from './theme';
import { findTheme, onCustomThemesChanged, type AppTheme, type XtermPalette } from './themes';

// The theme this window paints with, for a component that draws from
// its ANSI slots. applyTheme writes data-theme on the root on every
// apply, from this window, a broadcast, or a profile switch, so one
// observer hears them all. A new custom theme list can change the theme
// on screen without an apply, as when the game color fit Settings kept
// for it arrives, so the list is heard too. findTheme hands back the
// same object until the theme or the custom theme list changes, so the
// snapshot holds still between applies.
//
// Phosphor works its palette out from your glow color, so the same
// theme object draws new colors after a glow change. For a theme like
// that the snapshot is a copy taken with the palette it has now, and a
// new copy once the palette changes, so a view that keeps what it worked
// out from the theme works it out again.

function subscribe(cb: () => void): () => void {
  // A test page with no MutationObserver hears the theme list only.
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(cb);
  observer?.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  const stopList = onCustomThemesChanged(cb);
  return () => {
    observer?.disconnect();
    stopList();
  };
}

let held: { theme: AppTheme; xterm: XtermPalette; view: AppTheme } | null = null;

/** The theme on screen, a fresh copy each time a theme that works its
 *  palette out changes it. Exported for its test. */
export function activeThemeSnapshot(): AppTheme {
  const theme = findTheme(getCurrentThemeId());
  if (!Object.getOwnPropertyDescriptor(theme, 'xterm')?.get) return theme;
  const xterm = theme.xterm;
  if (held?.theme === theme && held.xterm === xterm) return held.view;
  const { chrome } = theme;
  const view: AppTheme = { ...theme, xterm, ...(chrome ? { chrome } : {}) };
  held = { theme, xterm, view };
  return view;
}

export function useActiveTheme(): AppTheme {
  return useSyncExternalStore(subscribe, activeThemeSnapshot, activeThemeSnapshot);
}
