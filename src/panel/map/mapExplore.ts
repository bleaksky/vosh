import { asNumber } from '../../stores/store';
import { gridDims, gridRooms, offFloorLayers, type MapTilesPayload } from './mapTiles';

// Explore mode. Vosh keeps the number of each room your character walked
// (src-tauri/src/explored.rs). The map names no room by its number, but
// each exit names the room it leads to, so a room takes its number from
// the exits that lead to it. Every room of your floor is on the map
// because such an exit leads to it.

/** Whether you explored the room of your floor at row, col. */
export type Explored = (row: number, col: number) => boolean;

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
): Explored | null {
  if (!rooms) return null;
  const numbers = roomNumbers(payload);
  return (row, col) => {
    const num = numbers.get(spotOf(col, row, 0));
    return num !== undefined && rooms.has(num);
  };
}
