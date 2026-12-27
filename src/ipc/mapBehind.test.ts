import { describe, expect, it } from 'vitest';
import { DEFAULT_MAP_BEHIND, mapBehindOf, normalizeMapBehind } from './mapBehind';

describe('the map behind the text', () => {
  it('is off, at 60 percent, and dims in a fight until you change it', () => {
    expect(DEFAULT_MAP_BEHIND).toEqual({ on: false, brightness: 60, dim: true });
    expect(normalizeMapBehind(null)).toEqual(DEFAULT_MAP_BEHIND);
    expect(normalizeMapBehind({ on: 'yes', brightness: 'high' })).toEqual(DEFAULT_MAP_BEHIND);
  });

  it('reads a broadcast and holds the brightness to its range in steps of 5', () => {
    expect(normalizeMapBehind({ on: true, brightness: 85, dim: false })).toEqual({
      on: true,
      brightness: 85,
      dim: false,
    });
    const bright = (brightness: number) => normalizeMapBehind({ brightness }).brightness;
    expect([0, 12, 13, 400].map(bright)).toEqual([10, 10, 15, 100]);
  });

  it('takes the choices from a config', () => {
    expect(
      mapBehindOf({ map_behind: true, map_behind_brightness: 35, map_behind_dim: false }),
    ).toEqual({ on: true, brightness: 35, dim: false });
  });
});
