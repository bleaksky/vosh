import { describe, expect, it } from 'vitest';
import { capSlat, SLATS, SLATS_TALL, slatMarks, slatsHeight } from './vitalsSlatsFit';

describe('Slats', () => {
  it('stands 18 slats 2 px tall and 1 px apart', () => {
    expect(SLATS).toBe(18);
    expect(SLATS_TALL).toBe(53);
  });

  it('lights from the foot up to the value, stronger toward it', () => {
    const slats = slatMarks(50, null);
    expect(slats.filter((s) => s.state === 'lit')).toHaveLength(9);
    expect(slats[0].alpha).toBeLessThan(slats[8].alpha);
    expect(slats[8].alpha).toBe(1);
  });

  it('lights one slat for any value above 0, and none for a hidden one', () => {
    expect(slatMarks(1, null).filter((s) => s.state === 'lit')).toHaveLength(1);
    expect(slatMarks(0, null).some((s) => s.state !== 'unlit')).toBe(false);
    expect(slatMarks(null, null).some((s) => s.state !== 'unlit')).toBe(false);
  });

  it('draws the part a hit took pale', () => {
    const slats = slatMarks(50, 100);
    expect(slats.filter((s) => s.state === 'gone')).toHaveLength(9);
  });

  it('sets the cap on the slat of the recent high, never under the value', () => {
    expect(capSlat(50, 100)).toBe(17);
    expect(capSlat(50, null)).toBe(8);
    expect(capSlat(50, 20)).toBe(8);
    expect(capSlat(0, null)).toBe(0);
    expect(capSlat(null, 80)).toBe(-1);
  });

  it('holds the value, the column and the label', () => {
    expect(slatsHeight(13)).toBeGreaterThan(SLATS_TALL);
  });
});
