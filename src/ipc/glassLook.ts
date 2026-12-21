import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { GLASS_LOOK_CHANGED } from './events';
import {
  DEFAULT_GLASS_BLUR,
  DEFAULT_GLASS_OPACITY,
  DEFAULT_SHADE_STRENGTH,
  normalizeGlass,
  normalizeGlassBlur,
  normalizeGlassOpacity,
  normalizeShade,
  normalizeShadeCovers,
  normalizeShadeStrength,
  type Glass,
  type Shade,
  type ShadeCovers,
  type UiConfig,
} from './uiConfig';

/** What shows through the main window and the shade across it, from
 *  Settings, Theme. */
export interface GlassLook {
  glass: Glass;
  /** 30 to 100 percent. */
  opacity: number;
  /** 0 to 100 percent, 0 for none. */
  blur: number;
  shade: Shade;
  /** 0 to 100 percent. */
  strength: number;
  covers: ShadeCovers;
}

export const DEFAULT_GLASS_LOOK: GlassLook = {
  glass: 'off',
  opacity: DEFAULT_GLASS_OPACITY,
  blur: DEFAULT_GLASS_BLUR,
  shade: 'off',
  strength: DEFAULT_SHADE_STRENGTH,
  covers: 'terminal',
};

/** The look a config holds. */
export function glassLookOf(
  config: Pick<
    UiConfig,
    'glass' | 'glass_opacity' | 'glass_blur' | 'shade' | 'shade_strength' | 'shade_covers'
  >,
): GlassLook {
  return {
    glass: config.glass,
    opacity: config.glass_opacity,
    blur: config.glass_blur,
    shade: config.shade,
    strength: config.shade_strength,
    covers: config.shade_covers,
  };
}

/** Read a broadcast look, with a default for anything missing. */
export function normalizeGlassLook(raw: unknown): GlassLook {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    glass: normalizeGlass(r.glass),
    opacity: normalizeGlassOpacity(r.opacity),
    blur: normalizeGlassBlur(r.blur),
    shade: normalizeShade(r.shade),
    strength: normalizeShadeStrength(r.strength),
    covers: normalizeShadeCovers(r.covers),
  };
}

/** Hear a new look saved from Settings. A profile switch reads the new
 *  profile's look through the store. */
export async function subscribeGlassLookChanged(
  cb: (look: GlassLook) => void,
): Promise<UnlistenFn> {
  return listen<unknown>(GLASS_LOOK_CHANGED, (event) => {
    cb(normalizeGlassLook(event.payload));
  });
}
