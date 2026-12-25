// A color as the wheel shows it: its hue as an angle from the top, its
// strength from the middle out, and its brightness.

import { hexOrBlack, toHex } from '../../theme/color';

export interface Hsv {
  /** 0 to 360. */
  h: number;
  /** 0 to 1, as `v` is. */
  s: number;
  v: number;
}

export function hsvOf(hex: string): Hsv {
  const rgb = hexOrBlack(hex);
  const [r, g, b] = [rgb.r / 255, rgb.g / 255, rgb.b / 255];
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  let h = 0;
  if (d > 0) {
    if (v === r) h = ((g - b) / d + 6) % 6;
    else if (v === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: h * 60, s: v > 0 ? d / v : 0, v };
}

export function hexOfHsv({ h, s, v }: Hsv): string {
  const part = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return toHex({ r: part(5), g: part(3), b: part(1) });
}

/** The color at a point of the wheel, each side from -1 to 1. */
export function onWheel(x: number, y: number, v: number): Hsv {
  const h = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
  // On a wheel this dark you would see no color where you click.
  return { h, s: Math.min(1, Math.hypot(x, y)), v: v < 0.15 ? 1 : v };
}
