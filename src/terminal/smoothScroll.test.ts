import { describe, expect, it } from 'vitest';
import { placement, SmoothScroll, type SmoothView } from './smoothScroll';

describe('placement', () => {
  it('shows the row a whole position falls on, unshifted', () => {
    expect(placement(400, 20, true)).toEqual({ row: 20, shift: 0 });
    expect(placement(400, 20, false)).toEqual({ row: 20, shift: 0 });
  });

  it('moving down, shows the next row shifted down so the rows below slide in', () => {
    expect(placement(405, 20, true)).toEqual({ row: 21, shift: 15 });
  });

  it('moving up, shows the row the position falls in shifted up', () => {
    expect(placement(405, 20, false)).toEqual({ row: 20, shift: -5 });
  });

  it('counts a position a hair off a whole row as on it', () => {
    expect(placement(19 * (1 / 3) * 3, 19 / 3, true)).toEqual({ row: 3, shift: 0 });
  });
});

// A pane of 1,000 rows of history, 20 px a row, and frames the test runs.
function pane(top = 500) {
  const state = { top, base: 1000, cellH: 20, shift: 0, shifts: [] as number[], scrolls: 0 };
  // Lines the pane keeps track of, which a trim moves up.
  const marks: { line: number; isDisposed: boolean; dispose: () => void }[] = [];
  const view: SmoothView = {
    viewportY: () => state.top,
    baseY: () => state.base,
    cellH: () => state.cellH,
    mark: (row) => {
      const m = {
        line: row,
        isDisposed: false,
        dispose: () => {
          m.isDisposed = true;
        },
      };
      marks.push(m);
      return m;
    },
    scrollLines: (n) => {
      state.top = Math.min(state.base, Math.max(0, state.top + n));
      state.scrolls += 1;
    },
    shift: (px) => {
      state.shift = px;
      if (px !== 0) state.shifts.push(px);
    },
  };
  const queue: FrameRequestCallback[] = [];
  let time = 0;
  const frames = {
    request: (cb: FrameRequestCallback) => queue.push(cb),
    cancel: () => {
      queue.length = 0;
    },
  };
  const rests: boolean[] = [];
  const scroll = new SmoothScroll(
    () => view,
    (atBottom) => rests.push(atBottom),
    frames,
  );
  const run = (most = 200) => {
    for (let i = 0; i < most && queue.length > 0; i++) {
      time += 16;
      queue.shift()!(time);
    }
  };
  // A full buffer drops its oldest `n` lines, and xterm moves the pane up
  // as many rows so its text holds still.
  const trim = (n: number) => {
    state.top = Math.max(0, state.top - n);
    for (const m of marks) m.line -= n;
  };
  return { state, scroll, run, rests, queue, trim };
}

describe('SmoothScroll', () => {
  it('eases a notch down over frames and rests on a whole row', () => {
    const { state, scroll, run, rests } = pane();
    // Three rows, as one notch at the usual Wheel speed.
    scroll.by(60);
    run(1);
    expect(state.shift).toBeGreaterThan(0);
    expect(state.shift).toBeLessThan(20);
    run();
    expect(state.top).toBe(503);
    expect(state.shift).toBe(0);
    expect(rests).toEqual([false]);
    // Several frames on the way, each shifted by less than a row.
    expect(state.shifts.length).toBeGreaterThan(3);
    expect(state.shifts.every((s) => s > 0 && s < 20)).toBe(true);
  });

  it('shifts up on the way back, so the rows above slide in', () => {
    const { state, scroll, run } = pane();
    scroll.by(-60);
    run();
    expect(state.top).toBe(497);
    expect(state.shifts.every((s) => s < 0 && s > -20)).toBe(true);
  });

  it('takes a second notch from where the first is going', () => {
    const { state, scroll, run } = pane();
    scroll.by(60);
    run(2);
    scroll.by(60);
    run();
    expect(state.top).toBe(506);
  });

  it('rests at the bottom and says so', () => {
    const { state, scroll, run, rests } = pane(998);
    scroll.by(200);
    run();
    expect(state.top).toBe(1000);
    expect(rests).toEqual([true]);
  });

  it('says so at once when the history already sits at the bottom', () => {
    const { scroll, rests, queue } = pane(1000);
    scroll.by(60);
    expect(rests).toEqual([true]);
    expect(queue).toHaveLength(0);
  });

  it('goes no higher than the first row', () => {
    const { state, scroll, run } = pane(1);
    scroll.by(-200);
    run();
    expect(state.top).toBe(0);
    expect(state.shift).toBe(0);
  });

  it('lets go when something else scrolls the pane meanwhile', () => {
    const { state, scroll, run, rests } = pane();
    scroll.by(200);
    run(2);
    // A page key moves the pane.
    state.top = 300;
    run();
    expect(state.top).toBe(300);
    expect(state.shift).toBe(0);
    expect(rests).toEqual([]);
    // The next notch starts from there.
    scroll.by(20);
    run();
    expect(state.top).toBe(301);
  });

  it('settles on the next row the way it went, unshifted', () => {
    // A trackpad sends travel that is no whole number of rows.
    const { state, scroll, run, rests } = pane();
    scroll.by(7);
    run();
    expect(state.top).toBe(501);
    expect(state.shift).toBe(0);
    expect(rests).toEqual([false]);
    scroll.by(-7);
    run();
    expect(state.top).toBe(500);
    expect(state.shift).toBe(0);
  });

  it('reaches the bottom from a few pixels short of it and says so', () => {
    const { state, scroll, run, rests } = pane(999);
    scroll.by(13);
    run();
    expect(state.top).toBe(1000);
    expect(rests).toEqual([true]);
  });

  it('slides on while a full buffer drops its oldest lines', () => {
    const { state, scroll, run, rests, trim } = pane();
    scroll.by(100);
    run(2);
    // Two lines of new output push two old ones out.
    trim(2);
    run();
    // Five rows down from where the text was, now two rows higher.
    expect(state.top).toBe(503);
    expect(state.shift).toBe(0);
    expect(rests).toEqual([false]);
  });

  it('counts afresh in the new row height', () => {
    const { state, scroll, run } = pane();
    scroll.by(20);
    run();
    expect(state.top).toBe(501);
    // A new line height in Settings keeps the top row.
    state.cellH = 24;
    scroll.by(24);
    run();
    expect(state.top).toBe(502);
  });

  it('stops unshifted on a whole row', () => {
    const { state, scroll, run } = pane();
    scroll.by(60);
    run(2);
    scroll.stop();
    expect(state.shift).toBe(0);
    expect(Number.isInteger(state.top)).toBe(true);
  });
});
