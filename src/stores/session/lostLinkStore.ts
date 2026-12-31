import { onReconnect, type StatePayload } from '../../ipc/session';
import { createSessionStore } from '../sessionStore';
import { linkRedials, subscribeLinkEnds, type EndedBy, type LinkEnd } from './linkEnds';

// What the window says about a link that stopped, for each session. The
// panes dim while `lost` says their values are from before it, and the
// line at the bottom (shell/LinkLine.tsx) says what happened. The redial
// it counts down is in reconnectStore.

/** What the line says happened. `stopped` for a link that dropped,
 *  `failed` for a Connect of yours that never reached the game, and
 *  else why the session ended for good. */
export type LinkNotice = 'stopped' | 'failed' | EndedBy;

export interface LostLink {
  /** Your last values are from before the link stopped. */
  lost: boolean;
  /** What the line says, or null while your status line shows. */
  notice: LinkNotice | null;
  /** The reason the terminal gives, or null when it gives none. */
  reason: string | null;
}

const NOTHING: LostLink = { lost: false, notice: null, reason: null };

/** `now` with its line gone. */
const closed = (now: LostLink): LostLink =>
  now.notice === null ? now : { ...now, notice: null, reason: null };

function ended(now: LostLink, end: LinkEnd): LostLink {
  switch (end.kind) {
    case 'lost':
      // A try that fails and a link your Connect ends give no reason,
      // and leave the line as it is.
      return end.reason === null
        ? { ...now, lost: true }
        : { lost: true, notice: 'stopped', reason: end.reason };
    case 'refused':
      return { ...now, notice: 'failed', reason: end.reason };
    case 'over':
      return end.by === null ? NOTHING : { ...NOTHING, notice: end.by, reason: now.reason };
    case 'moved':
    case 'login':
    case 'live':
      return NOTHING;
  }
}

/** A link that reaches the game takes the line away, and so does a
 *  Connect of yours as it dials. Each try of a redial keeps it. */
function connected(now: LostLink, payload: StatePayload): LostLink {
  if (payload.kind === 'disconnected') return now;
  return payload.kind === 'connecting' && linkRedials(payload.session) ? now : closed(now);
}

const store = createSessionStore<LostLink>({
  state: NOTHING,
  connection: connected,
  events: [
    (apply) => subscribeLinkEnds((session, end) => apply(session, (now) => ended(now, end))),
    (apply) =>
      onReconnect((payload, session) => {
        if (payload.kind === 'cancelled') apply(session, closed);
      }),
  ],
});

export const startLostLinkStore = store.start;
/** What the window says about the selected session's link. */
export const useLostLink = store.use;
/** The same for the session `session` names. */
export const lostLinkOf = store.stateOf;
/** Hear a change in what any session's link says. */
export const subscribeLostLinkOf = store.subscribeStates;

/** Close the line of `session`, so your status line shows again. */
export const closeLinkNotice = (session: number): void => store.apply(session, closed);
