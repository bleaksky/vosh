import { describe, expect, it } from 'vitest';
import { aabahranMapPacket } from '../../test/aabahranGmcp';
import { exploredOf, roomNumbers } from './mapExplore';
import {
  gridDims,
  gridRooms,
  offFloorLayers,
  type MapTilesPayload,
  type ServerCell,
} from './mapTiles';

/** One row of rooms with you in the first, each with its exits. The room
 *  in column c is number 100 + c, which the exits beside it name. */
const row = (...exits: string[]): MapTilesPayload => {
  const line: Record<string, ServerCell> = {};
  exits.forEach((e, c) => {
    const ex = { e: 101 + c, w: 99 + c };
    line[c] = { s: 1, e, ex, ...(c === 0 ? { h: 1 } : {}) };
  });
  return { r: 2, g: { 0: line } };
};
const read = (payload: MapTilesPayload, count: number, ...walked: number[]) => {
  const explored = exploredOf(payload, new Set(walked));
  return Array.from({ length: count }, (_, c) => explored?.at(0, c));
};

describe('explore mode', () => {
  it('shows the rooms you explored, the next ones and the rest', () => {
    expect(read(row('e', 'we', 'we', 'w'), 4, 100, 101)).toEqual(['here', 'seen', 'next', 'fog']);
  });

  it('knows the room you are in before the game names it', () => {
    expect(read(row('e', 'we', 'w'), 3)).toEqual(['here', 'next', 'fog']);
  });

  it('takes a step only along an exit that lands on the next room', () => {
    expect(read(row('E', 'we'), 2, 100)).toEqual(['here', 'fog']);
    expect(read(row('', 'w'), 2, 100)).toEqual(['here', 'fog']);
  });

  it('is off until Vosh knows whose rooms to show', () => {
    expect(exploredOf(row('e', 'w'), null)).toBeNull();
  });

  it('reads a room on another floor from the way up to it', () => {
    const payload: MapTilesPayload = {
      g: { 0: { 0: { h: 1, e: 'u', ex: { u: 200 } } } },
      zr: [
        { x: 0, y: 0, z: 1, e: 'ed', ex: { e: 201, d: 100 } },
        { x: 1, y: 0, z: 1, e: 'w', ex: { w: 200 } },
      ],
    };
    const { walked } = exploredOf(payload, new Set([200]))!;
    expect([walked(0, 0, 1), walked(1, 0, 1)]).toEqual([true, false]);
  });
});

describe('the number of each room', () => {
  it.each([
    'caranduin-the-common-road',
    'caranduin-west-of-the-fountain',
    'dark-castle-maw-immortal',
    'mahn-tor-an-enormous-gate',
    'val-miran-central-square',
  ])('comes from the exits on the map of %s', (name) => {
    const payload = aabahranMapPacket(`${name}.gmcp`).data as MapTilesPayload;
    const numbers = roomNumbers(payload);
    const { rows, cols } = gridDims(payload);
    const [above, below, searched] = offFloorLayers(payload);
    const spots = [
      ...gridRooms(payload, rows, cols).map(({ row, col }) => `${col},${row},0`),
      ...searched.map(({ x, y, z }) => `${x},${y},${z}`),
    ];
    expect(spots.filter((spot) => !numbers.has(spot))).toEqual([]);
    // The older lists name no exits, so a room at the edge that only they
    // have can go without a number until you come closer.
    const older = [...above, ...below].filter(({ x, y, z }) => !numbers.has(`${x},${y},${z}`));
    expect(older.length).toBeLessThanOrEqual(2);
  });
});
