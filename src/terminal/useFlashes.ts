import { useRef } from 'react';
import { nextSeen, type Flashes, type Seen } from './cellFx';
import type { Cell } from './sgrCells';

/** The pieces that flash now, by what the drawing before this one showed.
 *  `drawing` is the object that changes with each drawing, and `cells`
 *  gives its rows. Another `source`, such as another session, starts
 *  over. With `all` a piece lights up as it first shows, as in the
 *  preview of the editor. */
export function useFlashes(
  drawing: object | null,
  cells: () => Iterable<readonly Cell[]>,
  { source, all = false }: { source?: unknown; all?: boolean } = {},
): Flashes {
  const last = useRef<{ drawing: object | null; source: unknown; seen: Seen | null } | null>(null);
  if (last.current?.drawing !== drawing || last.current.source !== source) {
    const before = last.current?.source === source ? (last.current?.seen ?? null) : null;
    last.current = {
      drawing,
      source,
      seen: drawing && nextSeen(before, cells(), performance.now(), all),
    };
  }
  return last.current.seen?.lit ?? NONE;
}

const NONE: Flashes = new Map();
