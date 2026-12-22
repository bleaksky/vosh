import type { ShadeAsk } from './shadeImage';

// Drawing the shade at a window's device pixels takes tens of
// milliseconds and its PNG longer, so a module worker draws it and the
// window never waits on it. The worker starts the first time a window
// draws a shade.

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, (png: Blob | null) => void>();

function startWorker(): Worker | null {
  try {
    const w = new Worker(new URL('./shadeImage.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; png: Blob | null }>) => {
      waiting.get(e.data.id)?.(e.data.png);
      waiting.delete(e.data.id);
    };
    // A worker that fails to load answers nothing, so every drawing it
    // holds ends with none and the next one starts a new worker.
    w.onerror = () => {
      w.terminate();
      if (worker === w) worker = null;
      for (const answer of waiting.values()) answer(null);
      waiting.clear();
    };
    return w;
  } catch {
    return null;
  }
}

/** A PNG of the shade `ask` describes, or null when this webview runs no
 *  module worker or cannot draw one off the main thread. */
export function drawShadeOffThread(ask: ShadeAsk): Promise<Blob | null> {
  worker ??= startWorker();
  const w = worker;
  if (!w) return Promise.resolve(null);
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    w.postMessage({ id, ...ask });
  });
}
