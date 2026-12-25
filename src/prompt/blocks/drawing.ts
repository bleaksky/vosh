// What the backend drew for the blocks, kept so a block shows at once
// after a change and nothing blinks while the next drawing is on its way.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  promptBlocks,
  type PromptBlock,
  type PromptBlocks,
  type PromptMoment,
  type Script,
  type ScriptDef,
  type ScriptUnit,
  type VitalsRoom,
} from '../../ipc/promptScript';
import { unitKey } from './places';
import { eachUnit } from './tree';

/** What a block has before its first drawing comes. */
export const NOTHING: PromptBlock = { ansi: '', off: true };

/** The drawings of a script, by block. */
export interface Drawing {
  /** The script it drew. */
  script: Script;
  prompt: PromptBlocks['prompt'];
  mostRows: number;
  gameCols: number;
  /** What your vitals text wraps from. */
  vitals: VitalsRoom | undefined;
  /** The place of each unit (places.ts), by its count, which a piece of
   *  the prompt names. */
  keys: readonly string[];
  /** The drawing of a block that did not change, else the one that was
   *  at its place. */
  of: (unit: ScriptUnit, count: number) => PromptBlock;
}

export function drawingOf(script: Script, drawn: PromptBlocks): Drawing {
  const known = new Map<string, PromptBlock>();
  const keys: string[] = [];
  eachUnit(script, (unit, path, i, count) => {
    keys.push(unitKey(path, i));
    if (drawn.blocks[count]) known.set(JSON.stringify(unit), drawn.blocks[count]);
  });
  return {
    script,
    prompt: drawn.prompt,
    mostRows: drawn.most_rows,
    gameCols: drawn.game_cols,
    vitals: drawn.vitals,
    keys,
    of: (unit, count) => known.get(JSON.stringify(unit)) ?? drawn.blocks[count] ?? NOTHING,
  };
}

/** What one request drew: each unit, what it reads, and its drawing. */
interface UnitsDrawn {
  /** The drawing of each unit, by the unit as text. */
  byUnit: ReadonlyMap<string, PromptBlock>;
  reads: readonly string[];
  blocks: readonly PromptBlock[];
}

export function unitsDrawn(units: readonly ScriptUnit[], blocks: readonly PromptBlock[]) {
  const byUnit = new Map(units.map((unit, i) => [JSON.stringify(unit), blocks[i] ?? NOTHING]));
  return { byUnit, reads: units.map(readsOf), blocks };
}

/** What a unit reads, whatever its look. */
const readsOf = (unit: ScriptUnit) => JSON.stringify(unit.t === 'val' ? unit.e : unit);

/** The drawing of `unit`, the one at `i` of a list. A unit you changed
 *  keeps the drawing it had at its place, such as the last color of a
 *  drag in the wheel, so nothing blinks or changes size as you go. */
export function unitDrawn(drawn: UnitsDrawn, unit: ScriptUnit, i: number): PromptBlock {
  const before = drawn.reads[i] === readsOf(unit) ? drawn.blocks[i] : undefined;
  return drawn.byUnit.get(JSON.stringify(unit)) ?? before ?? NOTHING;
}

/** Draw units that are not in the prompt, such as the ways a value can
 *  show, with the saved blocks and rules of the script. Each stays until its
 *  next drawing comes. */
export function useUnitsDrawn(
  units: readonly ScriptUnit[],
  { session, defs, moment, refresh }: UnitsFrom,
): (unit: ScriptUnit) => PromptBlock {
  const [drawn, setDrawn] = useState<UnitsDrawn>(() => unitsDrawn([], []));
  const asked = useRef(0);
  // The newest request that has drawn. Under a fast drag each one still
  // shows, and only one an even newer one overtook does not.
  const shown = useRef(0);
  // The lists come new on each render, and only what they hold counts.
  const keys = useMemo(() => units.map((unit) => JSON.stringify(unit)), [units]);
  const wanted = keys.join('\n');
  const named = JSON.stringify(defs ?? []);
  useEffect(() => {
    if (!wanted) return;
    const at = ++asked.current;
    const draw = wanted.split('\n').map((key) => JSON.parse(key) as ScriptUnit);
    const script: Script = { defs: JSON.parse(named) as ScriptDef[], l: [] };
    promptBlocks({ script, preview: moment, draw }, session)
      .then((now) => {
        if (at < shown.current) return;
        shown.current = at;
        setDrawn(unitsDrawn(draw, now.drawn));
      })
      .catch((e: unknown) => console.error('[prompt blocks] drawing the values failed', e));
  }, [wanted, named, moment, refresh, session]);
  return (unit) => unitDrawn(drawn, unit, units.indexOf(unit));
}

export interface UnitsFrom {
  session: number;
  defs: ScriptDef[] | undefined;
  moment: PromptMoment;
  /** Counts each prompt the game sends. */
  refresh: number;
}
