import { describe, expect, it } from 'vitest';
import { exploredOf } from './mapExplore';
import type { MapTilesPayload, ServerCell } from './mapTiles';

/** One row of rooms, each its exits and its mark, with you in the first. */
const row = (...cells: [e: string, v?: number][]): MapTilesPayload => {
  const line: Record<string, ServerCell> = {};
  cells.forEach(([e, v], c) => {
    line[c] = { s: 1, e, ...(c === 0 ? { h: 1 } : {}), ...(v === undefined ? {} : { v }) };
  });
  return { r: 2, g: { 0: line } };
};
const read = (payload: MapTilesPayload, count: number) => {
  const at = exploredOf(payload);
  return at && Array.from({ length: count }, (_, c) => at(0, c));
};

describe('explore mode', () => {
  it('shows the rooms you explored, the next ones and the rest', () => {
    expect(read(row(['e', 1], ['we', 1], ['we', 0], ['w', 0]), 4)).toEqual([
      'here',
      'seen',
      'next',
      'fog',
    ]);
  });

  it('knows the room you are in before the game marks it', () => {
    // The game sends the map of a new room and marks the room after.
    expect(read(row(['e', 0], ['we', 0], ['w', 0]), 3)).toEqual(['here', 'next', 'fog']);
  });

  it('takes a step only along an exit that lands on the next room', () => {
    expect(read(row(['E', 1], ['we', 0]), 2)).toEqual(['here', 'fog']);
    expect(read(row(['', 1], ['w', 0]), 2)).toEqual(['here', 'fog']);
  });

  it('keeps a room that never counts out of the hunt', () => {
    const payload = row(['e', 1], ['we'], ['w', 0]);
    expect(read(payload, 3)).toEqual(['here', 'seen', 'fog']);
  });

  it('is off while the game marks no room', () => {
    expect(exploredOf(row(['e'], ['w']))).toBeNull();
    expect(exploredOf({})).toBeNull();
  });
});
