// The scrollback split on xterm. A wheel up over the terminal, Page Up,
// Mod+\ or a find match up in scrollback opens a history pane over the
// live one, so you read back while the live pane keeps its tail. The
// native grid splits its own display, so on the native surface each path
// hands off to it or leaves the split closed.
//
// Each session keeps its split open or closed, and a find match that
// waits for its history pane, while another session shows. The split
// shows the selected session's, and its history pane mounts afresh for
// each selection, since the host keys it by session.

import { useCallback, useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { nativeSurfaceScroll } from '../ipc/nativeSurface';
import { LiveBar, listenLiveBar } from '../terminal/liveBar';
import { noteReader } from '../terminal/readerBusy';
import { SmoothScroll } from '../terminal/smoothScroll';
import {
  lineShift,
  listenSplitDrag,
  matchRow,
  SplitDrag,
  type LineMark,
} from '../terminal/splitDrag';
import type { FindOptions, TerminalHandle } from '../terminal/terminalHandle';
import { nativeSurfaceEnabled } from '../terminal/terminalRenderer';

interface SplitPanes {
  /** The selected session, whose split shows. */
  session: number;
  /** The live pane. */
  termRef: RefObject<TerminalHandle>;
  /** The history pane, while the split shows. */
  historyTermRef: RefObject<TerminalHandle>;
  /** The terminal area, which takes the wheel. */
  terminalAreaRef: RefObject<HTMLDivElement>;
  /** Puts the caret on the command line. */
  focusInput: () => void;
  /** Wheel speed, the lines one notch of a mouse wheel scrolls. */
  wheelLinesRef: RefObject<number>;
}

export interface ScrollbackSplit {
  splitOpen: boolean;
  /** The history pane is mounted: the split shows, or the pane waits
   *  hidden for the next open, loaded ahead or kept from the last. */
  historyMounted: boolean;
  /** The history pane has its scrollback and shows. */
  historyReady: boolean;
  /** How far back the history pane shows, for the depth chip. */
  historyScrollPos: { back: number; max: number } | null;
  toggleSplit: () => void;
  /** A middle click over the terminal. */
  middleClick: (event: MouseEvent) => void;
  /** Page Up and Page Down from the command line, as signed pages. */
  pageSplit: (pages: number) => void;
  /** Esc from the command line. */
  exitSplit: () => void;
  /** The history pane's onScrollbackLoaded. */
  onHistoryLoaded: () => void;
  /** The history pane's onScrollPosition. */
  onHistoryScroll: (back: number, max: number) => void;
  /** Show a find match that sits up in scrollback in the history pane,
   *  opening the split for it. */
  showHistoryMatch: (query: string, opts: FindOptions, direction: 'next' | 'previous') => void;
  /** Clear the history pane's match and close the split. */
  hideHistoryMatch: () => void;
  /** Drop a match still waiting for the history pane. */
  clearQueuedSearch: () => void;
}

// The history pane scrolls one line for each 12 px of wheel travel.
const PX_PER_LINE = 12;

// Your system asks for less motion, so the history steps by lines.
function lessMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The parts of a wheel event the split reads. */
export interface WheelStep {
  deltaY: number;
  deltaMode?: number;
  /** The old wheel delta, 120 to a notch of a mouse wheel. */
  wheelDeltaY?: number;
}

/** How far a wheel event scrolls the history, in px of travel. A mouse
 *  wheel turns in notches, and each scrolls `perNotch` lines whatever
 *  travel the system gives a notch, which on Windows is 100 px, eight
 *  lines. A trackpad sends the travel of your fingers, which stays as it
 *  is. A notch is a whole number of 120s in the old wheel delta, or a
 *  delta the engine counts in lines, three to a notch. */
export function wheelTravel(e: WheelStep, perNotch: number): number {
  if (e.deltaMode === 1) return (e.deltaY / 3) * perNotch * PX_PER_LINE;
  const old = e.wheelDeltaY;
  if (e.deltaMode !== 2 && old !== undefined && old !== 0 && old % 120 === 0) {
    return (-old / 120) * perNotch * PX_PER_LINE;
  }
  return e.deltaY;
}

/** The live rows that still show under the history pane: those whose top
 *  sits at or below `edge`, the bottom of the history pane's last row.
 *  A row the pane covers in part counts as covered, so the history shows
 *  it whole. */
export function rowsUnderSplit(liveTop: number, liveRows: number, cellH: number, edge: number) {
  if (cellH <= 0) return 0;
  const covered = Math.ceil((edge - liveTop) / cellH - 0.01);
  return Math.max(0, Math.min(liveRows, liveRows - covered));
}

// Put the history pane where the text reads straight across the divider.
// Its last row shows the line just above the first live row still in
// view, so opening the split moves nothing on screen. It starts from the
// bottom each time, so the load callback and the frame poll can both
// call it and the pane lands in one place.
function placeAtDivider(history: TerminalHandle, live: TerminalHandle | null) {
  history.scrollToBottom();
  if (!live) return;
  const liveRows = live.getSize().rows;
  const rows = history.contentSize().rows;
  const from = live.grid();
  const to = history.grid();
  const back =
    from && to
      ? rowsUnderSplit(from.top, liveRows, from.cellH, to.top + rows * to.cellH)
      : Math.max(0, liveRows - rows);
  if (back > 0) history.scrollLines(-back);
}

// Put the history pane so the line on the live pane's row `row` is its
// first. The panes need not hold the same rows, so it finds the line by its
// text, near where the row should be.
function placeAtLine(history: TerminalHandle, live: TerminalHandle, row: number) {
  const at = matchRow(
    (r) => live.lineText(r),
    (r) => history.lineText(r),
    row,
    Math.max(0, row - lineShift(history.bufferView(), live.bufferView())),
  );
  history.scrollLines(at - history.bufferView().viewportY);
}

// The history pane mounts hidden this long after a session shows, at the
// next idle moment, and stays while the session shows. Loading it takes the
// whole scrollback: about 0.7 s for 100,000 lines on a fast Mac and longer on
// a Windows PC. It loads in slices then, out of sight, so every open of the
// split, the first too, only places and shows it. A pane that stays takes
// the output as it comes. It holds a second copy of the scrollback in
// memory while it stays.
export const PREWARM_MS = 3000;

// Runs `task` when the page is idle, or within 2 s. A web view with no
// idle callback runs it in the next task.
function whenIdle(task: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(task, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  }
  const timer = setTimeout(task, 0);
  return () => clearTimeout(timer);
}

// The frame poll waits this many frames, about 10 s, for a pane that still
// loads its scrollback in slices before it shows the pane anyway.
const LOADING_FRAMES = 600;

/** Where the split opens other than at the divider: a page further back,
 *  for a PageUp that opened it, or with a line of the live pane at its top,
 *  for a drag of the live pane's scrollbar. */
type OpenAt = 'page' | LineMark;

// Move on to where the split opens, after the history pane sits at the
// divider. The load callback and the frame poll both position the pane, and
// the poll comes last and positions it from its bottom, so only the poll
// takes the place for good.
function moveOnOpen(
  pending: { current: OpenAt | null },
  history: TerminalHandle,
  live: TerminalHandle | null,
  take: boolean,
) {
  const at = pending.current;
  if (at === null) return;
  if (at === 'page') history.scrollPages(-1);
  else if (live) placeAtLine(history, live, at.isDisposed ? 0 : at.line);
  if (take) dropOpenAt(pending);
}

function dropOpenAt(pending: { current: OpenAt | null }) {
  if (pending.current !== 'page') pending.current?.dispose();
  pending.current = null;
}

export function useScrollbackSplit({
  session,
  termRef,
  historyTermRef,
  terminalAreaRef,
  focusInput,
  wheelLinesRef,
}: SplitPanes): ScrollbackSplit {
  // splitOpen state needs to be read inside the wheel handler. The
  // handler is registered once and runs many times, so we mirror the
  // state into a ref to avoid stale closures. So is the session.
  const splitOpenRef = useRef(false);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  // Split-scrollback state, the sessions whose split is open. When the
  // selected session's is, a second xterm appears above the live one
  // and shows the same buffer scrolled back so you can read earlier
  // output while live combat keeps streaming below.
  const [openSplits, setOpenSplits] = useState<ReadonlySet<number>>(() => new Set());
  const splitOpen = openSplits.has(session);
  // Open or close the split of the session that shows now.
  const setSplitOpen = useCallback((open: boolean) => {
    const id = sessionRef.current;
    setOpenSplits((now) => {
      if (now.has(id) === open) return now;
      const next = new Set(now);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  // The session whose history pane is mounted while its split is closed
  // (PREWARM_MS above). It mounts a while after the session shows, and an
  // open split mounts it at once. Another session showing lets it go,
  // since the host keys the pane by session and loads it anew. The native
  // grid splits its own display and needs none.
  const [keptFor, setKeptFor] = useState<number | null>(null);
  useEffect(() => {
    if (splitOpen) {
      setKeptFor(session);
      return;
    }
    if (keptFor === session) return;
    let cancelIdle = () => {};
    const timer = setTimeout(() => {
      if (nativeSurfaceEnabled()) return;
      cancelIdle = whenIdle(() => setKeptFor(session));
    }, PREWARM_MS);
    return () => {
      clearTimeout(timer);
      cancelIdle();
    };
  }, [splitOpen, session, keptFor]);
  const historyMounted = splitOpen || keptFor === session;
  // History pane readiness: flips true once the history Terminal has
  // finished loading scrollback after its mount. We queue any pending
  // mirror search through pendingFindRef until the history is ready,
  // since findNext on an empty buffer would silently return no match.
  const [historyReady, setHistoryReady] = useState(false);
  // A PageUp that opened the split also pages, once the history pane
  // sits at the live pane's top, and a drag of the live pane's scrollbar
  // opens it where you let go. The wheel, Mod+\ and find open it with no
  // motion and leave this null.
  const openAtRef = useRef<OpenAt | null>(null);
  // A find match waiting for the history pane, by session.
  const pendingFindRef = useRef(
    new Map<number, { query: string; opts: FindOptions; direction: 'next' | 'previous' }>(),
  );
  // History pane scroll depth, driven by the Terminal's onScrollPosition
  // callback. Drives the depth chip at the terminal's top right.
  const [historyScrollPos, setHistoryScrollPos] = useState<{
    back: number;
    max: number;
  } | null>(null);

  // Reset the history pane's scroll depth whenever the split
  // closes or another session's shows. The history Terminal unmounts and
  // the next mount will fire its own onScrollPosition; keeping the prior
  // value here would flash stale numbers for one paint before being
  // overwritten.
  useEffect(() => {
    setHistoryScrollPos(null);
    splitOpenRef.current = splitOpen;
    // Reading back in the split leaves your prompt's clock as it is. A
    // session's split opens and closes only while it shows, so the
    // session that shows is the one to tell.
    noteReader('split', splitOpen, session);
  }, [splitOpen, session]);

  // Reset history readiness whenever the split closes or another
  // session's shows. The next time a split shows, the history Terminal
  // mounts again and the onScrollbackLoaded callback will set this back
  // to true.
  useEffect(() => {
    setHistoryReady(false);
  }, [splitOpen, session]);

  // Reveal the split as soon as its scrollback lands, not on a fixed
  // timer. The history pane's xterm is held at `visibility: hidden` (the
  // priming class) until `historyReady` flips true, which normally
  // happens in onScrollbackLoaded — but that runs off an xterm
  // write-drain callback that intermittently never fires, stranding the
  // pane hidden and blank. So poll each frame: the moment the buffer
  // holds real content, position it, reveal it, and repaint a few frames
  // (the DOM renderer otherwise leaves the freshly shown rows blank).
  // A ~1.5s ceiling reveals it anyway so an empty or never-arriving
  // buffer can't strand it hidden. Idempotent with the onScrollbackLoaded
  // path, which still runs when it does fire.
  useEffect(() => {
    if (!splitOpen) return;
    let raf = 0;
    // The repaint frames, which stop with the poll. A wheel can close the
    // split inside them, and the pane they would repaint is gone then.
    let repaintRaf = 0;
    let done = false;
    let tries = 0;
    const repaintBurst = () => {
      let frames = 0;
      const repaint = () => {
        historyTermRef.current?.refresh();
        if (++frames < 6) repaintRaf = requestAnimationFrame(repaint);
      };
      repaintRaf = requestAnimationFrame(repaint);
    };
    const tick = () => {
      const h = historyTermRef.current;
      const size = h?.contentSize();
      if (h && size && !done) {
        // A pane that still writes its scrollback in slices shows once it
        // holds all of it, so the first rows you see are the newest.
        if (!size.loading && size.bufferLength > size.rows + 1) {
          done = true;
          placeAtDivider(h, termRef.current);
          // This positions the pane from its bottom, after any load
          // callback, so it takes the page for good.
          moveOnOpen(openAtRef, h, termRef.current, true);
          // xterm draws the rows it scrolled to on the next frame, so the
          // pane shows then. This frame it would show the rows it held.
          raf = requestAnimationFrame(() => {
            setHistoryReady(true);
            repaintBurst();
          });
          return;
        }
      }
      if (++tries < (size?.loading ? LOADING_FRAMES : 90)) {
        raf = requestAnimationFrame(tick);
      } else {
        setHistoryReady(true);
        repaintBurst();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(repaintRaf);
      // The split closed or another session shows, so a place still
      // waiting has nothing to land in.
      dropOpenAt(openAtRef);
    };
  }, [splitOpen, session, historyTermRef, termRef]);

  // Drain a queued search once the split has opened and the history
  // pane finishes loading scrollback. showHistoryMatch enqueues here
  // when a live-pane search would have scrolled the live pane off its
  // tail — we hand the search off to the history pane and run it as
  // soon as history is ready to receive it. This runs before the
  // selection sync below subscribes, so the match it selects in history
  // does not clear the live selection that find iterates from.
  useEffect(() => {
    if (!splitOpen || !historyReady) return;
    const pending = pendingFindRef.current.get(session);
    if (!pending) return;
    pendingFindRef.current.delete(session);
    const handle = historyTermRef.current;
    if (!handle) return;
    if (pending.direction === 'next') handle.findNext(pending.query, pending.opts);
    else handle.findPrevious(pending.query, pending.opts);
  }, [splitOpen, historyReady, session, historyTermRef]);

  const splitDragRef = useRef<SplitDrag | null>(null);
  // Sync selections between the live and history panes so only one
  // can be active at a time. Without this, dragging a selection in
  // the history pane while a stale live-pane selection lingers
  // produces two simultaneous selections that compete for the copy
  // shortcut (the live pane's wins) — confusing the user who only
  // sees the history-pane highlight. Reactive cross-clear means
  // the most recent gesture is always the one that "owns" the
  // selection. A drag up from the live pane into the history selects the
  // same lines in both, so neither clears the other while it does.
  useEffect(() => {
    if (!historyReady) return;
    const live = termRef.current;
    const hist = historyTermRef.current;
    if (!live || !hist) return;
    const unsubLive = live.onSelectionChange(() => {
      if (live.hasSelection() && !splitDragRef.current?.pairing) hist.clearSelection();
    });
    const unsubHist = hist.onSelectionChange(() => {
      if (hist.hasSelection() && !splitDragRef.current?.pairing) live.clearSelection();
    });
    return () => {
      unsubLive();
      unsubHist();
    };
  }, [historyReady, termRef, historyTermRef]);

  // A drag that starts on the history pane's text and goes below it
  // scrolls the history down and hands its selection to the live pane
  // when the split closes at the bottom, and one that goes up off the
  // live pane opens the split (src/terminal/splitDrag.ts). One
  // controller for the window's life, since the drag outlives the split.
  // The wheel and Page Down tell it when they take the history to its
  // bottom, so a drag carries on through that close too.
  const historyReadyRef = useRef(false);
  useEffect(() => {
    historyReadyRef.current = historyReady;
  }, [historyReady]);
  const smoothRef = useRef<SmoothScroll | null>(null);
  useEffect(() => {
    const drag = new SplitDrag({
      history: () =>
        splitOpenRef.current && historyReadyRef.current ? historyTermRef.current : null,
      live: () => termRef.current,
      closeSplit: () => setSplitOpen(false),
      openSplit: () => setSplitOpen(true),
    });
    splitDragRef.current = drag;
    const stop = listenSplitDrag(window, drag, nativeSurfaceEnabled);
    return () => {
      stop();
      splitDragRef.current = null;
    };
  }, [termRef, historyTermRef, setSplitOpen]);

  // A drag of the live pane's scrollbar (src/terminal/liveBar.ts). The live
  // pane stays where the drag left it until the history shows over it, so
  // the text at the top never leaves the screen.
  const liveBarRef = useRef<LiveBar | null>(null);
  useEffect(() => {
    const bar = new LiveBar(
      () => termRef.current,
      (row) => {
        openAtRef.current = termRef.current?.markLine(row) ?? null;
        setSplitOpen(true);
      },
    );
    liveBarRef.current = bar;
    const stop = listenLiveBar(window, bar, nativeSurfaceEnabled);
    return () => {
      stop();
      liveBarRef.current = null;
    };
  }, [termRef, setSplitOpen]);
  useEffect(() => {
    if (historyReady || !splitOpen) liveBarRef.current?.settle();
  }, [historyReady, splitOpen, session]);

  // Wheel listener attached in capture phase with passive:false so we
  // fire BEFORE the xterm canvas inside terminal-area sees the event.
  // Without capture phase, xterm's own bubble-phase handler scrolls
  // the live pane first and preventDefault is too late; the live pane
  // would scroll along with the history pane any time the cursor hovered
  // over it during a wheel gesture. stopPropagation guarantees the
  // event never reaches xterm at all when we handle it ourselves.
  useEffect(() => {
    const el = terminalAreaRef.current;
    if (!el) return;
    // Each PX_PER_LINE pixels of wheel travel move the history pane a
    // row. A notch of a mouse wheel counts as the travel of your Wheel
    // speed in lines (wheelTravel above). We preventDefault on every
    // event we handle, even one that moves the history less than a row,
    // since small touchpad deltas would otherwise leak through to xterm
    // and scroll the live pane while you scroll the history. Stepping by
    // lines, the travel adds up here until it makes a whole line.
    let wheelAccum = 0;
    // The history slides by the pixel (src/terminal/smoothScroll.ts),
    // and comes to rest closing the split at its bottom.
    const smooth = new SmoothScroll(
      () => {
        const h = historyTermRef.current;
        if (!h) return null;
        return {
          viewportY: () => h.bufferView().viewportY,
          baseY: () => h.bufferView().baseY,
          cellH: () => h.grid()?.cellH ?? 0,
          scrollLines: (n) => h.scrollLines(n),
          slide: (at) => h.slideScreen(at),
          mark: (row) => h.markLine(row),
        };
      },
      (atBottom) => {
        if (!atBottom) return;
        splitDragRef.current?.historyBottomed();
        setSplitOpen(false);
      },
    );
    smoothRef.current = smooth;
    const onWheel = (e: globalThis.WheelEvent) => {
      // Native surface: the sizer forwards the wheel to the native
      // grid, which scrolls and splits its own display. Opening the
      // DOM split here would lay xterm's history pane over the grid.
      if (nativeSurfaceEnabled()) return;
      if (e.deltaY === 0) return;
      const scrollingUp = e.deltaY < 0;
      const splitOpen = splitOpenRef.current;
      // Decide whether this event belongs to us or to xterm's live
      // pane handler: up-scroll always belongs to us (it opens the
      // split or scrolls history); down-scroll belongs to us only
      // when the split is already open. Anything else falls
      // through to xterm.
      const ours = scrollingUp || splitOpen;
      if (!ours) return;
      e.preventDefault();
      e.stopPropagation();
      // Direction change resets the accumulator so a fresh swipe
      // doesn't inherit leftover delta from the previous direction.
      if (wheelAccum !== 0 && Math.sign(e.deltaY) !== Math.sign(wheelAccum)) {
        wheelAccum = 0;
      }
      // First up-scroll opens the split without consuming the
      // accumulator — gives the user a single "intent" gesture
      // before history starts moving.
      if (scrollingUp && !splitOpen) {
        setSplitOpen(true);
        wheelAccum = 0;
        return;
      }
      const travel = wheelTravel(e as WheelStep, wheelLinesRef.current ?? 3);
      // Each PX_PER_LINE of travel moves the history a row, by the pixel
      // unless your system asks for less motion. Then it steps by lines.
      const cellH = historyTermRef.current?.grid()?.cellH ?? 0;
      if (cellH > 0 && !lessMotion()) {
        smooth.by((travel / PX_PER_LINE) * cellH);
        return;
      }
      wheelAccum += travel;
      const lines = Math.trunc(wheelAccum / PX_PER_LINE);
      if (lines === 0) return;
      wheelAccum -= lines * PX_PER_LINE;
      historyTermRef.current?.scrollLines(lines);
      if (lines > 0) {
        queueMicrotask(() => {
          if (!historyTermRef.current?.isAtBottom()) return;
          splitDragRef.current?.historyBottomed();
          setSplitOpen(false);
        });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => {
      el.removeEventListener('wheel', onWheel, { capture: true });
      smooth.stop();
      smoothRef.current = null;
    };
  }, [terminalAreaRef, termRef, historyTermRef, setSplitOpen, wheelLinesRef]);

  // A split that closes or another session's showing ends the slide on a
  // whole row, so a kept pane waits unshifted. A selection in the history
  // goes with the split, since the pane stays mounted out of sight, and a
  // selection there would still copy and hold your prompt's clock. A drag
  // carried into the live pane selected there before the split closed.
  useEffect(() => {
    if (splitOpen) return;
    smoothRef.current?.stop();
    historyTermRef.current?.clearSelection();
  }, [splitOpen, session, historyTermRef]);

  // Open or close the scrollback split, the keyboard twin of a middle
  // click. The native grid splits itself when it scrolls back, so it
  // pages up into history or snaps back to the tail. xterm mounts the
  // history pane above the live one.
  const toggleSplit = () => {
    if (nativeSurfaceEnabled()) {
      void nativeSurfaceScroll('toggle', session).catch(() => {});
      return;
    }
    if (splitOpenRef.current) {
      setSplitOpen(false);
      termRef.current?.scrollToBottom();
      return;
    }
    setSplitOpen(true);
  };

  // Middle-click (scroll-wheel click) closes the split-scrollback
  // view and snaps the live pane to the bottom. Standard "remove
  // scrollback break" gesture for users coming from other clients.
  const middleClick = (event: MouseEvent) => {
    event.preventDefault();
    if (splitOpen) setSplitOpen(false);
    termRef.current?.scrollToBottom();
    // Snapping the scrollback back to the bottom is a "get me back to
    // typing" gesture, so return the caret to the command line rather
    // than leaving focus on the terminal surface.
    focusInput();
  };

  const pageSplit = (pages: number) => {
    // Native surface: the grid pages its own display in place
    // (Input invokes native_surface_scroll alongside this), so
    // the DOM split stays closed. Opening it would lay xterm's
    // history pane over the grid.
    if (nativeSurfaceEnabled()) return;
    // Split-scrollback gesture. The live pane (termRef) stays
    // anchored to the tail. PageUp opens the split if closed and
    // pages too, so one press lands a page back. The history
    // Terminal mounts on that state change and is null until then,
    // so the page waits for its scrollback to land.
    if (pages < 0) {
      if (!splitOpen) {
        openAtRef.current = 'page';
        setSplitOpen(true);
        return;
      }
      historyTermRef.current?.scrollPages(pages);
      return;
    }
    if (!splitOpen) return;
    historyTermRef.current?.scrollPages(pages);
    // After the page-down lands, close the split if we paged
    // all the way back to the live tail.
    queueMicrotask(() => {
      if (!historyTermRef.current?.isAtBottom()) return;
      splitDragRef.current?.historyBottomed();
      setSplitOpen(false);
    });
  };

  const exitSplit = () => {
    // Esc always snaps the live pane back to the bottom AND
    // closes the split if it is open. So a user who scrolled
    // up via mouse wheel or PageUp gets jumped back to the
    // live tail with one keystroke whether the split is
    // showing or not.
    if (splitOpen) setSplitOpen(false);
    termRef.current?.scrollToBottom();
  };

  const onHistoryLoaded = () => {
    // A pane that loaded ahead of the split waits for it. The frame poll
    // places and shows it as the split opens.
    if (!splitOpenRef.current) return;
    // Fast path: when the load callback fires, position and reveal at
    // once. The frame poll above does the same, and each starts from
    // the bottom, so whichever runs last leaves the pane in one place.
    const h = historyTermRef.current;
    if (h) {
      placeAtDivider(h, termRef.current);
      moveOnOpen(openAtRef, h, termRef.current, false);
    }
    setHistoryReady(true);
  };

  const onHistoryScroll = (back: number, max: number) => setHistoryScrollPos({ back, max });

  // Find found its match up in scrollback, so the history pane shows it
  // while the live pane keeps its tail. A split that is still loading
  // runs the search once its history is ready.
  const showHistoryMatch = (query: string, opts: FindOptions, direction: 'next' | 'previous') => {
    if (!splitOpen) {
      pendingFindRef.current.set(session, { query, opts, direction });
      setSplitOpen(true);
    } else if (historyTermRef.current && historyReady) {
      if (direction === 'next') historyTermRef.current.findNext(query, opts);
      else historyTermRef.current.findPrevious(query, opts);
    } else {
      pendingFindRef.current.set(session, { query, opts, direction });
    }
  };

  const hideHistoryMatch = () => {
    if (splitOpen) {
      historyTermRef.current?.clearSearch();
      setSplitOpen(false);
    }
  };

  const clearQueuedSearch = () => {
    pendingFindRef.current.delete(session);
  };

  return {
    splitOpen,
    historyMounted,
    historyReady,
    historyScrollPos,
    toggleSplit,
    middleClick,
    pageSplit,
    exitSplit,
    onHistoryLoaded,
    onHistoryScroll,
    showHistoryMatch,
    hideHistoryMatch,
    clearQueuedSearch,
  };
}
