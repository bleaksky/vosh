import { getUiConfig } from '../../ipc/uiConfig';
import {
  DEFAULT_PHOSPHOR_LOOK,
  phosphorLookOf,
  subscribePhosphorLookChanged,
  type PhosphorLook,
} from '../../ipc/phosphorLook';
import { setPhosphorGlow } from '../../theme/phosphor';
import { createConfigStore } from './configStore';

// The active profile's Phosphor glow color, text glow and scan lines,
// from Settings, Theme. The glow color goes to the Phosphor theme as it
// lands, so the theme draws in it wherever the theme shows.

const store = createConfigStore<PhosphorLook>({
  initial: DEFAULT_PHOSPHOR_LOOK,
  read: () => getUiConfig().then(phosphorLookOf),
  follow: subscribePhosphorLookChanged,
  same: (a, b) => a.glow === b.glow && a.text_glow === b.text_glow && a.scan_lines === b.scan_lines,
});

let feeding = false;

/** Read the look and follow it, and hand each glow color to the theme. */
export function startPhosphorLookStore(): void {
  if (!feeding) {
    feeding = true;
    store.subscribe(() => setPhosphorGlow(store.get().glow));
  }
  store.start();
}

export const usePhosphorLook = store.use;
