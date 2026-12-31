import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { UiConfig } from '../../ipc/uiConfig';
import { vitalsOptionsOf } from '../../ipc/uiConfigVitals';
import { vitalsSnapshotGet } from '../../ipc/vitals';
import { isMacPlatform } from '../../lib/shortcuts';
import {
  readPanelFace,
  readPanelGameFace,
  textWidth,
  usePanelFaceVersion,
} from '../../panel/panelFace';
import { panelFontFamily } from '../../panel/panelFont';
import { panelWidthOf, usePanelLayout } from '../../panel/panelLayoutStore';
import { resolvePanelSize } from '../../panel/panelSize';
import { panelWidthFloor } from '../../panel/paneLayout';
import type { MeasureText } from '../../panel/vitalsLedgerFit';
import { textCols } from '../../panel/vitalsTextFit';
import {
  inksByFill,
  shownRows,
  vitalInks,
  vitalsFlame,
  vitalsOn,
  type VitalInks,
  type VitalsGround,
} from '../../panel/vitalsView';
import { useBandEnv } from '../../prompt/useBandEnv';
import type { BandEnv } from '../../terminal/bandCells';
import { nativeSurfaceEnabled } from '../../terminal/terminalRenderer';
import type { Vitals } from '../../stores/gmcp/vitalsStore';
import type { ChromeTokens } from '../../theme/chrome';
import {
  playPalette,
  resolveThemeTerminalColors,
  themeTokens,
  type XtermPalette,
} from '../../theme/themes';
import { useActiveTheme } from '../../theme/useActiveTheme';
import { galleryVitals, OFFLINE, type GalleryVitals } from './vitalsStyles';

// What the Vitals page reads to draw your vitals as the panel does: your
// numbers, your fonts and colors, and the cells and colors a vitals text
// takes at a width.

/** The face a CSS font list draws in, for a canvas to measure: a
 *  `var()` read off the root, or the list itself. */
export function measurable(family: string): string {
  const name = /^var\((--[\w-]+)\)$/.exec(family)?.[1];
  if (!name || typeof document === 'undefined') return family;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || family;
}

/** The vitals the page draws, your live ones once the snapshot answers. */
export function useGalleryVitals(): GalleryVitals {
  const [data, setData] = useState<GalleryVitals>(OFFLINE);
  useEffect(() => {
    let open = true;
    vitalsSnapshotGet()
      .then((snapshot) => open && setData(galleryVitals(snapshot)))
      .catch(() => undefined);
    return () => {
      open = false;
    };
  }, []);
  return data;
}

/** How the panel draws your vitals text `width` px wide: the cells a
 *  row holds in your panel font and size, and the colors your pinned
 *  prompt takes. */
export function usePanelText(config: UiConfig, width: number): { cols: number; env: BandEnv } {
  const size = resolvePanelSize(config.panel_font_size, config.font_size);
  const family = panelFontFamily(config.panel_font);
  const faceVersion = usePanelFaceVersion();
  const cols = useMemo(
    () => textCols(width, family === null ? readPanelGameFace() : measurable(family), size),
    // faceVersion marks a face that loaded or changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, family, size, faceVersion],
  );
  const env = useBandEnv(
    resolveThemeTerminalColors(config.theme_terminal_colors),
    config.bright_bold,
    nativeSurfaceEnabled() ? 'native' : 'xterm',
    config.fit_game_colors,
  );
  return { cols, env };
}

/** How the panel draws your vitals: its width and your panel size in px,
 *  your fonts and what measures in them, and your colors. */
export interface PanelLook {
  panel: number;
  size: number;
  palette: XtermPalette;
  ground: ChromeTokens;
  /** The color the flame of Candles burns in. */
  flame: string;
  measure: MeasureText;
  /** Measures in the game face, which Blocks draws in. */
  measureGame: MeasureText;
  /** The panel's size and fonts for the element that holds the vitals. */
  host: CSSProperties;
}

/** The colors are the play palette worked out from your Fit game colors
 *  and Color vision. Settings plays the published palette everywhere
 *  else, so only the Vitals page shows the fit your panel draws. */
export function usePanelLook(config: UiConfig): PanelLook {
  const theme = useActiveTheme();
  const layout = usePanelLayout();
  const panel = Math.max(panelWidthFloor(isMacPlatform()), panelWidthOf(layout));
  const size = resolvePanelSize(config.panel_font_size, config.font_size);
  const family = panelFontFamily(config.panel_font);
  const faceVersion = usePanelFaceVersion();
  const palette = useMemo(
    () => playPalette(theme, config.fit_game_colors, config.color_vision),
    [config.fit_game_colors, config.color_vision, theme],
  );
  const ground = themeTokens(theme, config.color_vision);
  const flame = useMemo(() => vitalsFlame(palette, themeTokens(theme)), [palette, theme]);
  const measureIn =
    (face: string): MeasureText =>
    (text, px, weight) =>
      textWidth(text, `${weight} ${px}px ${face}`, faceVersion);
  return {
    panel,
    size,
    palette,
    ground,
    flame,
    measure: measureIn(family === null ? readPanelFace() : measurable(family)),
    measureGame: measureIn(family === null ? readPanelGameFace() : measurable(family)),
    host: {
      '--panel-text-px': String(size),
      ...(family === null
        ? {}
        : { fontFamily: family, '--font-panel': family, '--font-panel-game': family }),
    } as CSSProperties,
  };
}

/** The color of each vital, the ones the panel draws with (VitalsFooter):
 *  your hex color or slot, or its step while Color by how full is on. */
export function panelInks(
  config: UiConfig,
  vitals: Vitals,
  palette: XtermPalette,
  ground: VitalsGround,
): VitalInks {
  const options = vitalsOptionsOf(config);
  return inksByFill(
    vitalInks(options.colors, palette, ground),
    shownRows(vitals, vitalsOn(options.order, options.off), options),
    options.by_fill,
    palette,
    ground,
  );
}
