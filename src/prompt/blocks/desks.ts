// What the editor works on, and where that is saved: your prompt, or your
// vitals text. Both are a `[prompt]` table to the editor, so one editor
// serves the two.

import {
  onPromptState,
  promptCardOpen,
  promptConfigGet,
  promptConfigSet,
  promptStateGet,
  promptWatch,
  subscribePromptConfigChanged,
  type PromptConfig,
  type PromptState,
} from '../../ipc/prompt';
import { onGmcpPackage } from '../../ipc/session';
import { fetchUiConfig, setUiFields, type UiConfig } from '../../ipc/uiConfig';
import { broadcastVitalsText } from '../../ipc/uiConfigBroadcast';
import {
  normalizeVitalsTextPrevious,
  subscribeVitalsTextChanged,
  type VitalsTextChange,
} from '../../ipc/uiConfigVitals';
import { startVitalsText } from '../../ipc/vitals';
import { openingStep, savedForName } from '../cardRules';
import type { EditorKind } from '../promptWindowLink';
import { sessionPlayer } from '../useCardOpen';
import { readStarts, readVitalsStarts, type Start } from './starts';

type Stop = () => void;

/** The table the editor opens with. */
interface Opened {
  config: PromptConfig;
  state: PromptState;
  /** Who the prompt is for, to name in a question. */
  owner: string;
}

export interface Desk {
  kind: EditorKind;
  /** The script, as a message names it. */
  name: string;
  /** Where text that does not read yet waits for the next time. */
  unfinished: (session: number) => string;
  /** Read the table as the editor opens. The design you open with goes
   *  among the earlier ones. Null while Vosh does not read your game's
   *  prompt yet. */
  open: (session: number) => Promise<Opened | null>;
  read: (session: number) => Promise<PromptConfig>;
  save: (next: PromptConfig, options: { asIs?: boolean; session: number }) => Promise<void>;
  /** Hear the table change, from here too. */
  follow: (changed: () => void) => Promise<Stop>;
  /** Hear the values move. */
  watch: (session: number, moved: (state: PromptState) => void) => Promise<Stop>;
  /** The designs to start from, drawn `cols` characters wide. */
  starts: (config: PromptConfig, session: number, cols: number) => Promise<Start[]>;
}

export const PROMPT_DESK: Desk = {
  kind: 'prompt',
  name: 'your prompt script',
  unfinished: String,
  open: async (session) => {
    const [config, state, { who, profile, known }] = await Promise.all([
      promptCardOpen(session),
      promptStateGet(session),
      sessionPlayer(session),
    ]);
    const { capture } = config;
    const forsaken = state.forsaken || known || capture.kind === 'aabahran';
    const step = openingStep({ capture, forsaken, gameSent: state.new_build });
    if (step !== 'rest') return null;
    return { config, state, owner: savedForName(who, profile).replace(/^Saved for /, '') };
  },
  read: promptConfigGet,
  save: promptConfigSet,
  follow: subscribePromptConfigChanged,
  watch: async (session, moved) => {
    const stop = await onPromptState((next, from) => {
      if (from === session) moved(next);
    });
    void promptWatch(true, session).catch(() => {});
    return () => {
      stop();
      void promptWatch(false, session).catch(() => {});
    };
  },
  starts: readStarts,
};

/** Your vitals text as a table. While you have none it follows the one
 *  Text starts from, your 0.7 template or Vosh's, as a prompt follows
 *  the game's. */
export function vitalsDesign(config: VitalsTextChange & Pick<UiConfig, 'vitals_legacy_text'>) {
  const { vitals_text: text, vitals_script: script } = config;
  const design: PromptConfig = {
    draw: true,
    template: text || startVitalsText(config.vitals_legacy_text),
    ...(script === null ? {} : { script }),
    previous_templates: config.vitals_text_previous,
    previous_scripts: config.vitals_script_previous,
    capture: { kind: 'none' },
    show: 'pinned',
    mirror: !text && script === null,
  };
  return design;
}

/** What `design` saves. The text the script came from stays beside it,
 *  for an older build. The setters put each text they replace among the
 *  earlier ones, so the earlier ones go after and keep the text you
 *  opened with rather than each step of an edit. */
export function vitalsFields(design: PromptConfig, legacy: string | null): VitalsTextChange {
  const { template, script, mirror } = design;
  return {
    vitals_text: mirror || template === startVitalsText(legacy) ? '' : template,
    vitals_text_previous: normalizeVitalsTextPrevious(design.previous_templates),
    vitals_script: mirror ? null : (script ?? null),
    vitals_script_previous: normalizeVitalsTextPrevious(design.previous_scripts),
  };
}

/** The packages that move what your vitals text shows. */
const PACKAGES = ['Char.Vitals', 'Char.Combat'];

/** Your vitals text, in the profile the session plays. */
export function vitalsDesk(): Desk {
  let legacy: string | null = null;
  const configOf = async (session: number) => {
    const { profile } = await sessionPlayer(session);
    const config = await fetchUiConfig(profile);
    legacy = config.vitals_legacy_text;
    return { config, profile };
  };
  return {
    kind: 'vitals',
    name: 'the script of your vitals text',
    unfinished: (session) => `vitals-text-${session}`,
    open: async (session) => {
      const [{ config }, state] = await Promise.all([configOf(session), promptStateGet(session)]);
      const design = vitalsDesign(config);
      if (design.script !== undefined) {
        design.previous_scripts = [design.script, ...(design.previous_scripts ?? [])];
      } else if (!design.mirror) {
        design.previous_templates = [design.template, ...design.previous_templates];
      }
      return { config: design, state, owner: '' };
    },
    read: async (session) => vitalsDesign((await configOf(session)).config),
    save: async (next, { session }) => {
      const fields = vitalsFields(next, legacy);
      await setUiFields(fields, (await sessionPlayer(session)).profile);
      await broadcastVitalsText(fields);
    },
    follow: subscribeVitalsTextChanged,
    watch: async (session, moved) => {
      const read = (_data: unknown, from: number) => {
        if (from !== session) return;
        void promptStateGet(session)
          .then(moved)
          .catch(() => {});
      };
      const stops = await Promise.all(PACKAGES.map((name) => onGmcpPackage(name, read)));
      return () => stops.forEach((stop) => stop());
    },
    starts: (config, session, cols) => readVitalsStarts(config, session, cols, legacy),
  };
}
