import { corridors, getCell, gridDims, gridRooms, playerCellOf } from './mapTiles';
import type { MapTilesPayload } from './mapTiles';

// Explore mode. The game marks each room of Map.Tiles that you explored
// and each one you did not. A room that never counts, such as the door of
// a guild, has no mark, and neither has any room an immortal sees.

/** What explore mode says about a room of your floor. `next` is a room
 *  you have not explored, one step from a room you have or from the room
 *  you are in. `fog` is any other room you have not explored. A room that
 *  never counts reads `seen`, so nothing sends you to it. */
export type Explored = 'here' | 'seen' | 'next' | 'fog';

/** Reads one room of your floor. */
export type ExploredAt = (row: number, col: number) => Explored;

/** Explore mode for `payload`, or null when the game marks none of its
 *  rooms, which leaves the map as it draws without the mode. */
export function exploredOf(payload: MapTilesPayload): ExploredAt | null {
  const { rows, cols } = gridDims(payload);
  const rooms = gridRooms(payload, rows, cols);
  if (!rooms.some(({ cell }) => isMark(cell.v))) return null;
  const me = playerCellOf(payload, rows, cols);
  const isHere = (row: number, col: number) => row === me.row && col === me.col;
  const mark = (row: number, col: number) => getCell(payload, row, col)?.v;
  const next = new Set<string>();
  for (const { row, col, dx, dy, kind } of corridors(payload, rows, cols)) {
    if (kind !== 'join' || !(isHere(row, col) || mark(row, col) === 1)) continue;
    if (mark(row + dy, col + dx) === 0) next.add(`${row + dy},${col + dx}`);
  }
  return (row, col) => {
    if (isHere(row, col)) return 'here';
    if (mark(row, col) !== 0) return 'seen';
    return next.has(`${row},${col}`) ? 'next' : 'fog';
  };
}

function isMark(v: unknown): boolean {
  return v === 0 || v === 1;
}
