// The edges of a card in xterm. A command answers in a card
// (src-tauri/src/input/card.rs), rows that carry the card signal, and
// WashPainter paints each of them in the card fill across the text's
// full width, square. CardEdges gives that block the rest of the card the
// native grid draws (src-tauri/src/native/gpu/bands.rs): a strip of the
// fill 4 px past the text on each side, its outer corners round, a
// hairline ring and a shadow under it.
//
// The edges sit in a layer over the terminal well, since the well and
// xterm clip at the text's edge. Each is an empty box with side borders
// in the fill, so the text under it shows and only the strips, the ring
// and the shadow paint. The layer is clipped to the text's rows, so a
// card the viewport cuts shows square at the cut.

import type { IBufferCell, IDisposable, Terminal } from '@xterm/xterm';
import { BAND_X, dividerCut, OPEN_HISTORY } from './liftBands';

/** A run of card rows, the first and the last, as buffer rows. */
export interface CardRun {
  top: number;
  bottom: number;
}

/** The parts of an xterm cardRuns reads. */
export type CardTerminal = Pick<Terminal, 'buffer'>;

/** `#rrggbb` as the number xterm keeps a true color in. */
export function colorNumber(hex: string): number {
  return parseInt(hex.replace(/^#/, ''), 16);
}

/** The runs of rows between buffer rows `from` and `to` whose first cell
 *  sits on `fill`, a true color background. */
export function cardRuns(term: CardTerminal, from: number, to: number, fill: number): CardRun[] {
  const buffer = term.buffer.active;
  const runs: CardRun[] = [];
  let cell: IBufferCell | undefined;
  for (let row = Math.max(0, from); row <= to; row++) {
    cell = buffer.getLine(row)?.getCell(0, cell);
    if (!cell?.isBgRGB() || cell.getBgColor() !== fill) continue;
    const last = runs[runs.length - 1];
    if (last && last.bottom + 1 === row) last.bottom = row;
    else runs.push({ top: row, bottom: row });
  }
  return runs;
}

/** Draws the edges of the cards an xterm shows, in a layer of `container`
 *  over the terminal well. `fill` gives the card fill of the theme in
 *  force as #rrggbb, and `shown` whether the pane shows, since every
 *  pane shares the one terminal area. */
export class CardEdges implements IDisposable {
  private layer: HTMLDivElement | null = null;
  private readonly subs: IDisposable[] = [];
  private readonly observer: ResizeObserver | null;
  private frame: { x: number; y: number; width: number; height: number } | null = null;

  constructor(
    private readonly term: Terminal,
    private readonly container: HTMLElement,
    private readonly fill: () => string | undefined,
    private readonly shown: () => boolean,
  ) {
    // xterm fires onRender in the frame it draws the rows in, so the
    // edges move with the text.
    this.subs.push(term.onRender(() => this.place()));
    this.subs.push(term.onResize(() => (this.frame = null)));
    this.observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            this.frame = null;
            this.place();
          });
    this.observer?.observe(container);
  }

  dispose(): void {
    for (const sub of this.subs) sub.dispose();
    this.observer?.disconnect();
    this.clear();
  }

  private clear(): void {
    this.layer?.remove();
    this.layer = null;
  }

  private ensureLayer(): HTMLDivElement {
    if (this.layer?.isConnected) return this.layer;
    const layer = document.createElement('div');
    layer.className = 'card-edge-layer';
    layer.setAttribute('aria-hidden', 'true');
    this.container.appendChild(layer);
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

  /** Draw the edges again, for a theme that changed the fill or a pane
   *  that shows or hides. */
  refresh(): void {
    this.place();
  }

  private place(): void {
    const fill = this.shown() ? this.fill() : undefined;
    const viewportY = this.term.buffer.active.viewportY;
    const runs = fill
      ? cardRuns(this.term, viewportY - 1, viewportY + this.term.rows, colorNumber(fill))
      : [];
    if (!fill || runs.length === 0) {
      this.clear();
      return;
    }
    const cell = (
      this.term as unknown as {
        dimensions?: { css?: { cell?: { width: number; height: number } } };
      }
    ).dimensions?.css?.cell;
    if (!cell?.height) return;
    this.frame ??= this.measure();
    const frame = this.frame;
    if (!frame) return;
    const layer = this.ensureLayer();
    layer.style.left = `${frame.x - BAND_X}px`;
    layer.style.top = `${frame.y}px`;
    // The cells xterm paints, which can stop short of its screen.
    const text = Math.min(frame.width, this.term.cols * (cell.width || frame.width));
    layer.style.width = `${text + 2 * BAND_X}px`;
    layer.style.height = `${frame.height}px`;
    layer.style.setProperty('--card-fill', fill);
    // The history pane of the scrollback split lies over the live rows.
    const history = this.container.querySelector(OPEN_HISTORY);
    const historyBottom = history
      ? history.getBoundingClientRect().bottom - this.container.getBoundingClientRect().top
      : null;
    const cut = dividerCut(frame.y, historyBottom);
    layer.style.clipPath = cut > 0 ? `inset(${cut}px 0 0 0)` : '';
    while (layer.children.length > runs.length) layer.lastElementChild?.remove();
    while (layer.children.length < runs.length) {
      const edge = document.createElement('div');
      edge.className = 'card-edge';
      layer.appendChild(edge);
    }
    runs.forEach((run, i) => {
      const edge = layer.children[i] as HTMLDivElement;
      edge.style.top = `${(run.top - viewportY) * cell.height}px`;
      edge.style.height = `${(run.bottom - run.top + 1) * cell.height}px`;
    });
  }
}
