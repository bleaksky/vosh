import { createStore } from '../../stores/store';

// Whether something draws behind the terminal's text. xterm then draws on
// a clear ground, so what lies under it shows. The Mac's native renderer
// clears its own ground and reads nothing here.

const store = createStore(false);

export const backgroundShows = store.get;
export const setBackgroundShows = store.set;
export const subscribeBackgroundShows = store.subscribe;
