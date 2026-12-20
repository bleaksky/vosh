import { describe, expect, it } from 'vitest';
import { plainMarks } from './plainMarks';

describe('plainMarks', () => {
  it('copies tick and dash cells as plain lines and leaves the rest', () => {
    const tick = (n: number) => String.fromCodePoint(0x100000 + n);
    expect(plainMarks(`hp ${tick(21)}${tick(23)}${tick(5)} ok`)).toBe('hp ││╷ ok');
    expect(plainMarks([32, 33, 34, 35, 36].map(tick).join(''))).toBe('─╸╸╸━');
    expect(plainMarks('plain ⠿ text')).toBe('plain ⠿ text');
  });
});
