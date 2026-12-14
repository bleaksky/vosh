import { describe, expect, it } from 'vitest';
import washFixture from '../../fixtures/wash/fields.json';
import { inSlices, partEnd } from './inSlices';
import { OutputShaper } from './outputShaper';
import { WashPainter, washFields } from './xterm/xtermWash';

// A scrollback of washed and plain lines, one longer than a narrow pane,
// and a character outside the basic plane, whose two halves no part may
// split.
const wash = (s: string) => `\x1b[33;48;2;51;51;0m${s}\x1b[0m`;
const LINES = [
  wash('Maren waves at you from across the crowded square.'),
  'Orla nods.',
  `${wash('Tolliver')} says, 'The ferry leaves at the next bell, so hurry along now.'`,
  'A sign reads \u{1d11e} above the door.',
  '',
  wash('Your sanctuary flickers and fades.'),
];
const SCROLLBACK = Array.from({ length: 40 }, (_, i) => LINES[i % LINES.length]).join('\r\n');

// Runs every slice at once, counting them, with a clock that moves 1 ms
// for each part a slice takes.
function runAll(text: string, part: number, budgetMs: number) {
  const parts: string[] = [];
  let slices = 1;
  let clock = 0;
  let finished = false;
  const queue: (() => void)[] = [];
  inSlices(
    text,
    (p) => {
      parts.push(p);
      clock += 1;
    },
    () => {
      finished = true;
    },
    {
      part,
      budgetMs,
      now: () => clock,
      later: (task) => {
        queue.push(task);
        return () => {};
      },
    },
  );
  while (queue.length > 0) {
    slices += 1;
    queue.shift()!();
  }
  return { parts, slices, finished };
}

describe('partEnd', () => {
  it('ends a part after the last line end inside it', () => {
    expect(partEnd('ab\ncd\nef', 0, 7)).toBe(6);
    expect(partEnd('ab\ncd\nef', 6, 7)).toBe(8);
  });

  it('takes the rest when it fits in one part', () => {
    expect(partEnd('abc', 1, 10)).toBe(3);
  });

  it('splits a line longer than a part, never inside a character', () => {
    expect(partEnd('abcdefgh', 0, 4)).toBe(4);
    const text = 'abc\u{1d11e}xyz';
    // The fourth and fifth units are the two halves of one character.
    expect(partEnd(text, 0, 4)).toBe(3);
    expect(partEnd(text, 3, 4)).toBe(7);
  });
});

describe('inSlices', () => {
  it('hands over the whole text in order, then says it is done', () => {
    const { parts, finished } = runAll(SCROLLBACK, 64, 1000);
    expect(parts.join('')).toBe(SCROLLBACK);
    expect(finished).toBe(true);
  });

  it('hands the page back once a slice has run its budget', () => {
    const { parts, slices } = runAll(SCROLLBACK, 64, 3);
    expect(parts.length).toBeGreaterThan(9);
    expect(slices).toBe(Math.ceil(parts.length / 3));
  });

  it('is done at once with nothing to hand over', () => {
    expect(runAll('', 64, 3)).toEqual({ parts: [], slices: 1, finished: true });
  });

  it('stops when asked, and is never done then', () => {
    const taken: string[] = [];
    let finished = false;
    let next: (() => void) | null = null;
    let clock = 0;
    const stop = inSlices(
      SCROLLBACK,
      (p) => {
        taken.push(p);
        clock += 1;
      },
      () => {
        finished = true;
      },
      {
        part: 64,
        budgetMs: 1,
        now: () => clock,
        later: (task) => {
          next = task;
          return () => {
            next = null;
          };
        },
      },
    );
    expect(taken).toHaveLength(1);
    stop();
    expect(next).toBeNull();
    expect(finished).toBe(false);
  });
});

describe('painting in parts', () => {
  const ember = washFixture.cases[0];
  const fields = washFields(ember.palette, ember.ground);

  it('paints the washes as one whole stream does, whatever the parts', () => {
    const whole = WashPainter.whole(SCROLLBACK, fields);
    // Parts of 5 units split escapes and the rows a wash holds back.
    for (const part of [5, 17, 64, 4096]) {
      const painter = new WashPainter(() => fields);
      const { parts } = runAll(SCROLLBACK, part, 1000);
      const painted = parts.map((p) => painter.paint(p)).join('') + painter.finish();
      expect(painted).toBe(whole);
    }
  });

  it('wraps and paints as the shaper does the whole text', () => {
    const whole = new OutputShaper(24, () => fields).whole(SCROLLBACK);
    for (const part of [5, 17, 64, 4096]) {
      const steps = new OutputShaper(24, () => fields).wholeInParts();
      const { parts } = runAll(SCROLLBACK, part, 1000);
      expect(parts.map(steps.paint).join('') + steps.finish()).toBe(whole);
    }
  });
});
