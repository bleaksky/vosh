import { describe, expect, it } from 'vitest';
import { dashMarks, DASHES, tickCount, tickMarks, ticksHeight, TICK_MIN } from './vitalsTicksFit';

describe('Ticks', () => {
  it('fits a tick every 4 px, never fewer than the floor', () => {
    expect(tickCount(254)).toBe(64);
    expect(tickCount(255)).toBe(64);
    expect(tickCount(258)).toBe(65);
    expect(tickCount(10)).toBe(TICK_MIN);
  });

  it('lights up to the value, the last one tallest, brighter toward it', () => {
    const ticks = tickMarks(50, null, 64);
    expect(ticks.filter((t) => t.state === 'lit')).toHaveLength(32);
    expect(ticks.findIndex((t) => t.now)).toBe(31);
    expect(ticks[0].alpha).toBeLessThan(ticks[30].alpha);
    expect(ticks[31].alpha).toBe(1);
    expect(ticks[40].alpha).toBe(1);
    expect(ticks[40].state).toBe('unlit');
  });

  it('stands a taller tick at each quarter', () => {
    const quarters = tickMarks(100, null, 64)
      .map((t, i) => (t.quarter ? i : -1))
      .filter((i) => i >= 0);
    expect(quarters).toEqual([16, 32, 48]);
  });

  it('lights the first tick for any value above 0 and none for a hidden one', () => {
    expect(tickMarks(0.5, null, 64).filter((t) => t.state === 'lit')).toHaveLength(1);
    expect(tickMarks(0, null, 64).some((t) => t.state === 'lit' || t.now)).toBe(false);
    expect(tickMarks(null, null, 64).some((t) => t.state !== 'unlit')).toBe(false);
  });

  it('draws the part a hit took pale', () => {
    const ticks = tickMarks(25, 50, 64);
    expect(ticks.filter((t) => t.state === 'lit')).toHaveLength(16);
    expect(ticks.filter((t) => t.state === 'gone')).toHaveLength(16);
  });
});

describe('Dashes', () => {
  it('fills whole dashes and the last one part of the way', () => {
    const dashes = dashMarks(50, null, DASHES);
    expect(dashes.filter((d) => d.fill === 1)).toHaveLength(9);
    expect(dashes[9].fill).toBe(0);
    const part = dashMarks(52, null, DASHES);
    expect(part[9].fill).toBeCloseTo(0.36, 2);
  });

  it('draws the dashes a hit took pale, and none for a hidden value', () => {
    const dashes = dashMarks(50, 75, DASHES);
    expect(dashes.flatMap((d, i) => (d.gone ? [i] : []))).toEqual([9, 10, 11, 12, 13]);
    expect(dashMarks(null, null, DASHES).every((d) => d.fill === 0 && !d.gone)).toBe(true);
  });
});

describe('the Ticks and Dashes height', () => {
  it('holds each row, its text and its mark', () => {
    expect(ticksHeight(13, 3, 12)).toBeGreaterThan(ticksHeight(13, 2, 12));
    expect(ticksHeight(13, 3, 12)).toBeGreaterThan(ticksHeight(13, 3, 8));
  });
});
