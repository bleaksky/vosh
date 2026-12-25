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
    keys,
    of: (unit, count) => known.get(JSON.stringify(unit)) ?? drawn.blocks[count] ?? NOTHING,
  };
}

/** Draw units that are not in the prompt, such as the ways a value can
 *  show, with the parts and rules of the script. Each stays until its
 *  next drawing comes. */
export function useUnitsDrawn(
  units: readonly ScriptUnit[],
  { session, defs, moment, refresh }: UnitsFrom,
): (unit: ScriptUnit) => PromptBlock {
  const [drawn, setDrawn] = useState<ReadonlyMap<string, PromptBlock>>(new Map());
  const asked = useRef(0);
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
        if (at !== asked.current) return;
        const all = wanted.split('\n');
        setDrawn(new Map(now.drawn.map((block, i) => [all[i], block])));
      })
      .catch((e: unknown) => console.error('[prompt blocks] drawing the values failed', e));
  }, [wanted, named, moment, refresh, session]);
  useEffect(() => () => void (asked.current += 1), []);
  return (unit) => drawn.get(JSON.stringify(unit)) ?? NOTHING;
}

export interface UnitsFrom {
  session: number;
  defs: ScriptDef[] | undefined;
  moment: PromptMoment;
  /** Counts each prompt the game sends. */
  refresh: number;
}
