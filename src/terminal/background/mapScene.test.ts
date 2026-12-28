import { describe, expect, it } from 'vitest';
import type { MapTilesPayload } from '../../panel/map/mapTiles';
import { aabahranMapPacket } from '../../test/aabahranGmcp';
import { mapScene, sceneLight, type BackgroundShape, type SceneSpace } from './mapScene';

const INKS = { text: '#cecbc9', accent: '#ef8f2f' };
const WIDE: SceneSpace = { width: 1250, height: 560, textX: 14, cell: 7.8 };
const map = (name: string) => aabahranMapPacket(name).data as MapTilesPayload;
const square = map('val-miran-central-square.gmcp');

/** A small map with you at [2][2]. */
const small = (g: Record<string, Record<string, object>>): MapTilesPayload =>
  ({ r: 2, g }) as unknown as MapTilesPayload;
const YOU = { h: 1, s: 1 };

const boxes = (shapes: BackgroundShape[]) =>
  shapes.map(({ x, y, w, h }) => [x, y, w, h].map((v) => Math.round(v * 100) / 100));

describe('where the map draws', () => {
  it('stays right of column 82 and hides without 180 px of room', () => {
    const left = 14 + 82 * 7.8;
    expect(mapScene(square, { ...WIDE, width: left + 179 }, INKS)).toBeNull();
    const narrow = mapScene(square, { ...WIDE, width: left + 181 }, INKS);
    expect(narrow?.fadeFrom).toBe(left);
    for (const s of [...(narrow?.faint ?? []), ...(narrow?.bright ?? [])]) {
      expect(s.x + s.w).toBeGreaterThan(left);
    }
  });

  it('fades in only while the map is wider than its room', () => {
    expect(mapScene(square, { ...WIDE, width: 1000 }, INKS)?.fadeFrom).not.toBeNull();
    const wide = mapScene(square, { ...WIDE, width: 1600 }, INKS);
    expect(wide?.fadeFrom).toBeNull();
  });

  it('puts your room in the middle of the strip, in the accent', () => {
    const you = mapScene(square, WIDE, INKS)?.bright.filter((s) => s.color === INKS.accent) ?? [];
    // The strip runs from 653.6 to 1250, so its middle is 952, and a pitch
    // of 27 is held to 26, whose room is 14 px.
    expect(you.map((s) => s.kind)).toEqual(['box', 'ring']);
    expect([you[0].x + you[0].w / 2, you[0].y + you[0].h / 2]).toEqual([952.5, 280.5]);
    expect([you[0].alpha, you[1].alpha]).toEqual([0.3, 1]);
  });

  it('zooms around your room, with larger rooms and lines as thin as before', () => {
    const at = (zoom: number) => mapScene(square, { ...WIDE, zoom }, INKS)!;
    const you = (zoom: number) => at(zoom).bright.find((s) => s.color === INKS.accent)!;
    for (const zoom of [1, 1.75, 3]) {
      const { x, y, w, h } = you(zoom);
      expect([x + w / 2, y + h / 2]).toEqual([952.5, 280.5]);
    }
    // A pitch of 26 takes rooms of 14 px, and 78 takes rooms of 42.
    expect([you(1).w, you(3).w]).toEqual([14, 42]);
    const rooms = (zoom: number) => at(zoom).faint.filter((s) => s.kind === 'ring');
    expect(rooms(3).length).toBeLessThan(rooms(1).length / 2);
    expect(new Set(rooms(3).map((s) => s.line))).toEqual(new Set([1]));
    const doors = at(3).bright.filter((s) => s.kind === 'box' && s.color !== INKS.accent);
    expect(doors.every((s) => Math.min(s.w, s.h) === 2)).toBe(true);
    // The rooms run past the edge, so the left side fades.
    expect([at(1).fadeFrom, at(3).fadeFrom]).toEqual([null, 14 + 82 * 7.8]);
  });

  it('has nothing to draw for a push with no rooms', () => {
    expect(mapScene({} as MapTilesPayload, WIDE, INKS)).toBeNull();
    expect(mapScene(small({ 2: { 2: {} } }), WIDE, INKS)?.bright.length ?? 0).toBeLessThan(6);
  });
});

describe('what the map draws', () => {
  it('gives color to the doors and your room only', () => {
    for (const name of ['val-miran-central-square.gmcp', 'dark-castle-maw-immortal.gmcp']) {
      const scene = mapScene(map(name), WIDE, INKS);
      expect(scene?.faint.length).toBeGreaterThan(0);
      expect(new Set(scene?.faint.map((s) => s.color))).toEqual(new Set([INKS.text]));
      const doors = ['#d4a14a', '#c64545', '#e07fb8', INKS.accent];
      for (const s of scene?.bright ?? []) expect(doors).toContain(s.color);
    }
  });

  it('draws the line two rooms share once, at the strength of both', () => {
    const scene = mapScene(
      small({ 2: { 2: { ...YOU, e: 'e' }, 3: { s: 1, e: 'w' } } }),
      { ...WIDE, height: 400 },
      INKS,
    );
    const lines = scene?.faint.filter((s) => s.h === 1 && s.w === 12) ?? [];
    expect(lines).toHaveLength(1);
    // 0.7 from your room and 0.63 from the next, stacked.
    expect(lines[0].alpha).toBeCloseTo(0.7 + 0.63 - 0.7 * 0.63);
  });

  it('draws a closed door 2 px thick and a hidden one in dashes', () => {
    const door = (d: string) =>
      mapScene(
        small({ 2: { 2: { ...YOU, e: 'e', d: { e: d } }, 3: { s: 1, e: 'w' } } }),
        { ...WIDE, height: 400 },
        INKS,
      )?.bright.filter((s) => s.color !== INKS.accent) ?? [];
    const closed = door('closed');
    expect(closed.map((s) => s.color)).toEqual(['#d4a14a', '#d4a14a']);
    expect(boxes(closed).every(([, , w, h]) => w === 11 && h === 2)).toBe(true);
    const hidden = door('hidden');
    expect(hidden.length).toBeGreaterThan(2);
    expect(boxes(hidden).every(([, , w, h]) => w <= 3 && h === 2)).toBe(true);
  });

  it('marks a room with a way up or down', () => {
    const scene = mapScene(
      small({ 2: { 2: { ...YOU, e: 'e' }, 3: { s: 1, e: 'wud' } } }),
      WIDE,
      INKS,
    );
    const marks = scene?.faint.filter((s) => s.kind === 'up' || s.kind === 'down') ?? [];
    expect(marks.map((s) => [s.kind, s.w, s.h])).toEqual([
      ['up', 5, 3.5],
      ['down', 5, 3.5],
    ]);
  });
});

describe('how bright the map is', () => {
  it('follows the slider, with the doors and your room half again as bright', () => {
    expect(sceneLight(60, false)).toEqual({ faint: 0.6, bright: 0.8999999999999999 });
    expect(sceneLight(100, false)).toEqual({ faint: 1, bright: 1 });
  });

  it('keeps 60 percent of it in a fight', () => {
    expect(sceneLight(50, true).faint).toBeCloseTo(0.3);
    expect(sceneLight(50, true).bright).toBeCloseTo(0.45);
  });
});
