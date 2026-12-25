// The values the game does not send. A few come only from a code in your
// PROMPT setting, such as Stallion, and an older build of the game sends
// more of them that way. The editor names each with the command that adds
// its code.

import type { PromptFieldState, PromptState } from '../../ipc/prompt';
import type { ScriptUnit } from '../../ipc/promptScript';

/** The game prints these codes for its staff only. */
const forStaff = (field: PromptFieldState) =>
  field.group === 'building' || field.name === 'area_num';

/** The game shows you what it shows its staff. */
function isStaff({ catalog, packages }: PromptState): boolean {
  return (
    packages.includes('Imm.Queues') ||
    catalog.some((f) => f.group === 'building' && (f.state === 'value' || f.in_prompt))
  );
}

/** The command to type in the game so it sends `name`. Null where the
 *  game sends it now, and where Vosh cannot tell. */
export function commandToSend(name: string, state: PromptState | null): string | null {
  if (!state || state.setting === null) return null;
  const base = name.split(':', 1)[0];
  const field = state.catalog.find((f) => f.name === base);
  const code = field?.codes[0];
  if (!field || !code || field.in_prompt) return null;
  if (field.state === 'value' || field.state === 'hidden') return null;
  // With no package yet this session, the game can still send this one.
  const older = field.new_build && !state.new_build && state.packages.length > 0;
  if (field.package !== null && !older) return null;
  if (forStaff(field) && !isStaff(state)) return null;
  const setting = state.setting.trimEnd();
  // A setting that ends on a new line keeps your prompt's last line empty.
  const breaks = /(?:%c)*$/.exec(setting)?.[0] ?? '';
  const kept = setting.slice(0, setting.length - breaks.length).trimEnd();
  return `prompt ${kept && `${kept} `}${code}${breaks}`;
}

/** The command for the value a block shows. */
export function commandOf(unit: ScriptUnit, state: PromptState | null): string | null {
  return unit.t === 'val' && unit.e.k === 'name' ? commandToSend(unit.e.n, state) : null;
}
