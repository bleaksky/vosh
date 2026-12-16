import { getUiConfig } from '../../ipc/uiConfig';
import {
  DEFAULT_ECHO_MARK_OPTIONS,
  echoMarkOptionsOf,
  subscribeInputEchoMarkChanged,
  type EchoMarkOptions,
} from '../../ipc/uiConfigInput';
import { createConfigStore } from './configStore';

// The mark the echo of each command you send starts with, its color, Dim
// sent commands and the band behind the echo, from Settings, Input. The command line builds your
// echo from it and the terminal leaves the same mark out after a prompt
// that ends in >.

function same(a: EchoMarkOptions, b: EchoMarkOptions): boolean {
  return (
    a.mark === b.mark &&
    a.text === b.text &&
    a.color === b.color &&
    a.dim === b.dim &&
    a.band === b.band &&
    a.bandColor === b.bandColor
  );
}

const store = createConfigStore<EchoMarkOptions>({
  initial: DEFAULT_ECHO_MARK_OPTIONS,
  read: () => getUiConfig().then(echoMarkOptionsOf),
  follow: subscribeInputEchoMarkChanged,
  same,
});

export const startEchoMarkStore = store.start;
export const getEchoMarkOptions = store.get;
export const subscribeEchoMarkOptions = store.subscribe;
export const useEchoMarkOptions = store.use;
