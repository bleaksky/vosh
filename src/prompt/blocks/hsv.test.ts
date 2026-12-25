import { describe, expect, it } from 'vitest';
import { hexOfHsv, hsvOf, onWheel } from './hsv';

describe('a color on the wheel', () => {
  it('comes back as the hex it was', () => {
    const steps = ['00', '01', '33', '7f', 'd7', 'ff'];
    for (const r of steps)
      for (const g of steps)
        for (const b of steps) {
          const hex = `#${r}${g}${b}`;
          expect(hexOfHsv(hsvOf(hex))).toBe(hex);
        }
  });

  it('has red at the top, green low on the right, and white in the middle', () => {
    expect(hexOfHsv(onWheel(0, -1, 1))).toBe('#ff0000');
    const third = (Math.PI * 2) / 3;
    expect(hexOfHsv(onWheel(Math.sin(third), -Math.cos(third), 1))).toBe('#00ff00');
    expect(hexOfHsv(onWheel(0, 0, 1))).toBe('#ffffff');
  });

  it('stays on the rim when you drag past it', () => {
    expect(onWheel(3, 0, 1).s).toBe(1);
  });

  it('gets bright again when you pick a hue from near black', () => {
    expect(onWheel(0, -1, 0.05).v).toBe(1);
    expect(onWheel(0, -1, 0.5).v).toBe(0.5);
  });
});
