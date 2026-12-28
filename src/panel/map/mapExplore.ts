import { asNumber } from '../../stores/store';
import {
  corridors,
  gridDims,
  gridRooms,
  offFloorLayers,
  playerCellOf,
  type MapTilesPayload,
} from './mapTiles';

// Explore mode. Vosh keeps the number of each room your character walked
// (src-tauri/src/explored.rs). The map names no room by its number, but
// each exit names the room it leads to, so a room takes its number from
// the exits that lead to it. Every room of your floor is on the map
// because such an exit leads to it.

/** What explore mode says about a room of your floor. `next` is a room
 *  you have not explored, one step from a room you have or from the room
 *  you are in. `fog` is any other room you have not explored. */
export type Explored = 'here' | 'seen' | 'next' | 'fog';

export interface ExploreView {
  /** Reads one room of your floor. */
  at(row: number, col: number): Explored;
  /** Whether you walked the room at x, y, `z` floors above yours. */
  walked(x: number, y: number, z: number): boolean;
}

/** Each way a room can lead to one the map draws beside it. */
const STEPS = [
  ['n', 0, -1, 0],
  ['e', 1, 0, 0],
  ['s', 0, 1, 0],
  ['w', -1, 0, 0],
  ['u', 0, 0, 1],
  ['d', 0, 0, -1],
] as const;

const spotOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

/** The number of each room on the map by its spot, `x,y,z`. */
export function roomNumbers(payload: MapTilesPayload): Map<string, number> {
  const { rows, cols } = gridDims(payload);
  const floor = gridRooms(payload, rows, cols).map(({ row, col, cell: { e, ex } }) => ({
    x: col,
    y: row,
    z: 0,
    e,
    ex,
  }));
  const numbers = new Map<string, number>();
  for (const { x, y, z, e, ex } of [...floor, ...offFloorLayers(payload).flat()]) {
    for (const [dir, dx, dy, dz] of STEPS) {
      // An exit in upper case leads to a room the map draws elsewhere.
      if (!e?.includes(dir)) continue;
      const num = asNumber(ex?.[dir]);
      if (num !== null) numbers.set(spotOf(x + dx, y + dy, z + dz), num);
    }
  }
  return numbers;
}

/** Explore mode for `payload` with the rooms you walked, or null while
 *  they are not known, which leaves the map as it draws without the
 *  mode. */
export function exploredOf(
  payload: MapTilesPayload,
  rooms: ReadonlySet<number> | null,
): ExploreView | null {
  if (!rooms) return null;
  const numbers = roomNumbers(payload);
  const walked = (x: number, y: number, z: number) => {
    const num = numbers.get(spotOf(x, y, z));
    return num !== undefined && rooms.has(num);
  };
  const { rows, cols } = gridDims(payload);
  const me = playerCellOf(payload, rows, cols);
  // The map of a new room comes before the game names the room.
  const known = (row: number, col: number) =>
    (row === me.row && col === me.col) || walked(col, row, 0);
  const next = new Set<string>();
  for (const { row, col, dx, dy, kind } of corridors(payload, rows, cols)) {
    if (kind !== 'join' || !known(row, col) || known(row + dy, col + dx)) continue;
    next.add(spotOf(col + dx, row + dy, 0));
  }
  return {
    at(row, col) {
      if (row === me.row && col === me.col) return 'here';
      if (walked(col, row, 0)) return 'seen';
      return next.has(spotOf(col, row, 0)) ? 'next' : 'fog';
    },
    walked,
  };
}
