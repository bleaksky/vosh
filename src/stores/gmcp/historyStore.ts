import { createSessionStore } from '../sessionStore';
import { getCombatOf, subscribeCombatOf, withHidden } from './combatStore';
import { getHiddenOf } from './hiddenStore';
import { getVitalsOf, subscribeVitalsOf } from './vitalsStore';

// Your health over the last half hour and the fights in it, for the
// History pane. Health keeps one point each five seconds, the lowest it
// went in them, so a hit shows even when you heal straight after. A
// fight starts when an opponent shows and ends when none does, or when
// another takes its place. The store starts with the app and keeps each
// session's history through a disconnect, so a dropped link leaves a gap
// and not an empty chart. What is older than the half hour goes.

/** How far back the History pane looks. */
export const HISTORY_SPAN_MS = 30 * 60 * 1000;
/** How long one point of health covers. */
export const HISTORY_STEP_MS = 5000;

export interface HistoryPoint {
  /** The start of the five seconds, in ms since the epoch. */
  at: number;
  /** The lowest health in them, in whole percent. */
  hp: number;
}

export interface HistoryFight {
  /** The opponent, as Char.Combat names it. */
  name: string;
  start: number;
  /** When it ended, or null while it goes on. */
  end: number | null;
}

export interface History {
  points: readonly HistoryPoint[];
  fights: readonly HistoryFight[];
}

export const EMPTY_HISTORY: History = Object.freeze({ points: [], fights: [] });

/** `history` with what is older than the half hour before `now` let go. */
function trimmed(history: History, now: number): History {
  const from = now - HISTORY_SPAN_MS - HISTORY_STEP_MS;
  const points = history.points[0]?.at < from ? history.points.filter((p) => p.at >= from) : null;
  const fights = history.fights.some((f) => f.end !== null && f.end < from)
    ? history.fights.filter((f) => f.end === null || f.end >= from)
    : null;
  if (points === null && fights === null) return history;
  return { points: points ?? history.points, fights: fights ?? history.fights };
}

/** `history` with health `pct` seen at `now`. A point keeps the lowest
 *  health of its five seconds. */
export function withHealth(history: History, pct: number, now: number): History {
  const at = now - (now % HISTORY_STEP_MS);
  const last = history.points[history.points.length - 1];
  if (last !== undefined && last.at === at) {
    if (pct >= last.hp) return history;
    return trimmed({ ...history, points: [...history.points.slice(0, -1), { at, hp: pct }] }, now);
  }
  return trimmed({ ...history, points: [...history.points, { at, hp: pct }] }, now);
}

/** `history` with `opponent` the one you fight at `now`, or null for
 *  none. */
export function withOpponent(history: History, opponent: string | null, now: number): History {
  const open = history.fights[history.fights.length - 1];
  const going = open !== undefined && open.end === null ? open : null;
  if (going?.name === opponent) return history;
  if (going === null && opponent === null) return history;
  const closed =
    going === null ? history.fights : [...history.fights.slice(0, -1), { ...going, end: now }];
  const fights =
    opponent === null ? closed : [...closed, { name: opponent, start: now, end: null }];
  return trimmed({ ...history, fights }, now);
}

/** Your health now in whole percent, or null while the game hides it. */
function healthOf(session: number): number | null {
  const vitals = getVitalsOf(session);
  if (vitals === null || vitals.hidden || !(vitals.maxhp > 0)) return null;
  return Math.max(0, Math.min(100, Math.round((100 * vitals.hp) / vitals.maxhp)));
}

const store = createSessionStore<History>({
  state: EMPTY_HISTORY,
  connection: (state) => state,
  events: [
    (apply) =>
      subscribeVitalsOf((session) =>
        apply(session, (history) => {
          const pct = healthOf(session);
          return pct === null ? history : withHealth(history, pct, Date.now());
        }),
      ),
    (apply) =>
      subscribeCombatOf((session) =>
        apply(session, (history) => {
          const sent = withHidden(getCombatOf(session), getHiddenOf(session));
          return withOpponent(history, sent?.name ?? null, Date.now());
        }),
      ),
  ],
});

export const startHistoryStore = store.start;
/** The selected session's health and fights over the last half hour. */
export const useHistory = store.use;
