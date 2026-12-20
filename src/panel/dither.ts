import type { CSSProperties } from 'react';

// A dithered fill for the area under a line, as Traces and the History
// pane draw it. The fill is a 1 px checker in the line's color, in an
// element laid over the chart. Its mask is the area itself, a path in a
// box `w` by `h` drawn as an SVG image and stretched to the element, so
// the checker stays 1 px whatever the chart's size, which a pattern
// inside a stretched SVG cannot do.

/** The mask that keeps a dither element to the area `d`, a path in a
 *  box `w` by `h`. */
export function areaMask(d: string, w: number, h: number): CSSProperties {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}' preserveAspectRatio='none'>` +
    `<path d='${d}'/></svg>`;
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  return { maskImage: url, WebkitMaskImage: url };
}
