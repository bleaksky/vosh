import { describe, expect, it } from 'vitest';
import { farness, pathKey, pathOf, unitKey, unitOf } from './places';
import type { Path } from './tree';

describe('the place a block writes on itself', () => {
  it('reads back', () => {
    const path: Path = [
      [3, 0],
      [12, 1],
    ];
    expect(pathOf(pathKey(path))).toEqual(path);
    expect(pathOf(pathKey([]))).toEqual([]);
    expect(unitOf(unitKey(path, 4))).toEqual({ path, i: 4 });
    expect(unitOf(unitKey([], 0))).toEqual({ path: [], i: 0 });
  });
});

describe('the block nearest to the pointer', () => {
  const box = (left: number, top: number) =>
    ({ left, top, right: left + 60, bottom: top + 30 }) as DOMRectReadOnly;

  it('is on the line you point at', () => {
    expect(farness(30, 15, box(0, 0))).toBe(0);
    // 100 px past the end of its own line, and 25 px over the next one.
    expect(farness(160, 15, box(0, 0))).toBeLessThan(farness(160, 15, box(130, 40)));
  });
});
