// The colors of a script as the editor shows them: their names in words,
// the hex each draws now, and the ones a prompt uses.

import type { Script, ScriptUnit } from '../../ipc/promptScript';
import type { BandEnv } from '../../terminal/bandCells';
import { normalizeHexColor } from '../../ui/colorText';
import { PALETTE } from './scriptWords';
import { eachDrawn } from './tree';

/** What a color is for: the text, the background, the second color of a
 *  gradient of either, or an underline. */
export type InkSide = 'fg' | 'bg' | 'fgTo' | 'bgTo' | 'line';

/** The one color of a script with no slot on the terminal's palette. */
export const ORANGE = '#d7875f';

/** The most colors of your prompt the wheel offers. */
const USED_MAX = 12;

const NONE: Record<InkSide, string> = {
  fg: 'Your terminal text',
  bg: 'None',
  fgTo: 'Your terminal text',
  bgTo: 'None',
  line: 'Same as the text',
};

/** The name of a color, null for blocks that differ. */
export function sayInk(ink: string | null, side: InkSide): string {
  if (ink === null) return 'More than one';
  if (!ink || ink === 'plain') return NONE[side];
  if (ink.startsWith('#')) return 'Your own';
  if (ink.startsWith('by-fullness')) return 'By how full, 5 steps';
  if (ink.startsWith('by-tenths')) return 'By how full, 10 steps';
  if (ink.startsWith('by-game')) return 'The game color';
  const name = ink.replace('-', ' ');
  return `${name[0].toUpperCase()}${name.slice(1)}, from your theme`;
}

/** The hex a color draws in now. One that a value picks, or none, is the
 *  color of the terminal it stands on. */
export function inkHex(ink: string | null, side: InkSide, env: BandEnv): string {
  if (ink?.startsWith('#')) return ink;
  if (ink === 'orange') return ORANGE;
  const named = ink !== null && Object.hasOwn(PALETTE, ink) ? env.palette[PALETTE[ink]] : null;
  return normalizeHexColor(named ?? (side.startsWith('bg') ? env.bg : env.fg)) ?? '#000000';
}

/** The hex colors a prompt and its saved blocks use, the most used first. */
export function usedInks(script: Script): string[] {
  const times = new Map<string, number>();
  const count = (units: readonly ScriptUnit[]) =>
    eachDrawn(units, ({ st }) => {
      for (const ink of [st.fg, st.fg_to, st.bg, st.bg_to, st.underline?.ink]) {
        if (ink?.startsWith('#')) times.set(ink, (times.get(ink) ?? 0) + 1);
      }
    });
  count(script.l);
  for (const def of script.defs ?? []) if (def.d === 'block') count(def.l);
  return [...times]
    .sort(([, p], [, q]) => q - p)
    .slice(0, USED_MAX)
    .map(([ink]) => ink);
}

/** The color a gradient from `ink` runs to at first. */
export function firstTo(ink: string | null): string {
  return ink === 'purple' || ink === 'magenta' ? 'blue' : 'purple';
}

let runs = 0;

/** A name for one drag, one key held down or one stay in a field. What
 *  it changes is one step to undo. */
export function newRun(): string {
  runs += 1;
  return `color ${runs}`;
}
