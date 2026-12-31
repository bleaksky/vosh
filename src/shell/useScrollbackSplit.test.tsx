import { act, createElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TerminalHandle } from '../terminal/terminalHandle';
import { FakeDocument, FakeElement, FakeNode } from '../test/fakeDom';
import {
  PREWARM_MS,
  rowsUnderSplit,
  wheelTravel,
  type ScrollbackSplit,
} from './useScrollbackSplit';

// The scrollback split on xterm opening from the closed state. One
// PageUp opens the split and pages once the history pane has its
// scrollback, so a single press lands a page back. The wheel opens it
// with no motion.

vi.mock('../ipc/nativeSurface', () => ({ nativeSurfaceScroll: () => Promise.resolve() }));
vi.mock('../terminal/terminalRenderer', () => ({ nativeSurfaceEnabled: () => false }));
vi.mock('../terminal/readerBusy', () => ({ noteReader: () => {} }));
vi.mock('../terminal/splitDrag', async (original) => ({
  ...(await original<typeof import('../terminal/splitDrag')>()),
  SplitDrag: class {
    historyBottomed() {}
  },
  listenSplitDrag: () => () => {},
}));

// The live pane's scrollbar opens the split at a row of the live pane.
const bar = vi.hoisted(() => ({ openAt: (_row: number): void => {}, settled: 0 }));
vi.mock('../terminal/liveBar', () => ({
  LiveBar: class {
    constructor(_live: unknown, openAt: (row: number) => void) {
      bar.openAt = openAt;
    }
    settle() {
      bar.settled += 1;
    }
  },
  listenLiveBar: () => () => {},
}));

const LIVE_ROWS = 24;
// The history pane covers 10 of them, so 14 still show under it.
const HISTORY_ROWS = 10;
const PLACED = ['scrollToBottom', `scrollLines(-${LIVE_ROWS - HISTORY_ROWS})`];
const grid = () => ({ left: 0, top: 0, cellW: 10, cellH: 20 });
const doc = new FakeDocument();
let createRoot: typeof import('react-dom/client').createRoot;
let unmount: (() => Promise<void>) | null = null;
let split: ScrollbackSplit;
let calls: string[];
let frames: Map<number, FrameRequestCallback>;
let frameIds = 0;
let historyAtBottom: boolean;
// The host keeps the history pane's handle after the split closes, as
// MainWindow's ref did before the pane let it go.
let keepHistory: boolean;
let wheel: ((e: unknown) => void) | null;
let historyContent: { rows: number; bufferLength: number; loading?: boolean };

// The selection sync both panes take once the history is ready.
const selection = {
  onSelectionChange: () => () => {},
  hasSelection: () => false,
  clearSelection: () => {},
};

function history(): TerminalHandle {
  return {
    ...selection,
    scrollToBottom: () => calls.push('scrollToBottom'),
    scrollLines: (n: number) => calls.push(`scrollLines(${n})`),
    // The history slides by shifting its screen, and an end to the slide
    // at rest is no call worth noting.
    slideScreen: (slide: { pos: number } | null) => {
      if (slide) calls.push(`slideScreen(${slide.pos})`);
    },
    bufferView: () => ({ viewportY: historyAtBottom ? 200 : 100, baseY: 200, cursorY: 9 }),
    lineText: (row: number) => `line ${row}`,
    markLine: () => null,
    scrollPages: (n: number) => calls.push(`scrollPages(${n})`),
    contentSize: () => historyContent,
    isAtBottom: () => historyAtBottom,
    refresh: () => calls.push('refresh'),
    grid,
  } as unknown as TerminalHandle;
}

const live = {
  ...selection,
  getSize: () => ({ cols: 80, rows: LIVE_ROWS }),
  // The live pane holds five rows more than the history, as a banner makes.
  bufferView: () => ({ viewportY: 45, baseY: 191, cursorY: 23 }),
  lineText: (row: number) => `line ${row - 5}`,
  markLine: (row: number) => ({ line: row, isDisposed: false, dispose: () => {} }),
  scrollToBottom: () => {},
  grid,
} as unknown as TerminalHandle;
const area = {
  addEventListener: (_: string, cb: (e: unknown) => void) => {
    wheel = cb;
  },
  removeEventListener: () => {},
};

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    document: doc,
    location: { protocol: 'about:' },
    HTMLIFrameElement: class {},
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal('navigator', { userAgent: 'node', platform: '' });
  vi.stubGlobal('Node', FakeNode);
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++frameIds, cb);
    return frameIds;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  ({ createRoot } = await import('react-dom/client'));
});

beforeEach(async () => {
  calls = [];
  frames = new Map();
  wheel = null;
  historyAtBottom = false;
  keepHistory = false;
  historyContent = { rows: HISTORY_ROWS, bufferLength: 0 };
  await mount();
});

// Render the hook in a probe, as MainWindow does.
async function mount(): Promise<void> {
  const { useScrollbackSplit } = await import('./useScrollbackSplit');
  const historyTermRef = { current: null as TerminalHandle | null };
  const termRef = { current: live };
  function Probe() {
    split = useScrollbackSplit({
      session: 1,
      termRef,
      historyTermRef,
      terminalAreaRef: { current: area as unknown as HTMLDivElement },
      focusInput: () => {},
      wheelLinesRef: { current: 3 },
    });
    // The history pane mounts with the split, as MainWindow's does.
    if (split.splitOpen) historyTermRef.current = history();
    else if (!keepHistory) historyTermRef.current = null;
    return null;
  }
  const root = createRoot(doc.createElement('div') as unknown as HTMLElement);
  await act(async () => root.render(createElement(Probe)));
  unmount = () => act(async () => root.unmount());
}

afterEach(async () => {
  await unmount?.();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Run the oldest frame still asked for. */
function nextFrame(): void {
  const first = frames.entries().next();
  if (first.done) return;
  const [id, cb] = first.value;
  frames.delete(id);
  cb(0);
}

const wheelBy = (deltaY: number) =>
  act(async () => wheel?.({ deltaY, preventDefault: () => {}, stopPropagation: () => {} }));
const wheelUp = () => wheelBy(-40);

describe('rowsUnderSplit', () => {
  it('counts the live rows the history pane leaves in view', () => {
    expect(rowsUnderSplit(0, 55, 20, 360)).toBe(37);
    // A row the pane covers in part counts as covered.
    expect(rowsUnderSplit(0, 55, 20, 365)).toBe(36);
    // The live grid can sit a few pixels down its pane.
    expect(rowsUnderSplit(6, 55, 20, 366)).toBe(37);
    expect(rowsUnderSplit(0, 10, 20, 900)).toBe(0);
    expect(rowsUnderSplit(0, 10, 0, 100)).toBe(0);
  });
});

describe('wheelTravel', () => {
  it('scrolls your Wheel speed for each notch of a mouse wheel', () => {
    // Windows sends 100 px for a notch, which was eight lines.
    expect(wheelTravel({ deltaY: -100, deltaMode: 0, wheelDeltaY: 120 }, 3)).toBe(-36);
    expect(wheelTravel({ deltaY: 200, deltaMode: 0, wheelDeltaY: -240 }, 3)).toBe(72);
    expect(wheelTravel({ deltaY: 100, deltaMode: 0, wheelDeltaY: -120 }, 1)).toBe(12);
    // An engine that counts in lines sends three for a notch.
    expect(wheelTravel({ deltaY: -3, deltaMode: 1 }, 5)).toBe(-60);
  });

  it('leaves the travel of a trackpad as it is', () => {
    expect(wheelTravel({ deltaY: -7, deltaMode: 0, wheelDeltaY: 21 }, 3)).toBe(-7);
    expect(wheelTravel({ deltaY: -40 }, 3)).toBe(-40);
  });
});

describe('useScrollbackSplit', () => {
  it('opens the split on one PageUp and pages once its history loads', async () => {
    await act(async () => split.pageSplit(-1));
    expect(split.splitOpen).toBe(true);
    expect(calls).toEqual([]);
    await act(async () => split.onHistoryLoaded());
    expect(calls).toEqual([...PLACED, 'scrollPages(-1)']);
    // The frame poll then positions the pane from its bottom and takes
    // the page for good, so a later load pages no further and lands the
    // pane where the poll left it.
    calls = [];
    historyContent = { rows: HISTORY_ROWS, bufferLength: 200 };
    await act(async () => nextFrame());
    expect(calls).toEqual([...PLACED, 'scrollPages(-1)']);
    calls = [];
    await act(async () => split.onHistoryLoaded());
    expect(calls).toEqual(PLACED);
  });

  it('pages from the frame polled reveal when the load callback never fires', async () => {
    await act(async () => split.pageSplit(-1));
    historyContent = { rows: HISTORY_ROWS, bufferLength: 200 };
    await act(async () => nextFrame());
    expect(calls).toEqual([...PLACED, 'scrollPages(-1)']);
  });

  it('opens the split on the wheel without paging', async () => {
    await wheelUp();
    expect(split.splitOpen).toBe(true);
    await act(async () => split.onHistoryLoaded());
    expect(calls).toEqual(PLACED);
  });

  it('opens the split on Mod+\\ without paging', async () => {
    await act(async () => split.toggleSplit());
    await act(async () => split.onHistoryLoaded());
    expect(calls).toEqual(PLACED);
  });

  it('stops repainting the history pane once a wheel closes the split', async () => {
    keepHistory = true;
    await wheelUp();
    historyContent = { rows: HISTORY_ROWS, bufferLength: 200 };
    // The frame poll places the pane, reveals it a frame later and repaints
    // it for a few frames.
    await act(async () => nextFrame());
    await act(async () => nextFrame());
    await act(async () => nextFrame());
    expect(calls.filter((c) => c === 'refresh')).toHaveLength(1);
    // A wheel down reaches the bottom inside those frames and closes the
    // split. The pane unmounts, and xterm has no renderer for it then.
    historyAtBottom = true;
    await wheelBy(120);
    expect(split.splitOpen).toBe(false);
    calls = [];
    for (let i = 0; i < 10; i++) await act(async () => nextFrame());
    expect(calls).toEqual([]);
  });
});

describe('the history pane while the split is closed', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('mounts hidden a while after the session shows', async () => {
    // Mount again, so the hook's timer is one the test moves.
    await unmount?.();
    await mount();
    expect(split.historyMounted).toBe(false);
    await act(async () => vi.advanceTimersByTime(PREWARM_MS - 1));
    expect(split.historyMounted).toBe(false);
    // The pane mounts at the next idle moment, within 2 s.
    await act(async () => vi.advanceTimersByTime(1));
    await act(async () => vi.advanceTimersByTime(2000));
    expect(split.historyMounted).toBe(true);
    expect(split.splitOpen).toBe(false);
  });

  it('stays mounted after the split closes', async () => {
    await act(async () => split.toggleSplit());
    expect(split.historyMounted).toBe(true);
    await act(async () => split.exitSplit());
    expect(split.splitOpen).toBe(false);
    await act(async () => vi.advanceTimersByTime(60 * 60 * 1000));
    expect(split.historyMounted).toBe(true);
  });

  it('leaves a pane that loaded ahead where it is until the split opens', async () => {
    keepHistory = true;
    await act(async () => split.onHistoryLoaded());
    expect(calls).toEqual([]);
    expect(split.historyReady).toBe(false);
  });
});

describe('a history pane that loads in slices', () => {
  it('shows only once it holds all of its scrollback', async () => {
    await act(async () => split.toggleSplit());
    historyContent = { rows: HISTORY_ROWS, bufferLength: 200, loading: true };
    for (let i = 0; i < 120; i++) await act(async () => nextFrame());
    expect(calls).toEqual([]);
    expect(split.historyReady).toBe(false);
    historyContent = { rows: HISTORY_ROWS, bufferLength: 900, loading: false };
    await act(async () => nextFrame());
    expect(calls.slice(0, 2)).toEqual(PLACED);
    // xterm draws the rows it was placed at on the next frame, and the
    // pane shows with them.
    expect(split.historyReady).toBe(false);
    await act(async () => nextFrame());
    expect(split.historyReady).toBe(true);
  });
});

describe('a kept history pane', () => {
  it('places the kept pane on the first frame of the next open', async () => {
    keepHistory = true;
    await act(async () => split.toggleSplit());
    await act(async () => split.exitSplit());
    historyContent = { rows: HISTORY_ROWS, bufferLength: 200 };
    calls = [];
    await act(async () => split.toggleSplit());
    await act(async () => nextFrame());
    expect(calls.slice(0, 2)).toEqual(PLACED);
    // xterm draws the rows it was placed at on the next frame, and the
    // pane shows with them.
    expect(split.historyReady).toBe(false);
    await act(async () => nextFrame());
    expect(split.historyReady).toBe(true);
  });
});

describe('a drag of the live scrollbar', () => {
  it('opens the split with the same line on top, then lets the live pane go', async () => {
    keepHistory = true;
    await act(async () => bar.openAt(45));
    expect(split.splitOpen).toBe(true);
    historyContent = { rows: HISTORY_ROWS, bufferLength: 200 };
    bar.settled = 0;
    await act(async () => nextFrame());
    // Row 45 of the live pane is row 40 of the history, 60 up from where
    // this history stands.
    expect(calls).toEqual([...PLACED, 'scrollLines(-60)']);
    expect(bar.settled).toBe(0);
    await act(async () => nextFrame());
    expect(split.historyReady).toBe(true);
    expect(bar.settled).toBe(1);
  });
});
