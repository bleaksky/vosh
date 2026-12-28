import { useSyncExternalStore } from 'react';
import { exploredGet, subscribeExploredRooms } from '../../ipc/session';
import { createSessionStore } from '../sessionStore';

// The rooms your character walked, for explore mode on the map. The
// backend keeps them (src-tauri/src/explored.rs) and sends them all when
// the game names a character, then each new one with how many there are.
// A count that does not match means one was lost on the way here, so the
// store asks for them all again. Like the map, they stay when the link
// drops.

type Rooms = ReadonlySet<number> | null;

/** The backend's answer, null until the game names a character. */
const roomsOf = (data: unknown): Rooms => (Array.isArray(data) ? new Set<number>(data) : null);

const store = createSessionStore<Rooms>({
  state: null,
  events: [
    (apply) =>
      subscribeExploredRooms((change, session) => {
        if ('rooms' in change) {
          apply(session, () => roomsOf(change.rooms));
          return;
        }
        let whole = false;
        apply(session, (rooms) => {
          if (!rooms) return rooms;
          const next = new Set(rooms).add(change.room);
          whole = next.size === change.total;
          return next;
        });
        if (whole) return;
        void exploredGet(session)
          .then((data) => apply(session, () => roomsOf(data)))
          .catch(() => undefined);
      }),
  ],
  connection: (rooms) => rooms,
  snapshot: { ask: exploredGet, take: (_, data) => roomsOf(data) },
});

export const startExploredRooms = store.start;
export const getExploredRooms = store.get;

const idle = () => () => {};
const none = () => null;

/** The rooms of the character in the selected session while `on`, and
 *  null while it is off or the game has named no character. The store
 *  hears nothing until explore mode is on. */
export function useExploredRooms(on: boolean): Rooms {
  return useSyncExternalStore(on ? store.subscribe : idle, on ? store.get : none);
}
