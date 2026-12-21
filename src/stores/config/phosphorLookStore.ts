import { getUiConfig } from '../../ipc/uiConfig';
import {
  DEFAULT_PHOSPHOR_LOOK,
  phosphorLookOf,
  subscribePhosphorLookChanged,
  type PhosphorLook,
} from '../../ipc/phosphorLook';
import { setPhosphorGlow, setPhosphorRedYellow } from '../../theme/phosphor';
import { createConfigStore } from './configStore';

// The active profile's Phosphor glow color, text glow, scan lines and
// Keep red and yellow, from Settings, Theme. The glow color and Keep red
// and yellow go to the Phosphor theme as they land, so the theme draws
// in them wherever the theme shows.

const store = createConfigStore<PhosphorLook>({
  initial: DEFAULT_PHOSPHOR_LOOK,
  read: () => getUiConfig().then(phosphorLookOf),
  follow: subscribePhosphorLookChanged,
  same: (a, b) =>
    a.glow === b.glow &&
    a.text_glow === b.text_glow &&
    a.scan_lines === b.scan_lines &&
    a.status_glow === b.status_glow &&
    a.status_scan_lines === b.status_scan_lines &&
    a.red_yellow === b.red_yellow,
});

let feeding = false;

/** Read the look and follow it, and hand each glow color to the theme. */
export function startPhosphorLookStore(): void {
  if (!feeding) {
    feeding = true;
    store.subscribe(() => {
      const look = store.get();
      setPhosphorGlow(look.glow);
      setPhosphorRedYellow(look.red_yellow);
    });
  }
  store.start();
}

export const usePhosphorLook = store.use;
