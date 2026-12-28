import { describe, expect, it } from 'vitest';
import type { MapShapeInks } from '../../panel/map/mapShapes';
import type { MapTilesPayload } from '../../panel/map/mapTiles';
import { aabahranMapPacket } from '../../test/aabahranGmcp';
import { mapScene, sceneLight, type SceneSpace } from './mapScene';

const INKS: MapShapeInks = {
  light: false,
  ground: '#050403',
  text: '#c0bdbb',
  tertiary: '#63615f',
  accent: '#ef8f2f',
};
const WIDE: SceneSpace = { width: 1250, height: 560, textX: 14, cell: 7.8 };
const LEFT = 14 + 82 * 7.8;
const map = (name: string) => aabahranMapPacket(name).data as MapTilesPayload;
const square = map('val-miran-central-square.gmcp');
const sceneOf = (space: Partial<SceneSpace>, payload = square) =>
  mapScene(payload, { ...WIDE, ...space }, INKS, false);

describe('where the map draws', () => {
  it('stays right of column 82 and hides without 180 px of room', () => {
    expect(sceneOf({ width: LEFT + 179 })).toBeNull();
    const narrow = sceneOf({ width: LEFT + 181 });
    expect(narrow?.fadeFrom).toBe(LEFT);
    for (const s of narrow?.shapes ?? []) expect(s.x + s.w).toBeGreaterThan(LEFT);
  });

  it('fades in only while the map is wider than its room', () => {
    expect(sceneOf({ width: 1000 })?.fadeFrom).not.toBeNull();
    expect(sceneOf({ width: 1600 })?.fadeFrom).toBeNull();
  });

  const you = (zoom: number) =>
    sceneOf({ zoom })!.shapes.find((s) => s.kind === 'box' && s.color === INKS.accent)!;

  it('puts your room in the middle of the strip at every zoom', () => {
    // The strip runs from 653.6 to 1250, so its middle is 952. An even
    // side lies half a pixel in, so its edge is sharp.
    for (const zoom of [1, 1.75, 3]) {
      const { x, y, w, h } = you(zoom);
      const half = w % 2 === 0 ? 0.5 : 0;
      expect([x + w / 2, y + h / 2]).toEqual([952 + half, 280 + half]);
    }
    // A pitch of 26 takes rooms of 14 px, and 78 takes rooms of 42.
    expect([you(1).w, you(3).w]).toEqual([14, 42]);
  });

  it('zooms to larger rooms with lines as thin as before', () => {
    const rings = (zoom: number) => sceneOf({ zoom })!.shapes.filter((s) => s.kind === 'ring');
    expect(rings(3).length).toBeLessThan(rings(1).length / 2);
    expect(new Set(rings(3).map((s) => s.line))).toEqual(new Set([1]));
    // The rooms run past the edge, so the left side fades.
    expect([sceneOf({ zoom: 1 })?.fadeFrom, sceneOf({ zoom: 3 })?.fadeFrom]).toEqual([null, LEFT]);
  });

  it('has nothing to draw for a push with no rooms', () => {
    expect(sceneOf({}, {} as MapTilesPayload)).toBeNull();
  });
});

it('shows explore mode only while it is on and the game marks the rooms', () => {
  const rooms = { 2: { 2: { h: 1, s: 1, e: 'e', v: 1 }, 3: { s: 1, e: 'w', v: 0 } } };
  const yellow = (g: object, explore: boolean) =>
    mapScene({ r: 2, g } as MapTilesPayload, WIDE, INKS, explore)?.shapes.some(
      (s) => s.color === '#ffd23c',
    );
  expect([yellow(rooms, true), yellow(rooms, false)]).toEqual([true, false]);
  expect(yellow({ 2: { 2: { h: 1, s: 1, e: 'e' }, 3: { s: 1, e: 'w' } } }, true)).toBe(false);
});

it('follows the slider and keeps 60 percent of it in a fight', () => {
  expect([sceneLight(100, false), sceneLight(60, false)]).toEqual([1, 0.6]);
  expect(sceneLight(50, true)).toBeCloseTo(0.3);
});
