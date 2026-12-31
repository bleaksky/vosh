import { enabledPresetIds } from '../../automation/automationRecords';
import { PRESETS, type Preset } from '../../automation/presets';
import type { ConnectionTarget } from '../../ipc/session';
import { knownWorld } from '../../lib/knownWorlds';
import { listJoin } from '../../lib/text';

// The steps of Get started. The list follows the world you connect to.
// The Forsaken Lands gets five steps, the last two under After you log
// in. Any other game gets two, since the presets and the Affects, Chat
// and Group panes wait on what only Aabahran sends.
//
// A step is done once its rule holds, and Get started keeps its id from
// then on. Connect is done when the game names you in Char.Status or
// sends your vitals, since a login to a character left link dead sends
// no Char.Status, or on another game at its first line. The presets,
// panes and affects steps are done when the facts below say so, and the
// prompt step when you press Done in the prompt card.

/** A step, by the id profiles.toml keeps in `done`. */
export type StepId = 'connect' | 'presets' | 'panes' | 'affects' | 'prompt';

export interface Step {
  id: StepId;
  title: string;
  /** What the step does, in a line. */
  line: string;
  /** The step waits for your first room, under After you log in. */
  afterLogin: boolean;
}

/** What the steps read live, for their done rules and the summary. */
export interface GetStartedFacts {
  /** The character the selected session plays, or null. */
  character: string | null;
  /** The presets the profile has on, as its file stores them, or null
   *  until Vosh reads them. */
  enabledPresets: readonly string[] | null;
  /** The panes the panel and the sidebar hold. */
  panes: readonly string[];
  /** How many affects the profile tracks. */
  tracked: number;
  /** Where your prompt shows, or null while it shows in the text or
   *  Vosh has not read it yet. */
  promptPlace: string | null;
}

/** Whether a target plays The Forsaken Lands, the one world the full
 *  list is made for. */
export function onForsakenLands(host: string): boolean {
  return knownWorld(host) !== undefined;
}

/** The presets the presets step suggests on a world, outside Chat,
 *  whose step lists its own. */
export function suggestedPresets(host: string): Preset[] {
  const world = knownWorld(host)?.name;
  if (!world) return [];
  return PRESETS.filter((p) => p.category !== 'chat' && p.suggest.includes(world));
}

/** The steps for the world you connect to, in the order the card lists
 *  them. `panes` are the ones you have, since the panes step names only
 *  what you lack. */
export function stepsFor(target: ConnectionTarget, panes: readonly string[] = []): Step[] {
  const world = knownWorld(target.host);
  const name = world?.name ?? target.host.trim();
  const connect: Step = {
    id: 'connect',
    title: `Connect to ${name}`,
    line: `Vosh connects to ${target.host.trim()} on port ${target.port}. Then log in, or make a character.`,
    afterLogin: false,
  };
  const prompt: Step = {
    id: 'prompt',
    title: 'Change your prompt',
    line: 'Put your prompt on a band, or pin it above the command line so it does not scroll away.',
    afterLogin: !!world,
  };
  if (!world) return [connect, prompt];
  const hasChat = panes.includes('chat');
  const group = 'The Group pane shows everyone in your group, with their health.';
  return [
    connect,
    {
      id: 'presets',
      title: 'Add color to the game text',
      line: 'Presets add color to lines of the game, so the important ones are easy to see.',
      afterLogin: false,
    },
    {
      id: 'panes',
      title: hasChat ? 'Add the Group pane' : 'Add the Chat and Group panes',
      line: hasChat ? group : `The Chat pane shows tells and channels. ${group}`,
      afterLogin: false,
    },
    {
      id: 'affects',
      title: 'Choose the affects to track',
      line: 'Choose the spells you keep on. The Affects pane lists each one, and shows it as missing when it ends.',
      afterLogin: true,
    },
    prompt,
  ];
}

/** How many of the suggested presets are on. */
export function suggestionsOn(host: string, facts: GetStartedFacts): number {
  if (!facts.enabledPresets) return 0;
  const on = new Set(enabledPresetIds(facts.enabledPresets));
  return suggestedPresets(host).filter((p) => on.has(p.id)).length;
}

/** The Chat and Group panes the panel or the sidebar holds, in that
 *  order. */
function socialPanes(facts: GetStartedFacts): string[] {
  return ['Chat', 'Group'].filter((pane) => facts.panes.includes(pane.toLowerCase()));
}

/** The steps the facts finish on a world: a suggestion on, the Group
 *  pane, and an affect tracked. Connect and the prompt finish on what
 *  happens, not on what holds. */
export function doneByFacts(host: string, facts: GetStartedFacts): StepId[] {
  if (!onForsakenLands(host)) return [];
  const done: StepId[] = [];
  if (suggestionsOn(host, facts) > 0) done.push('presets');
  if (facts.panes.includes('group')) done.push('panes');
  if (facts.tracked > 0) done.push('affects');
  return done;
}

/** What a step holds now, for its meta in the summary, or
 *  null while it holds nothing. */
export function stepMeta(id: StepId, host: string, facts: GetStartedFacts): string | null {
  switch (id) {
    case 'connect':
      return facts.character;
    case 'presets': {
      const on = suggestionsOn(host, facts);
      return on > 0 ? `${on} on` : null;
    }
    case 'panes': {
      const panes = socialPanes(facts);
      return panes.length > 0 ? listJoin(panes) : null;
    }
    case 'affects':
      return facts.tracked > 0 ? `${facts.tracked} tracked` : null;
    case 'prompt':
      return facts.promptPlace;
  }
}

/** How many of `steps` are done. */
export function doneCount(steps: readonly Step[], done: readonly string[]): number {
  return steps.filter((step) => done.includes(step.id)).length;
}

/** How far you are, as the card's header and its notice say it: how
 *  many steps, or how many are done. */
export function progress(steps: readonly Step[], done: readonly string[]): string {
  const count = doneCount(steps, done);
  return count === 0 ? `${steps.length} steps` : `${count} of ${steps.length} done`;
}
