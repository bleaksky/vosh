import { getUiConfig } from '../../ipc/uiConfig';
import {
  DEFAULT_LINE_LOOK,
  lineLookOf,
  subscribeInputLineLookChanged,
  type LineLook,
} from '../../ipc/uiConfigInput';
import { createConfigStore } from './configStore';

// How the command line looks, from Settings, Input: whether the caret
// blinks, its color, the color of what you type, the background and
// the size, with its look and the fill of your prompt's band.

function same(a: LineLook, b: LineLook): boolean {
  return (
    a.blink === b.blink &&
    a.caretColor === b.caretColor &&
    a.textColor === b.textColor &&
    a.background === b.background &&
    a.backgroundColor === b.backgroundColor &&
    a.size === b.size &&
    a.shape === b.shape &&
    a.band === b.band &&
    a.bandColor === b.bandColor
  );
}

const store = createConfigStore<LineLook>({
  initial: DEFAULT_LINE_LOOK,
  read: () => getUiConfig().then(lineLookOf),
  follow: subscribeInputLineLookChanged,
  same,
});

export const startLineLookStore = store.start;
export const getLineLook = store.get;
export const useLineLook = store.use;
