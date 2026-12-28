import { describe, expect, it } from 'vitest';
import { aabahranMapPacket } from '../../test/aabahranGmcp';
import { exploredOf, roomNumbers } from './mapExplore';
import { exploredFill, gridPlace } from './mapPaint';
import { sectorForCode } from './mapPalette';
import { mapShapes, type MapShape, type MapShapeInks } from './mapShapes';
import {
  DOOR_COLORS,
  gridDims,
  gridRooms,
  playerCellOf,
  sectorCodeOf,
  type MapTilesPayload,
} from './mapTiles';

const DARK: MapShapeInks = {
  light: false,
  ground: '#050403',
  tertiary: '#63615f',
  accent: '#ef8f2f',
};
const LIGHT: MapShapeInks = {
  light: true,
  ground: '#e5e9f0',
  tertiary: '#6a7488',
  accent: '#5374b3',
};
const SQUARE = aabahranMapPacket('val-miran-central-square.gmcp').data as MapTilesPayload;

/** The rooms of your floor within `near` rooms of you, by number. */
function walkedNear(payload: MapTilesPayload, near: number): Set<number> {
  const { rows, cols } = gridDims(payload);
  const me = playerCellOf(payload, rows, cols);
  const numbers = roomNumbers(payload);
  const rooms = gridRooms(payload, rows, cols)
    .filter(({ row, col }) => Math.abs(row - me.row) + Math.abs(col - me.col) <= near)
    .map(({ row, col }) => numbers.get(`${col},${row},0`)!);
  return new Set(rooms);
}

const placeOf = (payload: MapTilesPayload) => {
  const { rows, cols } = gridDims(payload);
  const { row, col } = playerCellOf(payload, rows, cols);
  return gridPlace('squares', 420, 420, 1, row, col, false);
};
const shapesOf = (
  payload: MapTilesPayload,
  inks = DARK,
  walked: ReadonlySet<number> | null = new Set(),
) => mapShapes(payload, placeOf(payload), inks, exploredOf(payload, walked));
const small = (g: Record<string, Record<string, object>>, rest: object = {}): MapTilesPayload =>
  ({ r: 2, g, ...rest }) as unknown as MapTilesPayload;
const centerOf = (s: MapShape) => [s.x + s.w / 2, s.y + s.h / 2];

describe('the map behind the text', () => {
  it('gives each room the color of its terrain, fainter as it is farther', () => {
    const payload = small({ 2: { 2: { h: 1, s: 1 }, 3: { s: 3 } }, 0: { 0: { s: 6 } } });
    const { rooms } = shapesOf(payload, DARK, null);
    const forest = sectorForCode('3');
    expect(rooms).toContainEqual(
      expect.objectContaining({ kind: 'box', color: forest.fill, alpha: 0.9 }),
    );
    expect(rooms).toContainEqual(
      expect.objectContaining({ kind: 'ring', color: forest.border, alpha: 0.9 * 0.8 }),
    );
    expect(rooms).toContainEqual(
      expect.objectContaining({ color: sectorForCode('6').fill, alpha: 0.72 }),
    );
  });

  it('puts no line under a room, on your floor or another', () => {
    for (const walked of [new Set<number>(), null]) {
      const payload = SQUARE;
      const { rows, cols } = gridDims(payload);
      const { ox, oy, pitch, size } = placeOf(payload);
      const half = size / 2 - 0.01;
      const { under } = shapesOf(payload, DARK, walked);
      for (const { row, col } of gridRooms(payload, rows, cols)) {
        const [x, y] = [ox + col * pitch, oy + row * pitch];
        const over = under.filter(
          (s) => s.x < x + half && s.x + s.w > x - half && s.y < y + half && s.y + s.h > y - half,
        );
        expect(over).toEqual([]);
      }
    }
  });

  it('keeps the color of a door', () => {
    const payload = small({
      2: { 2: { h: 1, s: 1, e: 'e' }, 3: { s: 1, e: 'we' }, 4: { e: 'w' } },
    });
    payload.g![2][3] = { ...(payload.g![2][3] as object), d: { e: 'closed' } };
    const [near, far] = shapesOf(payload, DARK, null).under;
    expect([near.color, far.color]).toEqual([DOOR_COLORS.open, DOOR_COLORS.closed]);
  });

  it('draws a way two rooms share once', () => {
    const payload = small({ 2: { 2: { h: 1, s: 1, e: 'e' }, 3: { s: 1, e: 'w' } } });
    expect(shapesOf(payload, DARK, null).under).toHaveLength(1);
  });
});

describe('the map in explore mode', () => {
  it('is the same map with the rooms you explored filled', () => {
    const { rows, cols } = gridDims(SQUARE);
    const { ox, oy, pitch, size } = placeOf(SQUARE);
    const me = playerCellOf(SQUARE, rows, cols);
    const walked = walkedNear(SQUARE, 8);
    const explored = exploredOf(SQUARE, walked)!;
    for (const inks of [DARK, LIGHT]) {
      const plain = shapesOf(SQUARE, inks, null);
      const mode = shapesOf(SQUARE, inks, walked);
      expect(mode.under).toEqual(plain.under);
      const drawn = new Set(plain.rooms.map((s) => JSON.stringify(s)));
      const added = mode.rooms.filter((s) => !drawn.has(JSON.stringify(s)));
      expect(mode.rooms).toHaveLength(plain.rooms.length + added.length);
      const want = gridRooms(SQUARE, rows, cols)
        .filter(({ row, col }) => explored(row, col) && !(row === me.row && col === me.col))
        .map(({ row, col, cell }) => ({
          at: [ox + col * pitch, oy + row * pitch],
          color: sectorForCode(sectorCodeOf(cell.s)).border,
        }));
      expect(added.map((s) => ({ at: centerOf(s), color: s.color }))).toEqual(want);
      expect(added.every((s) => s.kind === 'box' && s.w === size - 1)).toBe(true);
    }
  });

  it('keeps a far room bright enough to read', () => {
    const city = sectorForCode('1');
    expect(exploredFill(city, 0.9, false)).toEqual({ color: city.border, alpha: 0.45 });
    expect(exploredFill(city, 0.28, false).alpha).toBeCloseTo(0.3);
    expect(exploredFill(city, 0.28, true).alpha).toBeCloseTo(0.27);
  });
});
