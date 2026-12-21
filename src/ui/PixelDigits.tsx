// A number in large pixels, as an old clock or a pager shows one. Each
// character is a grid three pixels wide and five tall, the lit pixels in
// the ink and the rest faint, so the shape of an 8 shows behind every
// digit. The size of a pixel comes from --pixel in the sheet. A screen
// reader hears the number as text. Characters with no shape, such as
// the s after a count, are left out of the grid and still read.

import { pixelGlyphs } from './pixelGlyphs';

export function PixelDigits({ text, className }: { text: string; className?: string }) {
  return (
    <span
      className={className ? `pixel-digits ${className}` : 'pixel-digits'}
      role="img"
      aria-label={text}
    >
      {pixelGlyphs(text).map((pixels, i) => (
        <span key={i} className="pixel-glyph">
          {pixels.map((on, j) => (
            <i key={j} className={on ? 'is-on' : undefined} />
          ))}
        </span>
      ))}
    </span>
  );
}
