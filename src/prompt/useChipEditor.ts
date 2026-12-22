// The selection of the prompt card's editor and the edits it makes,
// kept by the card so the caret stays where it was while Insert value…
// is open. A selection made in the editor picks the part the card shows
// the settings of, and a part picked anywhere else, as on your prompt,
// moves the selection to it. Edits queue, and each is planned on the
// design the last one made, so typing fast loses no character. The
// selection stays inside the design the card shows, since that design
// can change without a new selection, as when the edit it came from
// brings no parts back.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { PromptDescribed, PromptEditOp, PromptPiece } from '../ipc/promptDesign';
import {
  caretAt,
  clampSelection,
  landed,
  pointingOf,
  selectionOf,
  unitsOf,
  type ChipSelection,
  type Plan,
  type Unit,
} from './chipEdit';
import { NOWHERE, type Pointing } from './promptPieces';

/** The design as an edit plans on it. */
export interface ChipModel {
  pieces: readonly PromptPiece[];
  units: readonly Unit[];
  sel: ChipSelection;
}

export function useChipEditor(
  pieces: readonly PromptPiece[],
  pointing: Pointing,
  setPointing: (pointing: Pointing) => void,
  edit: (ops: PromptEditOp[]) => Promise<PromptDescribed | null>,
) {
  const units = useMemo(() => unitsOf(pieces), [pieces]);
  const [sel, setSel] = useState<ChipSelection | null>(null);
  // The pick this editor made last, so the effect below knows a pick
  // made anywhere else.
  const mine = useRef<Pointing | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const busy = useRef(0);
  const latest = useRef<{ pieces: readonly PromptPiece[]; units: readonly Unit[] }>({
    pieces,
    units,
  });
  // While an edit is out, the design it brings back is newer than the
  // one the card shows.
  if (busy.current === 0) latest.current = { pieces, units };
  const selRef = useRef(sel);
  selRef.current = sel;
  // The same selection while it fits, so what follows it does not run
  // again for nothing.
  const kept = useMemo(
    () =>
      sel && (sel.anchor > units.length || sel.focus > units.length)
        ? clampSelection(sel, units.length)
        : sel,
    [sel, units.length],
  );

  const select = (
    next: ChipSelection | null,
    on: { pieces: readonly PromptPiece[]; units: readonly Unit[] } = latest.current,
  ) => {
    selRef.current = next;
    setSel(next);
    const point = next ? pointingOf(on.units, on.pieces, next) : NOWHERE;
    mine.current = point;
    setPointing(point);
  };

  useEffect(() => {
    if (pointing === mine.current) return;
    setSel(selectionOf(units, pointing));
  }, [pointing, units]);

  /** Plan an edit on the design as the last edit left it, send it, and
   *  put the selection where the plan says. */
  const run = (make: (model: ChipModel) => Plan | null) => {
    busy.current += 1;
    chain.current = chain.current
      .then(async () => {
        const now = latest.current;
        const plan = make({
          ...now,
          sel: clampSelection(selRef.current ?? caretAt(now.units.length), now.units.length),
        });
        if (!plan) return;
        const data = await edit(plan.ops);
        if (!data) return;
        const next = { pieces: data.pieces, units: unitsOf(data.pieces) };
        latest.current = next;
        select(landed(plan, next.units.length), next);
      })
      .catch(() => {})
      .finally(() => {
        busy.current -= 1;
      });
  };

  return { units, sel: kept, select, run };
}
