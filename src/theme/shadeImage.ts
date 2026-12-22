import type { Rgb } from './color';

// The shade of Settings, Theme, Glass and shade, drawn pixel by pixel for
// the page where xterm draws the terminal. The page's CSS gradient comes
// out on Windows in a grid of dots, each channel its own, since Chromium
// dithers a gradient that way. This draws the fade and the grain of the
// native renderer's band shader (src-tauri/src/native/gpu/shaders/
// band.wgsl) instead, so the shade reads the same on every platform.

/** The side a shade darkens. */
export type ShadeSide = 'left' | 'right' | 'edges';

/** What a drawn shade needs: its size in device pixels, its side, how
 *  dark it gets at most, 0 to 1, and the ground it darkens. */
export interface ShadeAsk {
  width: number;
  height: number;
  side: ShadeSide;
  alpha: number;
  ground: Rgb;
}

/** The shade's color, the ground at 35 percent of its light, as
 *  styles/glass.css mixes it. */
export function shadeColor(ground: Rgb): Rgb {
  return {
    r: Math.round(ground.r * 0.35),
    g: Math.round(ground.g * 0.35),
    b: Math.round(ground.b * 0.35),
  };
}

const fract = (v: number) => v - Math.floor(v);

/** Interleaved gradient noise, 0 to 1, for the pixel whose center is at
 *  `x`, `y`. The band shader draws its grain with the same noise. */
export function grain(x: number, y: number): number {
  return fract(52.9829189 * fract(0.06711056 * x + 0.00583715 * y));
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** How far into the shade the point at `px` across and `py` down, each 0
 *  to 1, lies, eased in and out, 0 where the shade has gone. Dark on the
 *  left fades out 72 percent across, dark on the right the same from the
 *  right, and the edges clear inside 42 percent of the way to a corner. */
export function shadeAt(side: ShadeSide, px: number, py: number): number {
  let t: number;
  if (side === 'left') t = 1 - px / 0.72;
  else if (side === 'right') t = 1 - (1 - px) / 0.72;
  else {
    const d = Math.hypot((px - 0.5) * 2, (py - 0.5) * 2) / Math.SQRT2;
    t = (d - 0.42) / 0.58;
  }
  return ease(Math.min(1, Math.max(0, t)));
}

/** The shade's pixels, RGBA and not premultiplied, `width` by `height`.
 *  The grain sits in the alpha, at most half a step of the color it
 *  leaves under it, so the blend rounds the fade into no steps. A ground
 *  so dark that the shade barely moves it gets no grain. */
export function shadePixels(ask: ShadeAsk): Uint8ClampedArray<ArrayBuffer> {
  const { width, height, side, alpha, ground } = ask;
  const out = new Uint8ClampedArray(width * height * 4);
  const color = shadeColor(ground);
  // How far the shade at full alpha moves the ground, on average, in
  // steps of 255, and the alpha that moves it half a step.
  const reach = (ground.r - color.r + ground.g - color.g + ground.b - color.b) / 3;
  const step = reach >= 2 ? 1 / reach : 0;
  // A shade from a side changes only across, so each column's alpha is
  // worked out once.
  const across =
    side === 'edges'
      ? null
      : Float64Array.from({ length: width }, (_, x) => shadeAt(side, (x + 0.5) / width, 0));
  for (let y = 0; y < height; y++) {
    const py = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const t = across ? across[x] : shadeAt(side, (x + 0.5) / width, py);
      const i = (y * width + x) * 4;
      out[i] = color.r;
      out[i + 1] = color.g;
      out[i + 2] = color.b;
      if (t <= 0) continue;
      const a = t * alpha + (grain(x + 0.5, y + 0.5) - 0.5) * step;
      out[i + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255);
    }
  }
  return out;
}
