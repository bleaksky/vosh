import { onVitalsText, type VitalsText } from '../../ipc/vitals';
import { createSessionStore } from '../sessionStore';
import { linkLost } from './linkEnds';

// The last render of your vitals text for each session, for the Text
// style of the footer. The session sends one while a footer watches it
// (vitalsTextWatch), at once and whenever what it shows moves. A link
// that stops keeps the last render. The backend holds no values then,
// so a footer that starts its watch there gets an empty text, which
// takes the place of no other.

const store = createSessionStore<VitalsText | null>({
  state: null,
  keeps: 'login',
  events: [
    (apply) =>
      onVitalsText((text) =>
        apply(text.session, (last) => (last && linkLost(text.session) ? last : text)),
      ),
  ],
});

export const startVitalsTextStore = store.start;
export const getVitalsText = store.get;
export const useVitalsText = store.use;
