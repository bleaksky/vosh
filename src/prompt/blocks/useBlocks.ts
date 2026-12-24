import { useCallback, useEffect, useRef, useState } from 'react';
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
import {
  promptBlocks,
  promptScriptRead,
  type PromptMoment,
  type Script,
  type ScriptUnit,
} from '../../ipc/promptScript';
import { pushToast } from '../../stores/toasts';
import { openingStep } from '../cardRules';
import { followCardProfile } from '../promptCardSync';
import { sessionPlayer } from '../useCardOpen';
import { drawingOf, type Drawing } from './drawing';
import { Saver } from './saver';
import type { Tree } from './tree';

const UNDO_DEPTH = 100;

/** The prompt the game sent, drawn while drawing is off. */
const GAME_PROMPT: ScriptUnit = {
  t: 'val',
  e: { k: 'name', n: 'raw' },
  fns: [{ n: 'game-color' }],
  st: {},
};

/** The design of a table as a script. One that does not read opens as
 *  the design it came from, and stays among the earlier scripts. */
async function readDesign(config: PromptConfig, session: number): Promise<Script> {
  if (config.script !== undefined) {
    const read = await promptScriptRead(config.script, { session });
    if ('script' in read) return read.script;
    pushToast({
      kind: 'error',
      message: `Vosh cannot read your prompt script. ${read.problem.msg}`,
    });
  }
  const read = await promptScriptRead(config.template, { codes: true, session });
  return 'script' in read ? read.script : { l: [] };
}

/** The script the editor works on, saved as you change it, what the
 *  backend draws of it, and Undo and Redo. `onSteps` runs when the
 *  profile has no prompt to read yet, which the older card asks for. */
export function useBlocks(session: number, cols: number, onSteps: () => void) {
  const [tree, setTree] = useState<Tree | null>(null);
  const latest = useRef<Tree | null>(null);
  const [config, setConfig] = useState<PromptConfig | null>(null);
  const table = useRef<PromptConfig | null>(null);
  const [state, setState] = useState<PromptState | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [moment, setMoment] = useState<PromptMoment>('now');
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [gamePrompt, setGamePrompt] = useState('');
  const undo = useRef<Tree[]>([]);
  const redo = useRef<Tree[]>([]);
  const [steps, setSteps] = useState({ undo: false, redo: false });
  // Counts each time you pick another block, which the settings open for.
  const [pick, setPick] = useState(0);
  // The field or the text the last change came from. Its next change is
  // one step with it for Undo.
  const merging = useRef<string | null>(null);
  // Counts each time the editor opens, for the profile active then. A
  // read or a save begun for an earlier one never lands on this one.
  const opens = useRef(0);
  // The script a change made and no drawing has written yet.
  const unsaved = useRef<Script | null>(null);
  const saved = useRef<string | null>(null);
  const askedFor = useRef(onSteps);
  askedFor.current = onSteps;

  const take = useCallback((next: PromptConfig) => {
    table.current = next;
    setConfig(next);
  }, []);

  const show = useCallback((next: Tree | null) => {
    latest.current = next;
    setTree(next);
  }, []);

  const saver = useRef<Saver | null>(null);
  saver.current ??= new Saver(async (text) => {
    const now = table.current;
    if (!now) return;
    const next: PromptConfig = { ...now, script: text, mirror: false };
    saved.current = text;
    take(next);
    // As sent, so a prompt with nothing in it stays that way.
    await promptConfigSet(next, { asIs: true, session }).catch((e: unknown) =>
      pushToast({ kind: 'error', message: String(e) }),
    );
  });

  const countSteps = useCallback(() => {
    setSteps({ undo: undo.current.length > 0, redo: redo.current.length > 0 });
  }, []);

  const load = useCallback(
    async (from: PromptConfig, at: number) => {
      const script = await readDesign(from, session);
      if (at !== opens.current) return;
      take(from);
      saved.current = from.script ?? null;
      unsaved.current = null;
      undo.current = [];
      redo.current = [];
      merging.current = null;
      countSteps();
      show({ script, sel: null, car: null });
    },
    [session, take, show, countSteps],
  );

  const open = useCallback(async () => {
    const at = ++opens.current;
    saver.current?.drop();
    unsaved.current = null;
    const [opened, now, { known }] = await Promise.all([
      promptCardOpen(session),
      promptStateGet(session),
      sessionPlayer(session),
    ]);
    if (at !== opens.current) return;
    const { capture } = opened;
    const forsaken = now.forsaken || known || capture.kind === 'aabahran';
    if (openingStep({ capture, forsaken, gameSent: now.new_build }) !== 'rest') {
      askedFor.current();
      return;
    }
    setState(now);
    await load(opened, at);
  }, [session, load]);

  useEffect(() => {
    let alive = true;
    const failed = (e: unknown) => console.error('[prompt blocks] opening failed', e);
    open().catch(failed);
    void promptWatch(true, session).catch(() => {});
    const stops: (() => void)[] = [];
    const keep = (listening: Promise<() => void>) =>
      void listening.then((stop) => (alive ? stops.push(stop) : stop())).catch(() => {});
    keep(followCardProfile({ reopen: () => void open().catch(failed), identity: () => {} }));
    keep(
      onPromptState((next, from) => {
        if (from !== session) return;
        setState(next);
        setRefresh((n) => n + 1);
      }),
    );
    // #prompt, Settings or another window changed the table. What the
    // editor saved comes back here too, and changes nothing.
    keep(
      subscribePromptConfigChanged(() => {
        const at = opens.current;
        void promptConfigGet(session)
          .then((next) => {
            if (at !== opens.current || !table.current) return;
            const mine = unsaved.current !== null || !saver.current?.idle;
            if (mine) return;
            const same =
              (next.script ?? null) === saved.current &&
              (next.script !== undefined || next.template === table.current.template);
            if (same) take(next);
            else void load(next, at);
          })
          .catch(() => {});
      }),
    );
    return () => {
      alive = false;
      for (const stop of stops) stop();
      void promptWatch(false, session).catch(() => {});
    };
  }, [session, open, load, take]);

  // Draw the prompt after each change, each prompt of the game, and at
  // the moment you pick. The drawing brings the script as text, which
  // saves. It saves after the editor closes too.
  const script = tree?.script ?? null;
  const drawn = useRef(0);
  const draw = config?.draw ?? true;
  useEffect(() => {
    if (!script) return;
    const at = ++drawn.current;
    const opened = opens.current;
    promptBlocks({ script, preview: moment, cols, draw: draw ? [] : [GAME_PROMPT] }, session)
      .then((now) => {
        if (opened !== opens.current) return;
        if (unsaved.current === script) {
          unsaved.current = null;
          saver.current?.put(now.text);
        }
        if (at !== drawn.current) return;
        setDrawing(drawingOf(script, now));
        if (now.drawn[0]) setGamePrompt(now.drawn[0].off ? '' : now.drawn[0].ansi);
      })
      .catch((e: unknown) => console.error('[prompt blocks] drawing failed', e));
  }, [script, moment, refresh, cols, draw, session]);

  /** Put `next` in place of the tree, and save it when its script is
   *  another one. */
  const replace = (next: Tree) => {
    if (latest.current && next.script !== latest.current.script) unsaved.current = next.script;
    show(next);
  };

  /** Change the prompt. Changes with one `merge` name in a row are one
   *  step for Undo. */
  const edit = (fn: (tree: Tree) => Tree, merge?: string) => {
    const before = latest.current;
    if (!before) return;
    const next = fn(before);
    if (next === before) return;
    if (JSON.stringify(next.script) === JSON.stringify(before.script)) {
      show({ ...next, script: before.script });
      return;
    }
    if (!merge || merge !== merging.current) {
      undo.current = [...undo.current, before].slice(-UNDO_DEPTH);
    }
    merging.current = merge ?? null;
    redo.current = [];
    countSteps();
    replace(next);
  };

  /** Pick other blocks, or none. */
  const select = (next: Pick<Tree, 'sel' | 'car'>) => {
    if (!latest.current) return;
    merging.current = null;
    show({ ...latest.current, sel: next.sel, car: next.car });
    setPick((n) => n + 1);
  };

  const go = (from: typeof undo, to: typeof undo) => {
    const next = from.current[from.current.length - 1];
    if (!next || !latest.current) return;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current, latest.current];
    merging.current = null;
    countSteps();
    replace(next);
    setPick((n) => n + 1);
  };

  return {
    tree,
    state,
    config,
    drawing,
    gamePrompt,
    moment,
    setMoment,
    refresh,
    pick,
    /** The next change starts a new step, on other blocks. */
    repick: () => setPick((n) => n + 1),
    edit,
    select,
    undo: () => go(undo, redo),
    redo: () => go(redo, undo),
    canUndo: steps.undo,
    canRedo: steps.redo,
    /** Turn drawing on again. */
    drawPrompt: () => {
      const now = table.current;
      if (!now) return;
      const next = { ...now, draw: true };
      take(next);
      promptConfigSet(next, { session }).catch((e: unknown) =>
        pushToast({ kind: 'error', message: String(e) }),
      );
    },
  };
}

export type BlocksState = ReturnType<typeof useBlocks>;
