// Line marks in xterm (src/terminal/lineMarks.ts says what they are).
//
// A MarkTracker reads the two marks as xterm parses them. For each marked
// line it keeps a marker on the first row of the logical line it starts
// in, where it starts within it, and how many logical lines later and
// how far in it ends, as LiftTracker keeps a lift (liftBands.ts). The
// session's word wrap breaks a long line with hard line ends, so a marked
// line can span logical lines. A marker on a logical line's first row
// survives a reflow, and walking the wrapped rows again from it finds the
// line at any width.
//
// A MarkLayer draws the bars in a strip of the terminal's left padding,
// repositioned in xterm's own render frame so bar and text land in the
// same composite. The live pane's strip stops at the divider while the
// scrollback split is open, and the history pane's stops above it.

import type { IDisposable, IMarker, Terminal } from '@xterm/xterm';
import { REGION_OSC } from '../terminalRegion';
import {
  MARK_GUTTER,
  MARK_INSET,
  MARK_W,
  MARK_W_HOVER,
  MARK_X,
  MarkTip,
  markColor,
  parseLineMark,
  type LineMarkInfo,
} from '../lineMarks';
import { OPEN_HISTORY, dividerCut } from './liftBands';

/** The most marked lines one terminal keeps, for the reason LIFT_CAP
 *  gives: each marker costs a call on every line the scrollback trims. */
export const MARK_CAP = 1000;

/** The most rows one marked line can cover, however narrow the terminal. */
const MAX_MARK_ROWS = 64;

interface MarkRecord {
  id: number;
  info: LineMarkInfo;
  start: IMarker;
  startOffset: number;
  end: { lines: number; offset: number } | null;
}

/** Where a marked line sits in the buffer now: its first and last row,
 *  and the column after its last glyph on the last. */
export interface MarkExtent {
  id: number;
  info: LineMarkInfo;
  top: number;
  bottom: number;
  endCol: number;
}

export type MarkTerminal = Pick<Terminal, 'cols' | 'buffer' | 'parser' | 'registerMarker'>;

export class MarkTracker implements IDisposable {
  private readonly term: MarkTerminal;
  private readonly cap: number;
  private readonly marks = new Map<number, MarkRecord>();
  /** Marks whose end has yet to come, newest last. */
  private readonly open: MarkRecord[] = [];
  private readonly osc: IDisposable;
  private next = 0;

  constructor(term: MarkTerminal, cap = MARK_CAP) {
    this.term = term;
    this.cap = cap;
    this.osc = term.parser.registerOscHandler(REGION_OSC, (data) => this.onMark(data));
  }

  get size(): number {
    return this.marks.size;
  }

  dispose(): void {
    this.osc.dispose();
    for (const mark of this.marks.values()) mark.start.dispose();
    this.marks.clear();
    this.open.length = 0;
  }

  private onMark(data: string): boolean {
    if (data === 'n') {
      this.finish();
      return true;
    }
    if (!data.startsWith('m;')) return false;
    const info = parseLineMark(data.slice(2));
    if (info) this.begin(info);
    return true;
  }

  private cursorLogical(): { row: number; offset: number } {
    const buffer = this.term.buffer.active;
    const cursorRow = buffer.baseY + buffer.cursorY;
    let row = cursorRow;
    while (row > 0 && buffer.getLine(row)?.isWrapped) row--;
    return { row, offset: (cursorRow - row) * this.term.cols + buffer.cursorX };
  }

  private begin(info: LineMarkInfo): void {
    const buffer = this.term.buffer.active;
    const { row, offset } = this.cursorLogical();
    const marker = this.term.registerMarker(row - (buffer.baseY + buffer.cursorY));
    if (!marker) return;
    const id = ++this.next;
    const record: MarkRecord = { id, info, start: marker, startOffset: offset, end: null };
    this.marks.set(id, record);
    this.open.push(record);
    marker.onDispose(() => {
      if (this.marks.get(id) === record) this.marks.delete(id);
    });
    while (this.marks.size > this.cap) {
      const oldest = this.marks.values().next().value;
      if (!oldest) break;
      this.marks.delete(oldest.id);
      oldest.start.dispose();
    }
  }

  private finish(): void {
    const mark = this.open.pop();
    if (!mark || mark.start.isDisposed || mark.start.line < 0) return;
    const buffer = this.term.buffer.active;
    const { row, offset } = this.cursorLogical();
    let lines = 0;
    for (let r = mark.start.line + 1; r <= row; r++) {
      if (!buffer.getLine(r)?.isWrapped) lines++;
    }
    mark.end = { lines, offset };
  }

  /** The marked lines that meet buffer rows `from` to `to`. */
  extents(from: number, to: number): MarkExtent[] {
    const buffer = this.term.buffer.active;
    const cols = this.term.cols;
    const out: MarkExtent[] = [];
    for (const mark of this.marks.values()) {
      if (!mark.end || mark.start.isDisposed || mark.start.line < 0) continue;
      if (mark.start.line + MAX_MARK_ROWS < from) continue;
      const top = mark.start.line + Math.floor(mark.startOffset / cols);
      if (top > to) continue;
      let logical = mark.start.line;
      for (let n = 0; n < mark.end.lines; n++) {
        logical++;
        while (buffer.getLine(logical)?.isWrapped) logical++;
      }
      const offset = mark.end.offset;
      // An end at a row's last cell belongs to that row, not the next.
      const bottom = logical + Math.max(0, Math.floor((offset - 1) / cols));
      if (bottom < from || bottom < top) continue;
      const endCol = offset - (bottom - logical) * cols;
      out.push({ id: mark.id, info: mark.info, top, bottom, endCol: Math.min(endCol, cols) });
    }
    return out;
  }
}

/** A bar in CSS px, from the top of the viewport's first row. */
export interface MarkBar {
  id: number;
  top: number;
  height: number;
}

/** The bars for `extents` in a viewport whose first row is `viewportY`. */
export function layoutMarkBars(
  extents: MarkExtent[],
  viewportY: number,
  cellHeight: number,
): MarkBar[] {
  return extents.map((e) => ({
    id: e.id,
    top: (e.top - viewportY) * cellHeight + MARK_INSET,
    height: (e.bottom - e.top + 1) * cellHeight - 2 * MARK_INSET,
  }));
}

/** Draws the bars of a MarkTracker in the terminal's left padding, and
 *  the label of the one you point at. */
export class MarkLayer implements IDisposable {
  private readonly term: Terminal;
  private readonly tracker: MarkTracker;
  private readonly container: HTMLElement;
  /** True for the history pane of the scrollback split. */
  private readonly history: boolean;
  private readonly tip: MarkTip;
  private layer: HTMLDivElement | null = null;
  private readonly subs: IDisposable[] = [];
  private readonly observer: ResizeObserver | null;
  private readonly wellObserver: MutationObserver | null;
  private historyPane: Element | null = null;
  private frame: { x: number; y: number; width: number; height: number } | null = null;
  private historyBottom: number | null | undefined = undefined;
  private extents = new Map<number, MarkExtent>();
  private hovered: number | null = null;

  constructor(term: Terminal, tracker: MarkTracker, container: HTMLElement, history: boolean) {
    this.term = term;
    this.tracker = tracker;
    this.container = container;
    this.history = history;
    this.tip = new MarkTip(container);
    this.subs.push(term.onRender(() => this.place()));
    this.subs.push(term.onResize(() => (this.frame = null)));
    this.observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            this.frame = null;
            this.historyBottom = undefined;
            this.place();
          });
    this.observer?.observe(container);
    const well = container.querySelector('.terminal-well');
    this.wellObserver =
      well && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => this.watchHistory())
        : null;
    if (well) this.wellObserver?.observe(well, { childList: true });
    this.wellObserver?.observe(container, { attributes: true, attributeFilter: ['class'] });
    this.watchHistory();
  }

  dispose(): void {
    for (const sub of this.subs) sub.dispose();
    this.observer?.disconnect();
    this.wellObserver?.disconnect();
    this.layer?.remove();
    this.layer = null;
    this.tip.dispose();
  }

  /** Draw again, as after a theme change. */
  refresh(): void {
    this.place();
  }

  private watchHistory(): void {
    const pane = this.container.querySelector(OPEN_HISTORY);
    if (pane !== this.historyPane) {
      if (this.historyPane) this.observer?.unobserve(this.historyPane);
      this.historyPane = pane;
      if (pane) this.observer?.observe(pane);
    }
    this.historyBottom = undefined;
    this.frame = null;
    this.place();
  }

  private ensureLayer(): HTMLDivElement {
    if (this.layer?.isConnected) return this.layer;
    const layer = document.createElement('div');
    layer.className = 'line-mark-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.width = `${MARK_GUTTER}px`;
    layer.addEventListener('pointerover', (e) => this.point(e.target));
    layer.addEventListener('pointerleave', () => this.point(null));
    this.container.insertBefore(layer, this.container.firstChild);
    this.layer = layer;
    return layer;
  }

  private measure(): { x: number; y: number; width: number; height: number } | null {
    const screen = this.term.element?.querySelector('.xterm-screen');
    if (!screen) return null;
    const s = screen.getBoundingClientRect();
    const c = this.container.getBoundingClientRect();
    return { x: s.left - c.left, y: s.top - c.top, width: s.width, height: s.height };
  }

  private measureHistory(): number | null {
    const pane = this.historyPane;
    if (!pane?.isConnected) return null;
    return pane.getBoundingClientRect().bottom - this.container.getBoundingClientRect().top;
  }

  private cell(): { width: number; height: number } | null {
    const cell = (
      this.term as unknown as {
        dimensions?: { css?: { cell?: { width: number; height: number } } };
      }
    ).dimensions?.css?.cell;
    return cell?.width && cell.height ? cell : null;
  }

  /** The history pane shows only while the split is open. */
  private hidden(): boolean {
    if (!this.history) return false;
    const pane = this.historyPane;
    return !pane || !this.term.element || !pane.contains(this.term.element);
  }

  private place(): void {
    const cell = this.cell();
    if (!cell) return;
    if (this.hidden()) {
      this.layer?.remove();
      this.layer = null;
      this.point(null);
      return;
    }
    const viewportY = this.term.buffer.active.viewportY;
    const extents = this.tracker.extents(viewportY - 1, viewportY + this.term.rows);
    if (extents.length === 0 && !this.layer) return;
    this.frame ??= this.measure();
    const frame = this.frame;
    if (!frame) return;
    const layer = this.ensureLayer();
    layer.style.left = `${frame.x - MARK_GUTTER}px`;
    layer.style.top = `${frame.y}px`;
    layer.style.height = `${frame.height}px`;
    if (this.historyBottom === undefined) this.historyBottom = this.measureHistory();
    if (this.history) {
      const below = this.historyBottom === null ? 0 : frame.y + frame.height - this.historyBottom;
      layer.style.clipPath = below > 0 ? `inset(0 0 ${below}px 0)` : '';
    } else {
      const cut = dividerCut(frame.y, this.historyBottom);
      layer.style.clipPath = cut > 0 ? `inset(${cut}px 0 0 0)` : '';
    }
    this.extents = new Map(extents.map((e) => [e.id, e]));
    const bars = layoutMarkBars(extents, viewportY, cell.height);
    while (layer.children.length > bars.length) layer.lastElementChild?.remove();
    while (layer.children.length < bars.length) {
      const bar = document.createElement('div');
      bar.className = 'line-mark-bar';
      layer.appendChild(bar);
    }
    const theme = this.term.options.theme;
    bars.forEach((box, i) => {
      const bar = layer.children[i] as HTMLDivElement;
      const extent = this.extents.get(box.id);
      const on = this.hovered === box.id;
      const width = on ? MARK_W_HOVER : MARK_W;
      const left = MARK_GUTTER - MARK_X - (on ? 1 : 0);
      bar.dataset.mark = String(box.id);
      bar.style.transform = `translate(${left}px, ${box.top}px)`;
      bar.style.width = `${width}px`;
      bar.style.height = `${Math.max(1, box.height)}px`;
      bar.style.borderRadius = `${width / 2}px`;
      bar.style.background = extent ? markColor(extent.info.color, theme) : '';
    });
    if (this.hovered !== null) this.showTip(this.hovered, frame, cell, viewportY);
  }

  private point(target: EventTarget | null): void {
    const id =
      target instanceof HTMLElement && target.dataset.mark ? Number(target.dataset.mark) : null;
    if (id === this.hovered) return;
    this.hovered = id;
    if (id === null) this.tip.hide();
    this.place();
  }

  private showTip(
    id: number,
    frame: { x: number; y: number },
    cell: { width: number; height: number },
    viewportY: number,
  ): void {
    const extent = this.extents.get(id);
    if (!extent) {
      this.tip.hide();
      return;
    }
    this.tip.show(extent.info, markColor(extent.info.color, this.term.options.theme), {
      x: frame.x + extent.endCol * cell.width,
      y: frame.y + (extent.bottom - viewportY) * cell.height,
      rowHeight: cell.height,
    });
  }
}
