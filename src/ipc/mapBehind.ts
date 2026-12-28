import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { MAP_BEHIND_CHANGED } from './events';
import {
  DEFAULT_MAP_BEHIND_BRIGHTNESS,
  DEFAULT_MAP_BEHIND_ZOOM,
  normalizeMapBehindBrightness,
  normalizeMapBehindZoom,
  type UiConfig,
} from './uiConfig';

/** The map behind the terminal's text, from Settings, Theme. */
export interface MapBehind {
  on: boolean;
  /** 10 to 100 percent. */
  brightness: number;
  /** 100 to 300 percent. */
  zoom: number;
  /** Less bright while you fight. */
  dim: boolean;
}

export const DEFAULT_MAP_BEHIND: MapBehind = {
  on: false,
  brightness: DEFAULT_MAP_BEHIND_BRIGHTNESS,
  zoom: DEFAULT_MAP_BEHIND_ZOOM,
  dim: true,
};

/** The choices a config holds. */
export function mapBehindOf(
  config: Pick<
    UiConfig,
    'map_behind' | 'map_behind_brightness' | 'map_behind_zoom' | 'map_behind_dim'
  >,
): MapBehind {
  return {
    on: config.map_behind,
    brightness: config.map_behind_brightness,
    zoom: config.map_behind_zoom,
    dim: config.map_behind_dim,
  };
}

/** Read a broadcast, with a default for anything missing. */
export function normalizeMapBehind(raw: unknown): MapBehind {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    on: r.on === true,
    brightness: normalizeMapBehindBrightness(r.brightness),
    zoom: normalizeMapBehindZoom(r.zoom),
    dim: r.dim !== false,
  };
}

/** Hear new choices saved from Settings. A profile switch reads the new
 *  profile's through the store. */
export async function subscribeMapBehindChanged(
  cb: (next: MapBehind) => void,
): Promise<UnlistenFn> {
  return listen<unknown>(MAP_BEHIND_CHANGED, (event) => {
    cb(normalizeMapBehind(event.payload));
  });
}
