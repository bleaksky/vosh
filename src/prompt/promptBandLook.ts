// The fill of your prompt's band and the look of the command line, from
// Settings, Input, put on the root for prompt.css. --prompt-band holds
// the fill the pinned band and the lifted bands of xterm draw, and
// data-prompt-band and data-line-look let the rings and the outline
// follow. The native grid draws lifted bands itself, so it takes the
// same fill as a color through nativeBandFill.

import type { LineLook } from '../ipc/uiConfigInput';
import { mix, parseHex, toHex } from '../theme/color';

/** The CSS fill of the band, or null for the theme's selected row. */
export function promptBandFill(look: Pick<LineLook, 'band' | 'bandColor'>): string | null {
  switch (look.band) {
    case 'tint':
      return 'color-mix(in srgb, var(--accent) 7%, var(--selrow))';
    case 'own':
      return look.bandColor;
    case 'none':
      return 'transparent';
    default:
      return null;
  }
}

/** Put the band fill and the line look on `root`. */
export function applyPromptBandLook(
  look: Pick<LineLook, 'band' | 'bandColor' | 'shape'>,
  root: HTMLElement = document.documentElement,
): void {
  const fill = promptBandFill(look);
  if (fill === null) root.style.removeProperty('--prompt-band');
  else root.style.setProperty('--prompt-band', fill);
  if (look.band === 'none') root.dataset.promptBand = 'none';
  else delete root.dataset.promptBand;
  if (look.shape === 'band') delete root.dataset.lineLook;
  else root.dataset.lineLook = look.shape;
}

/** The band fill as a color the native grid reads, from the theme's
 *  `selrow` and `accent`. Fully clear for None, so the grid draws no
 *  band and no ring. */
export function nativeBandFill(
  look: Pick<LineLook, 'band' | 'bandColor'>,
  tokens: { selrow: string; accent: string },
): string {
  if (look.band === 'none') return 'rgba(0, 0, 0, 0)';
  if (look.band === 'own' && look.bandColor) return look.bandColor;
  if (look.band === 'tint') {
    const row = parseHex(tokens.selrow);
    const accent = parseHex(tokens.accent);
    if (row && accent) return toHex(mix(row, accent, 0.07));
  }
  return tokens.selrow;
}
