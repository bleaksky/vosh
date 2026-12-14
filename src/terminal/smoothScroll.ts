// Smooth scrolling for the history pane of the split on xterm. xterm draws
// whole rows only, so the wheel moved the history a line at a time. Here
// the history keeps a position in pixels and eases toward where the wheel
// sends it. xterm shows the row that position falls in, and the pane's
// screen shifts by the pixels left over, so the text slides.
//
// xterm draws no row past its last, so a shifted screen leaves a strip of
// the ground at one edge, up to a row high. The scroller puts the strip at
// the edge the lines leave from, so the lines that come in slide in. At
// rest the screen sits on whole rows and shifts nothing.

/** A line xterm keeps track of through trimmed history. */
export interface SmoothMark {
  readonly line: number;
  readonly isDisposed: boolean;
  dispose(): void;
}

/** What the scroller reads and moves. */
export interface SmoothView {
  /** The buffer row at the top of the pane. */
  viewportY(): number;
  /** The top row of the last page, as far down as the pane goes. */
  baseY(): number;
  /** The height of a row in CSS px. */
  cellH(): number;
  scrollLines(lines: number): void;
  /** Shift the pane's screen down by `px`, up when negative. */
  shift(px: number): void;
  /** Keep track of buffer row `row`, or null when the pane cannot. */
  mark(row: number): SmoothMark | null;
}

/** How quickly the history eases toward its target, the time it takes to
 *  close about two thirds of the way. */
export const EASE_MS = 45;

/** The row xterm shows and the shift of its screen for the history at
 *  `pos` px from the top of the buffer. Moving down, the row after the
 *  position shows, shifted down, so the rows below slide in and the strip
 *  is at the top. Moving up, the row the position falls in shows, shifted
 *  up, and the strip is at the bottom. */
export function placement(
  pos: number,
  cellH: number,
  down: boolean,
): { row: number; shift: number } {
  const exact = pos / cellH;
  // A position a hair off a whole row counts as on it.
  const near = Math.round(exact);
  const row = Math.abs(exact - near) < 1e-6 ? near : down ? Math.ceil(exact) : Math.floor(exact);
  return { row, shift: row * cellH - pos };
}

interface Frames {
  request: (cb: FrameRequestCallback) => number;
  cancel: (id: number) => void;
}

const browserFrames: Frames = {
  request: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id),
};

export class SmoothScroll {
  // The position shown and the one the history eases toward, in px from
  // the top of the buffer.
  private pos = 0;
  private target = 0;
  private down = false;
  // The row this scroller left xterm on. Another row means something else
  // scrolled the pane meanwhile.
  private row: number | null = null;
  // The row height the positions count in.
  private cellH = 0;
  // A line of the history and the row it was on. A full buffer drops its
  // oldest lines as new output comes, and xterm moves the pane up a row
  // for each so the text holds still. The line moves up with it, so the
  // scroller moves its positions as far, and the slide goes on.
  private anchor: SmoothMark | null = null;
  private anchorAt = 0;
  private raf = 0;
  private last = 0;

  /** `view` gives the pane, null while there is none. `rest` hears where
   *  the history came to rest, and whether that is the bottom. */
  constructor(
    private readonly view: () => SmoothView | null,
    private readonly rest: (atBottom: boolean) => void,
    private readonly frames: Frames = browserFrames,
  ) {}

  /** Move the history `px` down, up when negative. */
  by(px: number): void {
    const v = this.view();
    const cellH = v?.cellH() ?? 0;
    if (!v || cellH <= 0 || px === 0) return;
    this.trimmed(cellH);
    this.follow(v, cellH);
    const max = v.baseY() * cellH;
    this.target = Math.min(max, Math.max(0, this.target + px));
    this.down = px > 0;
    if (this.target === this.pos) {
      if (this.down && this.pos >= max) this.rest(true);
      return;
    }
    if (this.raf === 0) {
      this.last = 0;
      this.raf = this.frames.request(this.step);
    }
  }

  /** Stop where the history is, on a whole row. */
  stop(): void {
    if (this.raf !== 0) this.frames.cancel(this.raf);
    this.raf = 0;
    const v = this.view();
    if (v) v.shift(0);
    this.row = null;
    this.anchor?.dispose();
    this.anchor = null;
  }

  // Move the positions with the rows a full buffer dropped, or take up the
  // pane afresh when the line itself went.
  private trimmed(cellH: number): void {
    const anchor = this.anchor;
    if (!anchor || this.row === null || cellH !== this.cellH) return;
    if (anchor.isDisposed || anchor.line < 0) {
      this.row = null;
      return;
    }
    const moved = anchor.line - this.anchorAt;
    if (moved === 0) return;
    this.anchorAt = anchor.line;
    this.row += moved;
    this.pos = Math.max(0, this.pos + moved * cellH);
    this.target = Math.max(0, this.target + moved * cellH);
  }

  // Take up the pane where something else left it, unshifted, and at the
  // row height it has now.
  private follow(v: SmoothView, cellH: number): void {
    const top = v.viewportY();
    if (this.row === top && this.cellH === cellH) return;
    this.pos = this.target = top * cellH;
    this.row = top;
    this.cellH = cellH;
    this.anchor?.dispose();
    this.anchor = v.mark(top);
    this.anchorAt = this.anchor?.line ?? 0;
    v.shift(0);
  }

  private readonly step = (time: number): void => {
    this.raf = 0;
    const v = this.view();
    const cellH = v?.cellH() ?? 0;
    if (!v || cellH <= 0) return;
    this.trimmed(cellH);
    // A page key, the scrollbar or find moved the pane meanwhile, or the
    // rows changed height.
    if (this.row !== v.viewportY() || this.cellH !== cellH) {
      this.follow(v, cellH);
      return;
    }
    const dt = this.last === 0 ? 16 : Math.min(64, time - this.last);
    this.last = time;
    this.pos += (this.target - this.pos) * (1 - Math.exp(-dt / EASE_MS));
    if (Math.abs(this.target - this.pos) < 0.5) this.pos = this.target;
    const { row, shift } = placement(this.pos, cellH, this.down);
    const top = v.viewportY();
    if (row !== top) v.scrollLines(row - top);
    this.row = v.viewportY();
    v.shift(this.row === row ? shift : 0);
    if (this.pos !== this.target) {
      this.raf = this.frames.request(this.step);
      return;
    }
    // A trackpad or a fine wheel can leave the history between two rows.
    // It settles on the next row the way it went, so the screen rests
    // unshifted, and a slide down to the last row reaches the bottom.
    const rows = this.pos / cellH;
    if (Math.abs(rows - Math.round(rows)) > 1e-6) {
      const max = v.baseY() * cellH;
      const settle = (this.down ? Math.ceil(rows) : Math.floor(rows)) * cellH;
      this.target = Math.min(max, Math.max(0, settle));
      this.raf = this.frames.request(this.step);
      return;
    }
    this.rest(this.pos >= v.baseY() * cellH);
  };
}
