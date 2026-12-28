import { describe, expect, it } from 'vitest';
import { aabahranMapPacket } from '../../test/aabahranGmcp';
import { exploredOf } from './mapExplore';
import { gridPlace } from './mapPaint';
import { sectorForCode } from './mapPalette';
import { NEXT_COLORS, mapShapes, type MapShape, type MapShapeInks } from './mapShapes';
import {
  DOOR_COLORS,
  getCell,
  gridDims,
  gridRooms,
  playerCellOf,
  sectorCodeOf,
  type MapTilesPayload,
} from './mapTiles';

const DARK: MapShapeInks = {
  light: false,
  ground: '#050403',
  text: '#c0bdbb',
  tertiary: '#63615f',
  accent: '#ef8f2f',
};
const LIGHT: MapShapeInks = {
  light: true,
  ground: '#e5e9f0',
  text: '#3c4353',
  tertiary: '#6a7488',
  accent: '#5374b3',
};
const SQUARE = aabahranMapPacket('val-miran-central-square.gmcp').data as MapTilesPayload;

/** The packet with a mark on each room of your floor: explored within
 *  `near` rooms of you. */
function marked(payload: MapTilesPayload, near: number): MapTilesPayload {
  const { rows, cols } = gridDims(payload);
  const me = playerCellOf(payload, rows, cols);
  const copy = structuredClone(payload);
  for (const { row, col } of gridRooms(copy, rows, cols)) {
    const cell = getCell(copy, row, col);
    if (cell) cell.v = Math.abs(row - me.row) + Math.abs(col - me.col) <= near ? 1 : 0;
  }
  return copy;
}

const placeOf = (payload: MapTilesPayload) => {
  const { rows, cols } = gridDims(payload);
  const { row, col } = playerCellOf(payload, rows, cols);
  return gridPlace('squares', 420, 420, 1, row, col, false);
};
const shapesOf = (payload: MapTilesPayload, inks = DARK, explore = true) =>
  mapShapes(payload, placeOf(payload), inks, explore ? exploredOf(payload) : null);
const small = (g: Record<string, Record<string, object>>, rest: object = {}): MapTilesPayload =>
  ({ r: 2, g, ...rest }) as unknown as MapTilesPayload;
const centerOf = (s: MapShape) => [s.x + s.w / 2, s.y + s.h / 2];

describe('the map without explore mode', () => {
  it('gives each room the color of its terrain, fainter as it is farther', () => {
    const payload = small({ 2: { 2: { h: 1, s: 1 }, 3: { s: 3 } }, 0: { 0: { s: 6 } } });
    const { rooms } = shapesOf(payload, DARK, false);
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
    for (const explore of [true, false]) {
      const payload = marked(SQUARE, 3);
      const { rows, cols } = gridDims(payload);
      const { ox, oy, pitch, size } = placeOf(payload);
      const half = size / 2 - 0.01;
      const { under } = shapesOf(payload, DARK, explore);
      for (const { row, col } of gridRooms(payload, rows, cols)) {
        const [x, y] = [ox + col * pitch, oy + row * pitch];
        const over = under.filter(
          (s) => s.x < x + half && s.x + s.w > x - half && s.y < y + half && s.y + s.h > y - half,
        );
        expect(over).toEqual([]);
      }
    }
  });

  it('draws a way two rooms share once', () => {
    const payload = small({ 2: { 2: { h: 1, s: 1, e: 'e' }, 3: { s: 1, e: 'w' } } });
    expect(shapesOf(payload, DARK, false).under).toHaveLength(1);
  });
});

describe('the map in explore mode', () => {
  it('fills the rooms you explored and rings the next ones in yellow', () => {
    const payload = marked(SQUARE, 3);
    const explored = exploredOf(payload)!;
    const { rows, cols } = gridDims(payload);
    const { ox, oy, pitch, size } = placeOf(payload);
    for (const [inks, yellow] of [
      [DARK, NEXT_COLORS.dark],
      [LIGHT, NEXT_COLORS.light],
    ] as const) {
      const { rooms } = shapesOf(payload, inks);
      for (const { row, col, cell } of gridRooms(payload, rows, cols)) {
        const here = rooms.filter(
          (s) =>
            (s.kind === 'box' || s.kind === 'ring') &&
            centerOf(s)[0] === ox + col * pitch &&
            centerOf(s)[1] === oy + row * pitch,
        );
        const edges = here.filter((s) => s.kind === 'ring');
        const boxes = here.filter((s) => s.kind === 'box');
        expect(edges).toHaveLength(1);
        const { border, halo } = sectorForCode(sectorCodeOf(cell.s));
        const want = {
          here: [inks.accent, inks.accent, size + 2],
          seen: [inks.light ? border : halo, border, size + 1],
          next: [yellow, undefined, size + 1.5],
          fog: [inks.tertiary, undefined, 8],
        }[explored(row, col)];
        expect([edges[0].color, boxes[0]?.color, edges[0].w]).toEqual(want);
      }
    }
  });

  it('keeps the color of a door and dims the ways you do not know', () => {
    const payload = small({
      2: { 2: { h: 1, s: 1, e: 'e', v: 1 }, 3: { s: 1, e: 'we', v: 0 }, 4: { s: 1, e: 'w', v: 0 } },
    });
    payload.g![2][3] = { ...(payload.g![2][3] as object), d: { e: 'closed' } };
    const [near, far] = shapesOf(payload).under;
    expect([near.color, far.color]).toEqual([DARK.tertiary, DOOR_COLORS.closed]);
    expect(near.alpha).toBeGreaterThan(far.alpha);
  });

  it('leaves out a room on another floor that you have not explored', () => {
    const payload = small(
      { 2: { 2: { h: 1, s: 1, e: 'u', v: 1 } } },
      {
        zr: [
          { x: 1, y: 1, z: 1, s: 3, e: '', v: 1 },
          { x: 3, y: 1, z: 1, s: 6, e: '', v: 0 },
        ],
      },
    );
    const colors = shapesOf(payload).under.map((s) => s.color);
    expect(colors).toEqual([sectorForCode('3').border]);
  });
});
