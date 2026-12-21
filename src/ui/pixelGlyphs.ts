// The shapes PixelDigits draws, kept apart for its test and for fast
// refresh.

/** Each character's five rows of three pixels, lit where a row has 1. */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '001', '001', '001'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  '-': ['000', '000', '111', '000', '000'],
  '−': ['000', '000', '111', '000', '000'],
  ':': ['000', '010', '000', '010', '000'],
};

/** The pixels of `text`, a list of fifteen lit flags for each character
 *  that has a shape. */
export function pixelGlyphs(text: string): boolean[][] {
  return [...text].flatMap((ch) => {
    const rows = GLYPHS[ch];
    return rows
      ? [
          rows
            .join('')
            .split('')
            .map((bit) => bit === '1'),
        ]
      : [];
  });
}
