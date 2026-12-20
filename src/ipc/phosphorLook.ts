import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { DEFAULT_PHOSPHOR_GLOW, normalizePhosphorGlow } from '../theme/phosphor';
import { PHOSPHOR_LOOK_CHANGED } from './events';
import { normalizeTextGlow, type TextGlow, type UiConfig } from './uiConfig';

/** The Phosphor glow color, the glow around text and scan lines, from
 *  Settings, Theme. */
export interface PhosphorLook {
  glow: string;
  text_glow: TextGlow;
  scan_lines: boolean;
  /** The text glow and the scan lines on the panel and status line too. */
  panel_glow: boolean;
  panel_scan_lines: boolean;
  /** Red and yellow keep their own colors in Phosphor. */
  red_yellow: boolean;
}

export const DEFAULT_PHOSPHOR_LOOK: PhosphorLook = {
  glow: DEFAULT_PHOSPHOR_GLOW,
  text_glow: 'off',
  scan_lines: false,
  panel_glow: false,
  panel_scan_lines: false,
  red_yellow: true,
};

/** The look a config holds. */
export function phosphorLookOf(
  config: Pick<
    UiConfig,
    | 'phosphor_glow'
    | 'text_glow'
    | 'scan_lines'
    | 'panel_glow'
    | 'panel_scan_lines'
    | 'phosphor_red_yellow'
  >,
): PhosphorLook {
  return {
    glow: config.phosphor_glow,
    text_glow: config.text_glow,
    scan_lines: config.scan_lines,
    panel_glow: config.panel_glow,
    panel_scan_lines: config.panel_scan_lines,
    red_yellow: config.phosphor_red_yellow,
  };
}

/** Read a broadcast look, with a default for anything missing. */
export function normalizePhosphorLook(raw: unknown): PhosphorLook {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    glow: normalizePhosphorGlow(r.glow),
    text_glow: normalizeTextGlow(r.text_glow),
    scan_lines: r.scan_lines === true,
    panel_glow: r.panel_glow === true,
    panel_scan_lines: r.panel_scan_lines === true,
    red_yellow: r.red_yellow !== false,
  };
}

/** Hear a new look saved from Settings. A profile switch reads the new
 *  profile's look through the store. */
export async function subscribePhosphorLookChanged(
  cb: (look: PhosphorLook) => void,
): Promise<UnlistenFn> {
  return listen<unknown>(PHOSPHOR_LOOK_CHANGED, (event) => {
    cb(normalizePhosphorLook(event.payload));
  });
}
