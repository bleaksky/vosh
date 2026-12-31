import {
  onConnectAsked,
  onGmcpPackage,
  onReconnect,
  onState,
  type ReconnectPayload,
  type StatePayload,
} from '../../ipc/session';
import { getSessions, subscribeSessions } from './sessionsStore';

// What the end of a link does to the last values the page keeps of a
// session, one rule for every store that keeps them.
//
// A link that stops keeps them, and so does each try of a redial, so
// you still see your health, your affects and your chat as they were.
// They are then from before the stop, and the panes dim them, until the
// game sends new ones. Your Disconnect clears them, and so do a quit, a
// ban and another session that took your character, since nobody plays
// there then. A dial to another world clears them too.
//
// The backend says a link is down with no reason for your Disconnect,
// for a try of a redial that fails, and for the link a Connect you
// choose ends first. The rule tells the three apart by the series that
// runs and the Connect this window sent.
//
// The game names your character first at each login, so what a store
// still keeps from the link before goes then. A return through
// Cloudflare names nobody, since the game kept your character, so its
// first vitals only say the values are new again.

/** Why Vosh does not dial again after a link you or the game ended. */
export type EndedBy = Exclude<Extract<ReconnectPayload, { kind: 'declined' }>['why'], 'off'>;

export type LinkEnd =
  /** The link is down and the values stay, from before it stopped. */
  | { kind: 'lost'; reason: string | null }
  /** A Connect you chose never reached the game. What stays from an
   *  earlier link is as old as before. */
  | { kind: 'refused'; reason: string }
  /** The values go, for your Disconnect with `by` null, or since you or
   *  the game ended the session. */
  | { kind: 'over'; by: EndedBy | null }
  /** The values go, since the session dials another world. */
  | { kind: 'moved' }
  /** The game named who you are on a new link. */
  | { kind: 'login' }
  /** The game sends your values again, with nobody named. */
  | { kind: 'live' };

/** What the rule reads of a session's link. */
interface Link {
  /** Where it last dialed, null until the page sees it dial. */
  world: { host: string; port: number } | null;
  /** A series of redials runs, from its first wait or dial until a try
   *  reaches the game, the tries run out, or it is cancelled. */
  redialing: boolean;
  /** A Connect you chose has yet to dial. */
  asked: boolean;
  /** It dials, and has yet to reach the game. */
  dialing: boolean;
  /** The link is down, or up with nothing new from the game yet. */
  lost: boolean;
  /** The game sent your values in packages, so new ones say when the
   *  last ones are out of date. */
  packages: boolean;
}

const links = new Map<number, Link>();

function linkOf(session: number): Link {
  let link = links.get(session);
  if (!link) {
    link = {
      world: null,
      redialing: false,
      asked: false,
      dialing: false,
      lost: false,
      packages: false,
    };
    links.set(session, link);
  }
  return link;
}

/** Whether the last values of `session` are from before its link
 *  stopped. */
export const linkLost = (session: number): boolean => links.get(session)?.lost === true;

/** Whether Vosh dials `session` again on its own after a drop. */
export const linkRedials = (session: number): boolean => links.get(session)?.redialing === true;

type Hear = (session: number, end: LinkEnd) => void;
const heard = new Set<Hear>();

function tell(session: number, end: LinkEnd): void {
  if (end.kind !== 'refused') linkOf(session).lost = end.kind === 'lost';
  for (const cb of heard) cb(session, end);
}

function onLink(payload: StatePayload): void {
  const { session } = payload;
  const link = linkOf(session);
  if (payload.kind === 'disconnected') {
    const { reason } = payload;
    const kept = reason !== null || link.redialing || link.asked;
    const refused = link.dialing && !link.redialing;
    link.dialing = false;
    // A Connect that failed to dial says why, and has no dial to come.
    if (reason !== null) link.asked = false;
    if (reason !== null && refused) tell(session, { kind: 'refused', reason });
    else tell(session, kept ? { kind: 'lost', reason } : { kind: 'over', by: null });
    return;
  }
  link.asked = false;
  link.dialing = payload.kind === 'connecting';
  const { host, port } = payload;
  const { world } = link;
  link.world = { host, port };
  const elsewhere = world !== null && (world.host !== host || world.port !== port);
  if (payload.kind === 'connecting' && elsewhere) {
    link.packages = false;
    tell(session, { kind: 'moved' });
  } else if (payload.kind === 'connected' && link.lost && !link.packages) {
    // A world that sends no packages never says its values are new.
    tell(session, { kind: 'live' });
  }
}

function onRedial(payload: ReconnectPayload, session: number): void {
  linkOf(session).redialing =
    payload.kind === 'waiting' || payload.kind === 'dialing' || payload.kind === 'failed';
  if (payload.kind === 'declined' && payload.why !== 'off') {
    tell(session, { kind: 'over', by: payload.why });
  }
}

const onPackage = (kind: 'login' | 'live') => (_: unknown, session: number) => {
  const link = linkOf(session);
  link.packages = true;
  if (link.lost) tell(session, { kind });
};

/** Forget each session that left the list. */
function dropGone(): void {
  const open = new Set(getSessions().map((row) => row.id));
  if (open.size === 0) return;
  for (const session of links.keys()) if (!open.has(session)) links.delete(session);
}

let started = false;

function start(): void {
  if (started) return;
  started = true;
  void onState(onLink);
  void onReconnect(onRedial);
  onConnectAsked((session) => void (linkOf(session).asked = true));
  for (const name of LOGIN_PACKAGES) void onGmcpPackage(name, onPackage('login'));
  void onGmcpPackage('Char.Vitals', onPackage('live'));
  subscribeSessions(dropGone);
}

/** The packages that name your character, the first the game sends at a
 *  login. */
export const LOGIN_PACKAGES = ['Char.Status', 'Char.Name'] as const;

/** Hear what each end of a link, and each login after one, does to the
 *  last values of its session. */
export function subscribeLinkEnds(cb: Hear): () => void {
  start();
  heard.add(cb);
  return () => {
    heard.delete(cb);
  };
}
