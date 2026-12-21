import { DEFAULT_GLASS_LOOK, glassLookOf, subscribeGlassLookChanged } from '../../ipc/glassLook';
import type { GlassLook } from '../../ipc/glassLook';
import { getUiConfig } from '../../ipc/uiConfig';
import { createConfigStore } from './configStore';

// The active profile's see-through window and shade, from Settings,
// Theme. Only the main window reads it.

const store = createConfigStore<GlassLook>({
  initial: DEFAULT_GLASS_LOOK,
  read: () => getUiConfig().then(glassLookOf),
  follow: subscribeGlassLookChanged,
  same: (a, b) =>
    a.glass === b.glass &&
    a.opacity === b.opacity &&
    a.blur === b.blur &&
    a.shade === b.shade &&
    a.strength === b.strength &&
    a.covers === b.covers,
});

export const startGlassLookStore = store.start;
export const useGlassLook = store.use;
export const getGlassLook = store.get;
export const subscribeGlassLook = store.subscribe;
