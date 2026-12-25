// Where the prompt card sits over the terminal.

import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { PromptShowState } from '../ipc/prompt';
import { cardAnchor, type CardStep } from './cardRules';
import { BAND_OUTSET_Y, dockGap, type CellSize } from './pinnedDock';
import type { PromptCardHost } from './PromptCard';

/** Where the card sits, from the window's left. */
export interface CardAnchor {
  left: number;
  bottom: number;
  maxHeight: number;
}

/** Place the card over your prompt in `host`, and follow it as the window
 *  or the terminal area resizes and as anything in `after` changes: the
 *  step, or a new prompt state (`refresh`). Get started sits in the same
 *  place and names none of them. Null until the card is first placed. */
export function useCardPlace(
  host: PromptCardHost,
  cell: CellSize | null,
  show: PromptShowState | null,
  after: Partial<{
    step: CardStep | null;
    refresh: number;
  }> = {},
) {
  const { step, refresh } = after;
  const [anchor, setAnchor] = useState<CardAnchor | null>(null);

  // Sit over your prompt, and follow it.
  const relayout = useCallback(async () => {
    const area = host.area();
    if (!area) return;
    const rect = area.getBoundingClientRect();
    const cellH = cell?.height ?? 17.5;
    const term = host.terminal();
    let lastRowTop = rect.bottom - cellH;
    let promptTop: number | null = null;
    if (term) {
      const rows = term.getSize().rows;
      lastRowTop = term.rowTop(rows - 1) ?? lastRowTop;
      const region = await term.promptRegion().catch(() => null);
      if (region && region.atBottom) {
        const top = term.rowTop(region.row);
        if (top !== null && top >= rect.top) promptTop = top;
      }
    }
    const pinned = show?.show === 'pinned' && show.capture;
    const dock = pinned ? host.dock() : null;
    const bandRowTop = dock
      ? dock.getBoundingClientRect().top + dockGap(cellH) + BAND_OUTSET_Y
      : null;
    const placed = cardAnchor({
      pinned: Boolean(pinned),
      promptTop,
      lastRowTop,
      bandRowTop,
      cellH,
      areaTop: rect.top,
      viewportH: window.innerHeight,
    });
    setAnchor({ left: rect.left + 12, ...placed });
  }, [host, cell, show]);

  useLayoutEffect(() => {
    void relayout();
  }, [relayout, step, refresh]);

  useEffect(() => {
    const onResize = () => void relayout();
    window.addEventListener('resize', onResize);
    const area = host.area();
    const observer = area ? new ResizeObserver(onResize) : null;
    if (area) observer?.observe(area);
    return () => {
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
    };
  }, [host, relayout]);

  return anchor;
}
