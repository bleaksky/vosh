import { describe, expect, it } from 'vitest';
import { cardRuns, colorNumber, type CardTerminal } from './cardEdges';

/** A buffer whose rows start on the true color given, or on none. */
function term(rows: (number | null)[]): CardTerminal {
  return {
    buffer: {
      active: {
        getLine: (row: number) =>
          row < 0 || row >= rows.length
            ? undefined
            : {
                getCell: () => ({
                  isBgRGB: () => rows[row] !== null,
                  getBgColor: () => rows[row] ?? 0,
                }),
              },
      },
    },
  } as unknown as CardTerminal;
}

describe('cardRuns', () => {
  const fill = colorNumber('#181d25');
  const wash = colorNumber('#2a2314');

  it('reads a true color as the number xterm keeps', () => {
    expect(fill).toBe(0x181d25);
  });

  it('gathers the rows that start on the card fill into runs', () => {
    const rows = [null, fill, fill, fill, null, wash, fill, null];
    expect(cardRuns(term(rows), 0, 7, fill)).toEqual([
      { top: 1, bottom: 3 },
      { top: 6, bottom: 6 },
    ]);
  });

  it('keeps to the rows asked for, from the first row of the buffer', () => {
    const rows = [fill, fill, fill, fill];
    expect(cardRuns(term(rows), -1, 2, fill)).toEqual([{ top: 0, bottom: 2 }]);
    expect(cardRuns(term(rows), 2, 9, fill)).toEqual([{ top: 2, bottom: 3 }]);
  });

  it('finds no card where no row starts on the fill', () => {
    expect(cardRuns(term([null, wash]), 0, 1, fill)).toEqual([]);
  });
});
