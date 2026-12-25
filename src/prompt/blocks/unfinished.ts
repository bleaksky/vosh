// Text in the Script view that did not read as the editor closed, by the
// session and what the editor worked on. It comes back when the editor opens again, while Vosh runs.
// Its window is gone by then, so storage holds it, and the main window
// clears it as Vosh starts.

export interface Unfinished {
  /** The script saved then. The text only comes back on top of it. */
  saved: string | null;
  draft: string;
}

const KEY = 'vosh.prompt.unfinished';

function read(): Record<string, Unfinished> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof all === 'object' && all !== null ? (all as Record<string, Unfinished>) : {};
  } catch {
    return {};
  }
}

function write(all: Record<string, Unfinished>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage unavailable. The text goes with the window.
  }
}

export function keepUnfinished(key: string, text: Unfinished): void {
  write({ ...read(), [key]: text });
}

/** The text left under `key`, which this forgets. */
export function takeUnfinished(key: string): Unfinished | undefined {
  const { [key]: text, ...rest } = read();
  if (text) write(rest);
  return text;
}

export function clearUnfinished(): void {
  write({});
}
