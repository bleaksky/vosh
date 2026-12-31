import { describe, expect, it } from 'vitest';
import { placement, ScreenSlide, screenShift, SmoothScroll, type SmoothView } from './smoothScroll';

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

describe('screenShift', () => {
  it('shifts the rows drawn to where the history is', () => {
    expect(screenShift(21, { pos: 405, cellH: 20, down: true })).toBe(15);
    expect(screenShift(20, { pos: 405, cellH: 20, down: false })).toBe(-5);
  });

  it('holds the rows drawn last in place while xterm has yet to draw a scroll', () => {
    // The scroller asked for row 21, and xterm still shows row 20.
    expect(screenShift(20, { pos: 405, cellH: 20, down: true })).toBe(-5);
  });

  it('shifts no more than a row', () => {
    expect(screenShift(20, { pos: 470, cellH: 20, down: true })).toBe(-20);
    expect(screenShift(30, { pos: 470, cellH: 20, down: false })).toBe(20);
  });
});

// A pane of 1,000 rows of history, 20 px a row, and frames the test runs.
// As in xterm, a scroll shows on the next frame, when the pane draws it,
// and the pane shifts its screen from the rows it drew.
function pane(top = 500) {
  const state = {
    top,
    drawn: top,
    base: 1000,
    cellH: 20,
    shift: 0,
    shifts: [] as number[],
    scrolls: 0,
    // Where the history showed, in px from its top, at each frame.
    painted: [] as number[],
  };
  let toDraw = false;
  const draw = () => {
    if (!toDraw) return;
    toDraw = false;
    state.drawn = state.top;
    screen.drew();
  };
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
      toDraw = true;
    },
    slide: (next) => screen.show(next),
  };
  const screen = new ScreenSlide({
    viewportY: view.viewportY,
    mark: view.mark,
    shift: (px) => {
      state.shift = px;
      if (px !== 0) state.shifts.push(px);
      return px;
    },
  });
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
  // Each frame the pane draws the scroll of the frame before, then the
  // scroller steps, then the frame paints. The pane draws the last scroll
  // on the frame after the scroller stops.
  const run = (most = 200) => {
    for (let i = 0; i < most && queue.length > 0; i++) {
      time += 16;
      draw();
      queue.shift()!(time);
      state.painted.push(state.drawn * state.cellH - state.shift);
    }
    draw();
  };
  // A full buffer drops its oldest `n` lines, and xterm moves the pane up
  // as many rows so its text holds still.
  const trim = (n: number) => {
    state.top = Math.max(0, state.top - n);
    state.drawn = Math.max(0, state.drawn - n);
    for (const m of marks) m.line -= n;
  };
  // Something else scrolls the pane, as a page key or the scrollbar does.
  const jump = (n: number) => {
    view.scrollLines(n);
    draw();
  };
  return { state, scroll, run, rests, queue, trim, jump };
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
    expect(state.shifts.every((s) => s > -20 && s < 20)).toBe(true);
  });

  it('never moves the text back while xterm draws a frame late', () => {
    const { state, scroll, run } = pane();
    scroll.by(200);
    run();
    const down = state.painted;
    expect(down.at(-1)).toBe(510 * 20);
    expect(down.every((p, i) => i === 0 || p >= down[i - 1])).toBe(true);
    state.painted = [];
    scroll.by(-200);
    run();
    const up = state.painted;
    expect(up.at(-1)).toBe(500 * 20);
    expect(up.every((p, i) => i === 0 || p <= up[i - 1])).toBe(true);
  });

  it('shows the history where it is at every frame of a slow slide', () => {
    // A slow trackpad, a few px a frame, crosses rows now and then.
    const { state, scroll, run } = pane();
    const wanted: number[] = [];
    for (let i = 0; i < 40; i++) {
      scroll.by(3);
      run(1);
      wanted.push(state.painted.at(-1)!);
    }
    expect(wanted.every((p, i) => i === 0 || p >= wanted[i - 1])).toBe(true);
    // No frame jumps more than the travel of a few frames.
    expect(Math.max(...wanted.slice(1).map((p, i) => p - wanted[i]))).toBeLessThan(10);
  });

  it('shifts up on the way back, so the rows above slide in', () => {
    const { state, scroll, run } = pane();
    scroll.by(-60);
    run();
    expect(state.top).toBe(497);
    expect(state.shifts.every((s) => s > -20 && s < 20)).toBe(true);
    expect(state.shifts.some((s) => s < 0)).toBe(true);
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

describe('ScreenSlide', () => {
  it('lets the slide go at rest, so a page key lands on whole rows', () => {
    const { state, scroll, run, jump } = pane();
    scroll.by(-60);
    run();
    expect(state.top).toBe(497);
    jump(-10);
    expect(state.shift).toBe(0);
    jump(3);
    expect(state.shift).toBe(0);
  });

  it('goes on evenly while a full buffer drops lines xterm draws nothing for', () => {
    const { state, scroll, run, trim } = pane();
    scroll.by(-60);
    run();
    // Four lines came while the history rested, then one in each frame.
    // Where the text sits, counted from a line that stays, only goes up,
    // and by less than a row a frame.
    trim(4);
    state.painted.length = 0;
    const at: number[] = [497 * 20];
    scroll.by(-60);
    for (let gone = 4; gone < 10; gone++) {
      run(1);
      at.push(state.painted.at(-1)! + gone * 20);
      trim(1);
    }
    run();
    const moves = at.slice(1).map((y, i) => y - at[i]);
    expect(moves.every((m) => m <= 0 && m > -21)).toBe(true);
    expect(state.top).toBe(497 - 4 - 6 - 3);
    expect(state.shift).toBe(0);
  });

  it('keeps no mark in a pane that never slides', () => {
    let marks = 0;
    const slide = new ScreenSlide({
      viewportY: () => 5,
      mark: () => {
        marks += 1;
        return null;
      },
      shift: (px) => px,
    });
    slide.drew();
    slide.drew();
    expect(marks).toBe(0);
  });
});
