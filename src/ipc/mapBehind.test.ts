import { describe, expect, it } from 'vitest';
import { DEFAULT_MAP_BEHIND, mapBehindOf, normalizeMapBehind } from './mapBehind';

describe('the map behind the text', () => {
  it('is off, at 60 percent with no zoom, and dims in a fight until you change it', () => {
    expect(DEFAULT_MAP_BEHIND).toEqual({
      on: false,
      brightness: 100,
      zoom: 100,
      dim: true,
      explore: false,
    });
    expect(normalizeMapBehind(null)).toEqual(DEFAULT_MAP_BEHIND);
    expect(normalizeMapBehind({ on: 'yes', brightness: 'high' })).toEqual(DEFAULT_MAP_BEHIND);
  });

  it('reads a broadcast and holds the brightness and the zoom to their steps', () => {
    const sent = { on: true, brightness: 85, zoom: 225, dim: false, explore: true };
    expect(normalizeMapBehind(sent)).toEqual(sent);
    const bright = (brightness: number) => normalizeMapBehind({ brightness }).brightness;
    expect([0, 12, 13, 400].map(bright)).toEqual([10, 10, 15, 100]);
    const zoom = (raw: unknown) => normalizeMapBehind({ zoom: raw }).zoom;
    expect([0, 112, 113, 290, 900, 'near', NaN].map(zoom)).toEqual([
      100, 100, 125, 300, 300, 100, 100,
    ]);
  });

  it('takes the choices from a config', () => {
    expect(
      mapBehindOf({
        map_behind: true,
        map_behind_brightness: 35,
        map_behind_zoom: 175,
        map_behind_dim: false,
        map_explore: true,
      }),
    ).toEqual({ on: true, brightness: 35, zoom: 175, dim: false, explore: true });
  });
});
