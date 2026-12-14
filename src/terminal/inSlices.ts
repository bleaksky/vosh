// Long text work on the page, a slice at a time. The history pane of the
// split loads the whole scrollback, 100,000 lines and more, and painting
// its washes and handing it to xterm at once held the page for a second
// and more on a Windows PC. Here each task takes parts up to a line end
// until it has run a few milliseconds, then hands the page back, so the
// game output, the input and the frames keep moving while the pane fills.

/** The size of one part, in UTF-16 code units. A part ends after the last
 *  line end inside it, so a part splits only a line longer than itself. */
export const SLICE_PART = 32 * 1024;

/** How long one task takes parts before it hands the page back. */
export const SLICE_BUDGET_MS = 8;

/** Where the part of `text` that starts at `from` ends: after the last
 *  line end in the next `size` units, or at `size` when the line runs past
 *  it, never between the two halves of a character. */
export function partEnd(text: string, from: number, size = SLICE_PART): number {
  if (text.length - from <= size) return text.length;
  const newline = text.lastIndexOf('\n', from + size - 1);
  if (newline >= from) return newline + 1;
  const end = from + size;
  const unit = text.charCodeAt(end - 1);
  return unit >= 0xd800 && unit <= 0xdbff ? end - 1 : end;
}

/** Runs `task` in a later task of its own. A message port runs it as soon
 *  as the page is free, where a timer waits at least 4 ms once nested. */
function laterTask(): (task: () => void) => () => void {
  if (typeof MessageChannel === 'undefined') {
    return (task) => {
      const timer = setTimeout(task, 0);
      return () => clearTimeout(timer);
    };
  }
  return (task) => {
    const channel = new MessageChannel();
    let live = true;
    channel.port1.onmessage = () => {
      channel.port1.close();
      if (live) task();
    };
    channel.port2.postMessage(null);
    return () => {
      live = false;
      channel.port1.close();
    };
  };
}

export interface SliceOptions {
  part?: number;
  budgetMs?: number;
  now?: () => number;
  later?: (task: () => void) => () => void;
}

/** Hands `text` to `take` part by part, in tasks of about `budgetMs` each,
 *  the first at once, then calls `done`. The function it returns stops
 *  it, and `done` never comes then. */
export function inSlices(
  text: string,
  take: (part: string) => void,
  done: () => void,
  options: SliceOptions = {},
): () => void {
  const size = options.part ?? SLICE_PART;
  const budget = options.budgetMs ?? SLICE_BUDGET_MS;
  const now = options.now ?? (() => performance.now());
  const later = options.later ?? laterTask();
  let from = 0;
  let stopped = false;
  let cancel: (() => void) | null = null;
  const run = () => {
    cancel = null;
    if (stopped) return;
    const start = now();
    while (from < text.length) {
      const end = partEnd(text, from, size);
      take(text.slice(from, end));
      from = end;
      if (now() - start >= budget) break;
    }
    if (from < text.length) {
      cancel = later(run);
      return;
    }
    done();
  };
  run();
  return () => {
    stopped = true;
    cancel?.();
  };
}
