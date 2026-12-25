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
  type ScriptProblem,
  type ScriptUnit,
} from '../../ipc/promptScript';
import { pendingWrites } from '../../lib/pendingWrites';
import { pushToast } from '../../stores/toasts';
import { openingStep, savedForName } from '../cardRules';
import { followCardProfile } from '../promptCardSync';
import { sessionPlayer } from '../useCardOpen';
import { drawingOf, type Drawing } from './drawing';
import { Saver } from './saver';
import type { Tree } from './tree';
import { keepUnfinished, takeUnfinished } from './unfinished';

const UNDO_DEPTH = 100;
/** Text you type with no longer rest than this is one step for Undo. */
const WRITING_RUN_MS = 1000;

/** What the editor holds. The text you typed in the Script view stays
 *  with the script it reads as, so your own layout of it stays too. */
interface Doc extends Tree {
  /** The script as you typed it, or as your profile had it. */
  typed?: string;
  /** Text on top of it that does not read yet. The prompt stays as the
   *  last text that did. */
  draft?: string;
  /** Your prompt follows the game's own, which this is in the older
   *  codes. Your first change makes it yours. */
  follows?: string;
}

/** A design to start from. */
export type StartingDoc = Pick<Doc, 'script' | 'typed' | 'follows'>;

/** What a save writes: the script, or the game's prompt to follow. */
type Design = string | { follows: string };

/** The prompt the game sent, drawn while drawing is off. */
const GAME_PROMPT: ScriptUnit = {
  t: 'val',
  e: { k: 'name', n: 'raw' },
  fns: [{ n: 'game-color' }],
  st: {},
};

const same = <T>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);

/** Read text as a script. A name nothing supplies is a problem to show,
 *  and draws nothing, since the plugin that sets it can load later. */
async function readText(
  text: string,
  session: number,
): Promise<{ script: Script | null; problem: ScriptProblem | null }> {
  const strict = await promptScriptRead(text, { strict: true, session });
  if ('script' in strict) return { script: strict.script, problem: null };
  const loose = await promptScriptRead(text, { session });
  return { script: 'script' in loose ? loose.script : null, problem: strict.problem };
}

/** The design of a table. A script that does not read opens as the
 *  design it came from, with its text in the Script view. */
async function readDesign(
  config: PromptConfig,
  session: number,
): Promise<{ doc: Doc; problem: ScriptProblem | null }> {
  const at = { sel: null, car: null };
  const old = async () => {
    const read = await promptScriptRead(config.template, { codes: true, session });
    return 'script' in read ? read.script : { l: [] };
  };
  const text = config.script;
  if (text === undefined) {
    const follows = config.mirror ? { follows: config.template } : {};
    return { doc: { script: await old(), ...at, ...follows }, problem: null };
  }
  const { script, problem } = await readText(text, session);
  if (script) return { doc: { script, ...at, typed: text }, problem };
  pushToast({
    kind: 'error',
    message: `Vosh cannot read your prompt script. ${problem?.msg ?? ''}`,
  });
  return { doc: { script: await old(), ...at, draft: text }, problem };
}

/** The script the editor works on, saved as you change it, what the
 *  backend draws of it, and Undo and Redo. `onSteps` runs when the
 *  profile has no prompt to read yet, which the older card asks for. */
export function useBlocks(session: number, onSteps: () => void) {
  const [tree, setTree] = useState<Doc | null>(null);
  const latest = useRef<Doc | null>(null);
  const [config, setConfig] = useState<PromptConfig | null>(null);
  const table = useRef<PromptConfig | null>(null);
  const [state, setState] = useState<PromptState | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [moment, setMoment] = useState<PromptMoment>('now');
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [gamePrompt, setGamePrompt] = useState('');
  // Why the text in the Script view does not read, or a name in it that
  // nothing supplies.
  const [problem, setProblem] = useState<ScriptProblem | null>(null);
  // Who the prompt is for, to name in a question.
  const [owner, setOwner] = useState('');
  const undo = useRef<Doc[]>([]);
  const redo = useRef<Doc[]>([]);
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
  // Each script as the backend writes it, once it has drawn it.
  const written = useRef(new WeakMap<Script, string>());
  // Counts what you typed, so only the last of it changes the prompt.
  const reads = useRef(0);
  const reading = useRef(false);
  const wroteAt = useRef(0);
  const askedFor = useRef(onSteps);
  askedFor.current = onSteps;

  const take = useCallback((next: PromptConfig) => {
    table.current = next;
    setConfig(next);
  }, []);

  const show = useCallback((next: Doc | null) => {
    latest.current = next;
    setTree(next);
  }, []);

  const saver = useRef<Saver<Design> | null>(null);
  saver.current ??= new Saver<Design>(async (design) => {
    const now = table.current;
    if (!now) return;
    const { script: _script, ...rest } = now;
    const next: PromptConfig =
      typeof design === 'string'
        ? { ...now, script: design, mirror: false }
        : { ...rest, template: design.follows, mirror: true };
    saved.current = next.script ?? null;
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
      const read = await readDesign(from, session);
      if (at !== opens.current) return;
      take(from);
      saved.current = from.script ?? null;
      unsaved.current = null;
      reads.current += 1;
      reading.current = false;
      setProblem(read.problem);
      undo.current = [];
      redo.current = [];
      merging.current = null;
      countSteps();
      show(read.doc);
      const left = takeUnfinished(session);
      if (left && left.saved === saved.current) {
        show({ ...read.doc, draft: left.draft });
        const { problem: still } = await readText(left.draft, session);
        if (latest.current?.draft === left.draft) setProblem(still);
      }
    },
    [session, take, show, countSteps],
  );

  const open = useCallback(async () => {
    const at = ++opens.current;
    saver.current?.drop();
    unsaved.current = null;
    const [opened, now, { who, profile, known }] = await Promise.all([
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
    setOwner(savedForName(who, profile).replace(/^Saved for /, ''));
    await load(opened, at);
  }, [session, load]);

  /** Keep text that does not read for the next time the editor opens. */
  const leave = useCallback(() => {
    const draft = latest.current?.draft;
    if (draft !== undefined) keepUnfinished(session, { saved: saved.current, draft });
  }, [session]);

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
            const mine = unsaved.current !== null || reading.current || !saver.current?.idle;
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
      leave();
    };
  }, [session, open, load, take, leave]);

  // The window closes, or Vosh quits, once the last change has saved.
  useEffect(
    () =>
      pendingWrites.register(async () => {
        const saving = () =>
          reading.current || unsaved.current !== null || saver.current?.idle === false;
        while (saving()) await new Promise((next) => setTimeout(next, 10));
        leave();
      }),
    [leave],
  );

  // Draw the prompt after each change, each prompt of the game, and at
  // the moment you pick. The drawing brings the script as text, which
  // saves. It saves after the editor closes too.
  const script = tree?.script ?? null;
  const drawn = useRef(0);
  // The newest request that has drawn. Under a fast drag each one still
  // shows, and only one an even newer one overtook does not.
  const shown = useRef(0);
  const draw = config?.draw ?? true;
  useEffect(() => {
    if (!script) return;
    const at = ++drawn.current;
    const opened = opens.current;
    promptBlocks({ script, preview: moment, draw: draw ? [] : [GAME_PROMPT] }, session)
      .then((now) => {
        if (opened !== opens.current) return;
        written.current.set(script, now.text);
        if (unsaved.current === script) {
          unsaved.current = null;
          saver.current?.put(now.text);
        }
        if (at < shown.current) return;
        shown.current = at;
        setDrawing(drawingOf(script, now));
        if (now.drawn[0]) setGamePrompt(now.drawn[0].off ? '' : now.drawn[0].ansi);
      })
      .catch((e: unknown) => console.error('[prompt blocks] drawing failed', e));
  }, [script, moment, refresh, draw, session]);

  /** Save a prompt as you typed it, or as the backend writes it once it
   *  has drawn it. */
  const save = ({ script, typed, follows }: StartingDoc) => {
    const design = follows === undefined ? (typed ?? written.current.get(script)) : { follows };
    unsaved.current = design === undefined ? script : null;
    if (design !== undefined) saver.current?.put(design);
  };

  /** Change what is not the design: whether Vosh draws it, where it
   *  shows and what it reads. */
  const change = async (some: Partial<Pick<PromptConfig, 'draw' | 'show' | 'capture'>>) => {
    const now = table.current;
    if (!now) return;
    const next = { ...now, ...some };
    take(next);
    await promptConfigSet(next, { session }).catch((e: unknown) =>
      pushToast({ kind: 'error', message: String(e) }),
    );
  };

  /** Read what you typed. It is your prompt once it reads. */
  const readTyped = (text: string) => {
    const at = ++reads.current;
    reading.current = true;
    readText(text, session)
      .then((read) => {
        const now = latest.current;
        if (at !== reads.current || !now) return;
        reading.current = false;
        setProblem(read.problem);
        if (!read.script) return;
        const script = same(read.script, now.script) ? now.script : read.script;
        show({ script, sel: now.sel, car: now.car, typed: text });
        if (text !== now.typed) save({ script, typed: text });
      })
      .catch((e: unknown) => {
        if (at === reads.current) reading.current = false;
        console.error('[prompt blocks] reading the script failed', e);
      });
  };

  /** Put a whole state in place of the one now, such as an earlier one. */
  const replace = (next: Doc) => {
    show(next);
    save(next);
    const text = next.draft ?? next.typed;
    if (text !== undefined) {
      readTyped(text);
      return;
    }
    reads.current += 1;
    reading.current = false;
    setProblem(null);
  };

  /** Keep the state now for Undo. Changes with one `merge` name in a row
   *  are one step. */
  const keep = (before: Doc, merge: string | null) => {
    if (merge === null || merge !== merging.current) {
      undo.current = [...undo.current, before].slice(-UNDO_DEPTH);
    }
    merging.current = merge;
    redo.current = [];
    countSteps();
  };

  /** Change the prompt. */
  const edit = (fn: (tree: Tree) => Tree, merge?: string) => {
    const before = latest.current;
    if (!before) return;
    const next = fn(before);
    if (next === before) return;
    if (same(next.script, before.script)) {
      show({ ...before, sel: next.sel, car: next.car });
      return;
    }
    keep(before, merge ?? null);
    replace({ script: next.script, sel: next.sel, car: next.car });
  };

  /** Start from another design, which Vosh then draws. */
  const start = (design: StartingDoc) => {
    if (!latest.current || !table.current) return;
    keep(latest.current, null);
    take({ ...table.current, draw: true });
    replace({ ...design, sel: null, car: null });
  };

  /** Take the text of the Script view as you type it. */
  const write = (text: string) => {
    const before = latest.current;
    if (!before) return;
    const now = performance.now();
    if (now - wroteAt.current > WRITING_RUN_MS) merging.current = null;
    wroteAt.current = now;
    keep(before, 'write');
    show({ ...before, sel: null, car: null, draft: text });
    readTyped(text);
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
    // The settings open again only for another block, so they hold still
    // as you step through the changes of one.
    if (!same(next.sel, latest.current.sel)) setPick((n) => n + 1);
    replace(next);
  };

  return {
    tree,
    /** The script as text, or null for the moment before the backend
     *  first writes it. */
    text: tree ? (tree.draft ?? tree.typed ?? written.current.get(tree.script) ?? null) : null,
    write,
    problem,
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
    start,
    change,
    owner,
  };
}

export type BlocksState = ReturnType<typeof useBlocks>;
