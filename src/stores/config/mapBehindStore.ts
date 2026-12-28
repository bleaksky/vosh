import {
  DEFAULT_MAP_BEHIND,
  mapBehindOf,
  subscribeMapBehindChanged,
  type MapBehind,
} from '../../ipc/mapBehind';
import { getUiConfig } from '../../ipc/uiConfig';
import { createConfigStore } from './configStore';

// The active profile's map behind the terminal's text, from Settings,
// Theme. Only the main window reads it.

const store = createConfigStore<MapBehind>({
  initial: DEFAULT_MAP_BEHIND,
  read: () => getUiConfig().then(mapBehindOf),
  follow: subscribeMapBehindChanged,
  same: (a, b) =>
    a.on === b.on && a.brightness === b.brightness && a.zoom === b.zoom && a.dim === b.dim,
});

export const startMapBehindStore = store.start;
export const useMapBehind = store.use;
export const getMapBehind = store.get;
export const subscribeMapBehind = store.subscribe;
