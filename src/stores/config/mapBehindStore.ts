import {
  DEFAULT_MAP_BEHIND,
  mapBehindOf,
  subscribeMapBehindChanged,
  type MapBehind,
} from '../../ipc/mapBehind';
import { getUiConfig, setUiFields } from '../../ipc/uiConfig';
import { broadcastMapBehind } from '../../ipc/uiConfigBroadcast';
import { createConfigStore } from './configStore';

// The active profile's map behind the terminal's text, from Settings,
// Theme, with explore mode, which the Map pane's menu sets too. Only the
// main window reads it.

const store = createConfigStore<MapBehind>({
  initial: DEFAULT_MAP_BEHIND,
  read: () => getUiConfig().then(mapBehindOf),
  follow: subscribeMapBehindChanged,
  same: (a, b) =>
    a.on === b.on &&
    a.brightness === b.brightness &&
    a.zoom === b.zoom &&
    a.dim === b.dim &&
    a.explore === b.explore,
});

export const startMapBehindStore = store.start;
export const useMapBehind = store.use;
export const getMapBehind = store.get;
export const subscribeMapBehind = store.subscribe;

/** Turn explore mode on or off for the profile in play, from the Map
 *  pane's menu. */
export async function saveExplore(explore: boolean): Promise<void> {
  const next = { ...store.get(), explore };
  store.set(next);
  await setUiFields({ map_explore: explore });
  await broadcastMapBehind(next);
}
