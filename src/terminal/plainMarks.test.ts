import { describe, expect, it } from 'vitest';
import { plainMarks } from './plainMarks';

// A tick cell is the left tick's state times 15 plus the right's, and a
// state is its height times 5 plus its level, 0 for unlit
// (crates/prompt/src/marks.rs). The dashes follow the 225 tick cells.
const cell = (left: number, right: number) => String.fromCodePoint(0x100000 + left * 15 + right);
const dash = (q: number) => String.fromCodePoint(0x100000 + 225 + q);

describe('plainMarks', () => {
  it('copies tick and dash cells as plain lines and leaves the rest', () => {
    // Two lit cells, the second with an unlit tick beside the tallest,
    // then an unlit cell.
    expect(plainMarks(`hp ${cell(2, 4)}${cell(14, 0)}${cell(5, 0)} ok`)).toBe('hp ││╷ ok');
    expect(plainMarks([0, 1, 2, 3, 4].map(dash).join(''))).toBe('─╸╸╸━');
    expect(plainMarks('plain ⠿ text')).toBe('plain ⠿ text');
  });
});
