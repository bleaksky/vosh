// The scrollbar of the live pane, on xterm.
//
// The live pane keeps to its newest rows, so a drag of its scrollbar used
// to fight the game: each new line threw the text back to the newest rows,
// and the next move of the mouse threw it up again. The live pane now
// stays where you drag it while you hold the bar. Let go up in the
// scrollback and the split opens there, as a wheel up opens it, with the
// line at the top of the pane still at the top. The live pane then goes
// back to its newest rows under the divider. Its bar hides while the split
// is open (styles/terminal.css), since the history has its own.

import type { BufferView } from './splitDrag';

/** The live pane's scrollbar, its thumb included. */
export const LIVE_BAR = '.terminal-pane-live .xterm-scrollbar';

/** What a drag of the bar needs of the live pane. */
export interface LiveBarPane {
  bufferView: () => BufferView;
  leaveTail: (away: boolean) => void;
}

/** One drag of the live pane's scrollbar at a time. */
export class LiveBar {
  // The pane whose bar is held, or that waits for its split to show.
  private pane: LiveBarPane | null = null;
  private pressed = false;

  /** `live` gives the live pane and `openAt` opens the split with the live
   *  pane's buffer row `row` at its top. */
  constructor(
    private readonly live: () => LiveBarPane | null,
    private readonly openAt: (row: number) => void,
  ) {}

  /** A press on the bar. */
  press(): void {
    this.settle();
    this.pane = this.live();
    this.pressed = this.pane !== null;
    this.pane?.leaveTail(true);
  }

  /** The button went up, or the drag ended some other way. */
  release(): void {
    if (!this.pressed || !this.pane) return;
    this.pressed = false;
    const { viewportY, baseY } = this.pane.bufferView();
    if (viewportY < baseY) this.openAt(viewportY);
    else this.settle();
  }

  /** The split shows, or none will: the live pane goes back to its newest
   *  rows. Does nothing while the bar is held. */
  settle(): void {
    if (this.pressed) return;
    this.pane?.leaveTail(false);
    this.pane = null;
  }
}

/** Feed `bar` the window's pointer events, in the capture phase so it hears
 *  a press before xterm scrolls for it. Returns the cleanup. */
export function listenLiveBar(win: Window, bar: LiveBar, native: () => boolean): () => void {
  const onDown = (e: PointerEvent) => {
    if (native() || e.button !== 0) return;
    if (e.target instanceof Element && e.target.closest(LIVE_BAR)) bar.press();
  };
  const release = () => bar.release();
  const onBlur = (e: FocusEvent) => {
    if (e.target === win) bar.release();
  };
  win.addEventListener('pointerdown', onDown, true);
  win.addEventListener('pointerup', release, true);
  win.addEventListener('pointercancel', release, true);
  win.addEventListener('blur', onBlur);
  return () => {
    release();
    bar.settle();
    win.removeEventListener('pointerdown', onDown, true);
    win.removeEventListener('pointerup', release, true);
    win.removeEventListener('pointercancel', release, true);
    win.removeEventListener('blur', onBlur);
  };
}
