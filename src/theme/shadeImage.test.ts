import { describe, expect, it } from 'vitest';
import { grain, shadeAt, shadeColor, shadePixels, type ShadeAsk } from './shadeImage';

const GROUND = { r: 7, g: 15, b: 18 };

function ask(over: Partial<ShadeAsk> = {}): ShadeAsk {
  return { width: 200, height: 60, side: 'right', alpha: 0.6, ground: GROUND, ...over };
}

/** The alpha at `x`, `y`, 0 to 255. */
function alphaAt(px: Uint8ClampedArray, width: number, x: number, y: number): number {
  return px[(y * width + x) * 4 + 3];
}

/** The mean alpha of column `x`, 0 to 1. */
function columnAlpha(px: Uint8ClampedArray, width: number, height: number, x: number): number {
  let sum = 0;
  for (let y = 0; y < height; y++) sum += alphaAt(px, width, x, y);
  return sum / height / 255;
}

describe('the drawn shade', () => {
  it('takes the ground at 35 percent of its light, as glass.css mixes it', () => {
    expect(shadeColor(GROUND)).toEqual({ r: 2, g: 5, b: 6 });
    const px = shadePixels(ask());
    expect([px[0], px[1], px[2]]).toEqual([2, 5, 6]);
  });

  it('fades as the band shader does, eased and gone 72 percent across', () => {
    expect(shadeAt('left', 0, 0.5)).toBe(1);
    expect(shadeAt('left', 0.72, 0.5)).toBe(0);
    expect(shadeAt('left', 0.9, 0.5)).toBe(0);
    expect(shadeAt('left', 0.36, 0.5)).toBeCloseTo(0.5, 5);
    expect(shadeAt('right', 1, 0.5)).toBe(1);
    expect(shadeAt('right', 0.2, 0.5)).toBe(0);
    expect(shadeAt('edges', 0.5, 0.5)).toBe(0);
    expect(shadeAt('edges', 0, 0)).toBe(1);
    expect(shadeAt('edges', 1, 1)).toBe(1);
  });

  it('leaves no alpha where the shade has gone, and darkens toward its side', () => {
    const { width, height } = ask();
    const right = shadePixels(ask());
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < 50; x++) expect(alphaAt(right, width, x, y)).toBe(0);
    }
    expect(columnAlpha(right, width, height, width - 1)).toBeCloseTo(0.6, 2);
    const left = shadePixels(ask({ side: 'left' }));
    expect(columnAlpha(left, width, height, 0)).toBeCloseTo(0.6, 2);
    expect(columnAlpha(left, width, height, width - 1)).toBe(0);
  });

  it('keeps the fade it is meant to have, with grain of half a step', () => {
    const { width, height } = ask();
    const px = shadePixels(ask({ height: 120 }));
    // 0.65 of the ground's light, on average, is what the shade moves at
    // full alpha, so half a step of it is this much alpha either way.
    const reach = (7 + 15 + 18) / 3 - (2 + 5 + 6) / 3;
    const half = 0.5 / reach;
    for (let x = 60; x < width; x += 7) {
      const want = shadeAt('right', (x + 0.5) / width, 0) * 0.6;
      // A column's mean stays within a quarter of a step of the fade.
      expect(Math.abs(columnAlpha(px, width, 120, x) - want)).toBeLessThan(half / 2);
      for (let y = 0; y < height; y++) {
        expect(Math.abs(alphaAt(px, width, x, y) / 255 - want)).toBeLessThanOrEqual(
          half + 0.5 / 255,
        );
      }
    }
  });

  it('draws the grain from the noise of the band shader', () => {
    // fract(52.9829189 * fract(0.5 * (0.06711056 + 0.00583715)))
    expect(grain(0.5, 0.5)).toBeCloseTo(0.9325, 4);
    for (const [x, y] of [
      [3.5, 9.5],
      [100.5, 2.5],
      [1919.5, 1079.5],
    ]) {
      expect(grain(x, y)).toBeGreaterThanOrEqual(0);
      expect(grain(x, y)).toBeLessThan(1);
    }
  });

  it('puts no grain on a ground the shade barely moves', () => {
    const { width, height } = ask();
    const px = shadePixels(ask({ ground: { r: 1, g: 1, b: 2 } }));
    for (let x = 60; x < width; x += 11) {
      const want = Math.round(shadeAt('right', (x + 0.5) / width, 0) * 0.6 * 255);
      for (let y = 0; y < height; y++) expect(alphaAt(px, width, x, y)).toBe(want);
    }
  });

  it('darkens the corners at the edges and clears the middle', () => {
    const { width, height } = ask({ side: 'edges' });
    const px = shadePixels(ask({ side: 'edges' }));
    expect(alphaAt(px, width, width / 2, height / 2)).toBe(0);
    expect(alphaAt(px, width, 0, 0)).toBeGreaterThan(140);
    expect(alphaAt(px, width, width - 1, height - 1)).toBeGreaterThan(140);
  });
});
