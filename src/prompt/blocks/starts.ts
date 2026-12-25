// The designs to start from: the ones Vosh comes with, the ones you had
// before, and the ones of your other profiles. Each is read as script
// and drawn as your prompt would draw it now.

import {
  promptCompile,
  promptDesignsList,
  type PromptConfig,
  type PromptDesign,
  type PromptPreset,
} from '../../ipc/prompt';
import {
  promptBlocks,
  promptScriptRead,
  type PromptBlocks,
  type PromptBlocksRequest,
} from '../../ipc/promptScript';
import { startVitalsText, VOSH_VITALS_TEXT } from '../../ipc/vitals';
import { profileDisplayName } from '../../lib/characterProfiles';
import type { StartingDoc } from './useBlocks';

/** A design as something holds it. */
export interface Source {
  id: string;
  label: string;
  text: string;
  /** It is in the older codes. */
  codes: boolean;
  /** It is the game's own prompt, or the vitals text you have while you
   *  write none, which yours follows from then on. */
  follows?: boolean;
}

export interface Start {
  id: string;
  label: string;
  doc: StartingDoc;
  drawn: PromptBlocks;
}

type Earlier = Pick<PromptConfig, 'previous_scripts' | 'previous_templates'>;

/** The two you had last, a script before an older design, without the
 *  ones `skip` holds true for. */
function earlier(
  config: Earlier,
  labels: readonly [string, string],
  skip: (template: string) => boolean,
): Source[] {
  return [
    ...(config.previous_scripts ?? []).map((text) => ({ text, codes: false })),
    ...config.previous_templates.map((text) => ({ text, codes: true })),
  ]
    .filter(({ text, codes }) => text && !(codes && skip(text)))
    .slice(0, 2)
    .map((source, i) => ({ id: ['yours', 'before'][i], label: labels[i], ...source }));
}

export function startSources(
  config: Earlier,
  presets: readonly PromptPreset[],
  designs: readonly PromptDesign[],
): Source[] {
  const from = ({ id, label, template }: PromptPreset): Source => ({
    id,
    label,
    text: template,
    codes: true,
    ...(id === 'game' ? { follows: true } : {}),
  });
  const vosh = presets.find((preset) => preset.id === 'default');
  return [
    ...(vosh ? [{ ...from(vosh), label: 'Vosh default' }] : []),
    ...earlier(config, ['Yours', 'Your design before that'], (text) => text === vosh?.template),
    ...presets.filter((preset) => preset !== vosh).map(from),
    ...designs.map((design) => ({
      id: `profile:${design.profile}`,
      label: `${profileDisplayName(design.display_name)} (another profile)`,
      text: design.script ?? design.template,
      codes: design.script === undefined,
    })),
  ];
}

/** Read and draw the designs to start from, with `{right}` at `cols`. A
 *  design that does not read is left out. */
export async function readStarts(
  config: PromptConfig,
  session: number,
  cols: number,
): Promise<Start[]> {
  const { capture } = config;
  const [{ presets }, designs] = await Promise.all([
    promptCompile(
      capture.kind === 'aabahran'
        ? { kind: 'aabahran', prompt: capture.prompt, fprompt: capture.fprompt }
        : {
            kind: 'regex',
            lines: capture.kind === 'regex' ? capture.lines : [],
            names: capture.kind === 'regex' ? (capture.names ?? {}) : {},
          },
      session,
    ),
    promptDesignsList().catch(() => []),
  ]);
  const sources = startSources(config, presets, designs);
  return drawStarts(sources, { preview: 'now', cols }, session);
}

/** Read each design and draw it as `look` asks. */
async function drawStarts(
  sources: readonly Source[],
  look: Omit<PromptBlocksRequest, 'script'>,
  session: number,
): Promise<Start[]> {
  const read = async ({ id, label, text, codes, follows }: Source): Promise<Start[]> => {
    const found = await promptScriptRead(text, { codes, session });
    if ('problem' in found) return [];
    const { script } = found;
    const drawn = await promptBlocks({ script, ...look }, session);
    const typed = codes ? found.text : text;
    const doc = follows ? { script, follows: text } : { script, typed };
    return [{ id, label, doc, drawn }];
  };
  return (await Promise.all(sources.map(read))).flat();
}

const FOE = (row: string) => `{if fight}\n  ${row}\n{end}\n`;
const bar = (name: string, cur: string, max: string) =>
  `{"${name}" gray} {${cur} bar 14 by-fullness}{right}{${cur} by-fullness}{"/" gray}{${max} gray}`;
const tick = (name: string, cur: string, ink: string) =>
  `{"${name}" ${ink}} {${cur} bar 20 ticks ${ink}}{right}{${cur}%}`;
const percent = (name: string, cur: string) => `{"${name}" gray} {${cur}% by-fullness}`;

/** The vitals texts Vosh comes with beside its own. */
export const VITALS_DESIGNS = [
  {
    id: 'bars',
    label: 'Bars',
    text:
      FOE('{opponent trunc 20 red}{right}{opponent_hp bar 8 red} {opponent_hp by-fullness}') +
      [
        bar('Health', 'hp', 'maxhp'),
        bar('Mana  ', 'mana', 'maxmana'),
        bar('Moves ', 'move', 'maxmove'),
      ].join('\n'),
  },
  {
    id: 'ticks',
    label: 'Ticks',
    text:
      FOE('{opponent trunc 20}{right}{opponent_hp bar 12 dashes red}') +
      [tick('H', 'hp', 'green'), tick('M', 'mana', 'blue'), tick('V', 'move', 'gold')].join('\n'),
  },
  {
    id: 'percent',
    label: 'Percent',
    text:
      FOE('{opponent}{right}{opponent_hp by-fullness}') +
      [percent('Health', 'hp'), percent('Mana', 'mana'), percent('Moves', 'move')].join('  '),
  },
  { id: 'empty', label: 'Start empty', text: '' },
] as const;

export function vitalsSources(config: Earlier, legacy: string | null): Source[] {
  const start = startVitalsText(legacy);
  const vosh = { id: 'vosh', label: "Vosh's text", text: VOSH_VITALS_TEXT, codes: true };
  return [
    legacy === null ? { ...vosh, follows: true } : vosh,
    ...earlier(config, ['Yours', 'Your text before that'], (text) => text === start),
    ...(legacy === null
      ? []
      : [{ id: 'legacy', label: 'Your 0.7 text', text: legacy, codes: true, follows: true }]),
    ...VITALS_DESIGNS.map((design) => ({ ...design, codes: false })),
  ];
}

/** Read and draw the vitals texts to start from, in a fight, so each
 *  shows the whole of itself. */
export function readVitalsStarts(
  config: PromptConfig,
  session: number,
  cols: number,
  legacy: string | null,
): Promise<Start[]> {
  const look = { preview: 'fight', cols, vitals: true } as const;
  return drawStarts(vitalsSources(config, legacy), look, session);
}
