import { describe, expect, it } from 'vitest';
import { LiveBar } from './liveBar';

// The live pane's scrollbar: held, the pane stays where you drag it. Let
// go up in the scrollback, the split opens there.
function bar(baseY = 500) {
  const view = { cols: 80, rows: 24, viewportY: baseY, baseY, cursorY: 23 };
  const away: boolean[] = [];
  const opened: number[] = [];
  const live = new LiveBar(
    () => ({ bufferView: () => view, leaveTail: (next: boolean) => away.push(next) }),
    (row) => opened.push(row),
  );
  return { live, view, away, opened };
}

describe('LiveBar', () => {
  it('lets the pane leave its newest rows while the bar is held', () => {
    const { live, away, opened } = bar();
    live.press();
    expect(away).toEqual([true]);
    // Nothing brings it back before you let go.
    live.settle();
    expect(away).toEqual([true]);
    expect(opened).toEqual([]);
  });

  it('opens the split at the row on top, and then lets the pane follow again', () => {
    const { live, view, away, opened } = bar();
    live.press();
    view.viewportY = 120;
    live.release();
    expect(opened).toEqual([120]);
    // The pane holds still until the split shows over it.
    expect(away).toEqual([true]);
    live.settle();
    expect(away).toEqual([true, false]);
  });

  it('opens nothing for a press that leaves the pane at its newest rows', () => {
    const { live, away, opened } = bar();
    live.press();
    live.release();
    expect(opened).toEqual([]);
    expect(away).toEqual([true, false]);
  });

  it('ignores a release it heard no press for', () => {
    const { live, view, away, opened } = bar();
    view.viewportY = 10;
    live.release();
    live.settle();
    expect(opened).toEqual([]);
    expect(away).toEqual([]);
  });
});
