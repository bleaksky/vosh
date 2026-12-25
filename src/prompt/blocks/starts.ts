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
import { promptBlocks, promptScriptRead } from '../../ipc/promptScript';
import { profileDisplayName } from '../../lib/characterProfiles';
import type { StartingDoc } from './useBlocks';

/** A design as something holds it. */
interface Source {
  id: string;
  label: string;
  text: string;
  /** It is in the older codes. */
  codes: boolean;
  /** It is the game's own prompt, which yours follows from then on. */
  follows?: boolean;
}

export interface Start {
  id: string;
  label: string;
  doc: StartingDoc;
  ansi: string;
}

export function startSources(
  config: Pick<PromptConfig, 'previous_scripts' | 'previous_templates'>,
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
  const [yours, before] = [
    ...(config.previous_scripts ?? []).map((text) => ({ text, codes: false })),
    ...config.previous_templates.map((text) => ({ text, codes: true })),
  ].filter(({ text, codes }) => text && !(codes && text === vosh?.template));
  return [
    ...(vosh ? [{ ...from(vosh), label: 'Vosh default' }] : []),
    ...(yours ? [{ id: 'yours', label: 'Yours', ...yours }] : []),
    ...(before ? [{ id: 'before', label: 'Your design before that', ...before }] : []),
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
  const read = async ({ id, label, text, codes, follows }: Source): Promise<Start[]> => {
    const found = await promptScriptRead(text, { codes, session });
    if ('problem' in found) return [];
    const { script } = found;
    const { prompt } = await promptBlocks({ script, preview: 'now', cols }, session);
    const typed = codes ? found.text : text;
    const doc = follows ? { script, follows: text } : { script, typed };
    return [{ id, label, doc, ansi: prompt.ansi }];
  };
  return (await Promise.all(startSources(config, presets, designs).map(read))).flat();
}
