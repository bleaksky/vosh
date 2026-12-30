import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import type { PromptSpan } from '../../ipc/promptDesign';
import type { PromptMoment, PromptBlock, ScriptUnit } from '../../ipc/promptScript';
import { useTauriEvent } from '../../ipc/useTauriEvent';
import { subscribePromptWindowScript } from '../../ipc/windows';
import { useEscape } from '../../lib/escapeStack';
import { keepFocus, type FocusKeeper } from '../../lib/focusKeeper';
import { scrollWithin } from '../../lib/scrollWithin';
import type { BandEnv } from '../../terminal/bandCells';
import { cx } from '../../ui';
import type { StepView } from '../cardRules';
import { keepEditorView, lastEditorView, type EditorView } from '../promptWindowLink';
import { useBandEnv } from '../useBandEnv';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { KeysField } from './KeysField';
import { MoreMenu } from './MoreMenu';
import { commandOf } from './notSent';
import { useBlockKeys } from './useBlockKeys';
import { BlockSettings } from './BlockSettings';
import { Canvas } from './Canvas';
import { Drawn } from './Drawn';
import type { Desk } from './desks';
import type { UnitsFrom } from './drawing';
import { EditorKindProvider, useEditorWords } from './editorKind';
import { pieceUnit, type Piece } from './edits';
import { ORANGE, usedInks, type InkSide } from './inks';
import { unitOf } from './places';
import { Preview } from './Preview';
import { piecesOf } from './previewText';
import { sayUnit } from './say';
import { ScriptView } from './ScriptView';
import { PALETTE } from './scriptWords';
import { Shelf } from './Shelf';
import { eachUnit, hasPageLook, insert, listAt, move } from './tree';
import { useBlockDrag, type Dragged } from './useBlockDrag';
import { useBlocks } from './useBlocks';
import { useNear } from './useNear';
import { VitalsPreview, type VitalsPlaceView } from './VitalsPreview';
import { LINE_COLS } from '../../panel/vitalsTextFit';

// The body of the Edit the prompt window (../PromptWindow.tsx) and of
// Edit your vitals text (../VitalsTextWindow.tsx): the prompt as it
// draws at the top, and under it the values, your prompt in blocks and
// the settings of the block you pick. Every change saves as you make it.

const MOMENTS: readonly (readonly [PromptMoment, string])[] = [
  ['now', 'Now'],
  ['fight', 'In a fight'],
  ['low_health', 'Low health'],
  ['building', 'Building'],
  ['after_login', 'After login'],
  ['lament', 'Lament'],
];

const NO_SPANS: readonly PromptSpan[] = [];

/** A window with less room than this stacks the columns. */
const NARROW_PX = 820;

export interface BlocksEditorProps {
  /** What it edits. */
  desk: Desk;
  /** Where your vitals text shows, or null for your prompt. */
  vitals?: VitalsPlaceView | null;
  session: number;
  /** The width of a character at the card's size. */
  cellWidth: number;
  /** The terminal's face. */
  monoFamily: string;
  themeTerminalColors: boolean;
  brightBold: boolean;
  blinkText: boolean;
  renderer: BandEnv['renderer'];
  /** Hand over to the older card, for the step `view` or for the first
   *  one your prompt still needs. */
  onSteps: (view?: StepView) => void;
  onDone: () => void;
}

export function BlocksEditor(props: BlocksEditorProps) {
  return (
    <EditorKindProvider value={props.desk.kind}>
      <Editor {...props} />
    </EditorKindProvider>
  );
}

function Editor({
  desk,
  vitals = null,
  session,
  cellWidth,
  monoFamily,
  themeTerminalColors,
  brightBold,
  blinkText,
  renderer,
  onSteps,
  onDone,
}: BlocksEditorProps) {
  const env = useBandEnv(themeTerminalColors, brightBold, renderer);
  const words = useEditorWords();
  const cols = vitals && (vitals.cols ?? LINE_COLS);
  const blocks = useBlocks(session, onSteps, desk, cols);
  const { tree, drawing, state, config, moment, select, edit, repick } = blocks;
  const root = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLDivElement | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const find = useRef<HTMLInputElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [naming, setNaming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [wheel, setWheel] = useState<InkSide | null>(null);
  const [view, setView] = useState<EditorView>(() => lastEditorView(desk.kind));
  const inScript = view === 'script';
  const script = tree?.script ?? null;
  // The text stays for the moment before the backend writes the next one,
  // so the field keeps its focus.
  const text = useRef<string | null>(null);
  text.current = blocks.text ?? text.current;

  // The field of the view you are in: the script, or the hidden one that
  // takes your keys for the blocks.
  const focus = useCallback(() => field.current?.focus({ preventScroll: true }), []);
  // Edit the prompt as text… asks for the script while the window is open.
  useTauriEvent(subscribePromptWindowScript, () => {
    if (desk.kind === 'prompt') setView('script');
  });
  const shown = tree !== null && (!inScript || text.current !== null);
  useEffect(() => {
    keepEditorView(desk.kind, view);
    if (shown) focus();
  }, [desk, view, shown, focus]);
  const showPick = useRef(false);
  const reveal = () => {
    showPick.current = true;
  };
  const keys = useBlockKeys({
    blocks,
    session,
    onFind: () => find.current?.focus({ preventScroll: true }),
    reveal,
  });

  const pickOther = (next: Parameters<typeof select>[0]) => {
    setNaming(false);
    select(next);
  };
  const add = (piece: Piece, at?: Parameters<typeof insert>[2]) => {
    setNaming(false);
    edit((t) => insert(t, [pieceUnit(piece)], at));
    repick();
    reveal();
    focus();
  };
  const drag = useBlockDrag({
    tree,
    canvas,
    select: pickOther,
    focus,
    onMove: (from, to) => edit((t) => move(t, from, to)),
    onDrop: add,
  });

  useNear(root, drag.dragged !== null);
  // The parts of the prompt you picked. A change marks them once its
  // drawing comes, since a piece names a unit of the script it drew.
  const marked = useRef<ReadonlySet<number>>(new Set());
  marked.current = useMemo(
    () =>
      tree && drawing?.script === tree.script ? piecesOf(tree.script, tree.sel) : marked.current,
    [tree, drawing],
  );
  const pickPiece = (piece: number) => {
    if (!drawing || drawing.script !== script) return;
    const { path, i } = unitOf(drawing.keys[piece]);
    pickOther({ sel: { path, a: i, b: i + 1 }, car: null });
    setView('blocks');
    reveal();
    focus();
  };

  // Escape stops naming a block, then lets the block go. The search for a
  // value has its own.
  const inFind = () => find.current;
  useEscape(
    !inScript && !!(tree?.sel ?? tree?.car),
    () => select({ sel: null, car: null }),
    inFind,
  );
  useEscape(!inScript && naming, () => setNaming(false), inFind);

  const drawn = useMemo(() => {
    const all = new Map<ScriptUnit, PromptBlock>();
    if (script && drawing) {
      eachUnit(script, (unit, _path, _i, count) => all.set(unit, drawing.of(unit, count)));
    }
    return all;
  }, [script, drawing]);

  // The keys go to the blocks as the editor opens, and come back when the
  // control that had them goes away.
  const keeper = useRef<FocusKeeper | null>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const kept = keepFocus(el);
    keeper.current = kept;
    focus();
    return () => {
      kept.stop();
      keeper.current = null;
    };
  }, [focus]);
  useLayoutEffect(() => {
    keeper.current?.check();
    const at = canvas.current?.querySelector('.is-picked');
    // What you type goes in here, so the accent menu opens here.
    const to = (at ?? canvas.current)?.getBoundingClientRect();
    if (field.current && to) {
      field.current.style.left = `${to.left}px`;
      field.current.style.top = `${to.top}px`;
    }
    if (!showPick.current) return;
    showPick.current = false;
    scrollWithin(at, { block: 'nearest' });
  }, [tree, narrow]);

  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const measure = () => setNarrow(el.clientWidth < NARROW_PX);
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const forsaken = (state?.forsaken ?? false) || config?.capture.kind === 'aabahran';
  const from: UnitsFrom = {
    session,
    defs: script?.defs,
    moment,
    refresh: blocks.refresh,
  };
  const inks = Object.fromEntries(
    Object.entries(PALETTE).map(([name, slot]) => [`--pb-c-${name}`, env.palette[slot]]),
  );
  const style = {
    '--pb-mono': monoFamily,
    '--pb-fg': env.fg,
    '--pb-c-orange': ORANGE,
    ...inks,
  } as CSSProperties;

  const paused = config !== null && !config.draw;
  const used = useMemo(() => (script ? usedInks(script) : []), [script]);
  const pageLook = useMemo(() => script !== null && hasPageLook(script), [script]);

  /** The keys of the blocks from a button too, which keeps Space and
   *  Return, and from the search and the fields none. */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const at = e.target;
    if (at instanceof HTMLInputElement || at instanceof HTMLSelectElement) return;
    // Find takes you to the search for a value, as in the other windows.
    if (!inScript && (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      find.current?.focus({ preventScroll: true });
      return;
    }
    if (inScript) {
      if (at === field.current || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      if (e.shiftKey) blocks.redo();
      else blocks.undo();
      return;
    }
    const onButton = at instanceof HTMLButtonElement;
    if (onButton && (e.key === 'Enter' || e.key === ' ')) return;
    if (keys.press(e)) {
      e.preventDefault();
      return;
    }
    if (onButton && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      focus();
      keys.typed(e.key);
    }
  };

  return (
    <>
      <div
        ref={root}
        className="pb"
        role="group"
        aria-label={words.edit}
        tabIndex={-1}
        style={style}
        onKeyDown={onKeyDown}
        onFocus={(e) => {
          if (e.target === e.currentTarget) focus();
        }}
        onContextMenu={(e) => {
          const at = e.target;
          if (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) return;
          e.preventDefault();
        }}
      >
        <div ref={card} className={cx('pb-card', narrow && 'is-narrow')}>
          <div className="pb-head">
            <div className="pb-seg" role="group" aria-label="When">
              {MOMENTS.filter(([id]) => forsaken || id !== 'lament').map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={moment === id}
                  onClick={() => blocks.setMoment(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="pb-space" />
            <button
              type="button"
              className="pb-btn is-quiet"
              disabled={!blocks.canUndo}
              onClick={blocks.undo}
            >
              Undo
            </button>
            <button
              type="button"
              className="pb-btn is-quiet"
              disabled={!blocks.canRedo}
              onClick={blocks.redo}
            >
              Redo
            </button>
            <MoreMenu
              {...{ blocks, desk, vitals, session, forsaken, env, monoFamily, onSteps }}
              onRemove={() => setRemoving(true)}
              onStart={focus}
            />
            <button
              type="button"
              className={cx('pb-btn', inScript && 'is-on')}
              aria-pressed={inScript}
              onClick={() => setView(inScript ? 'blocks' : 'script')}
            >
              Script
            </button>
            <button type="button" className="pb-btn is-primary" onClick={onDone}>
              Done
            </button>
          </div>
          {vitals ? (
            <VitalsPreview
              drawing={drawing}
              view={vitals}
              env={env}
              keys={drawing?.keys ?? []}
              picked={marked.current}
              onPick={pickPiece}
            />
          ) : (
            <Preview
              ansi={paused ? blocks.gamePrompt || null : (drawing?.prompt.ansi ?? null)}
              spans={paused || !drawing ? NO_SPANS : drawing.prompt.spans}
              mostRows={drawing?.mostRows ?? 1}
              gameCols={paused || !drawing ? null : drawing.gameCols}
              onBand={config?.show !== 'text'}
              needsPin={!paused && !!config && config.show !== 'pinned' && pageLook}
              keys={drawing?.keys ?? []}
              picked={marked.current}
              onPick={pickPiece}
              {...{ cellWidth, env, blinkText }}
            />
          )}
          {inScript && text.current !== null && (
            <ScriptView {...{ blocks, state, from, env, field }} text={text.current} />
          )}
          {tree && !inScript && (
            <div className="pb-body">
              <Shelf
                script={tree.script}
                state={state}
                from={from}
                env={env}
                find={find}
                onAdd={(piece) => {
                  if (!drag.justDropped()) add(piece);
                }}
                onDown={drag.onValueDown}
                onLeave={focus}
              />
              <Canvas
                canvas={canvas}
                script={tree.script}
                sel={tree.sel}
                drop={drag.drop}
                drawn={drawn}
                env={env}
                notSent={(unit) => commandOf(unit, state) !== null}
                note={
                  <>
                    {paused && (
                      <div className="pb-paused">
                        You see the game&apos;s own prompt. Vosh keeps your design.
                        <button
                          type="button"
                          className="pb-btn"
                          onClick={() => void blocks.change({ draw: true })}
                        >
                          Draw your prompt
                        </button>
                      </div>
                    )}
                    {vitals?.notice && (
                      <div className="pb-paused">
                        {vitals.notice.says}
                        <button
                          type="button"
                          className="pb-btn"
                          onClick={() => {
                            vitals.notice?.onPress().catch((e: unknown) => {
                              console.error('[vitals text] showing your vitals failed', e);
                            });
                          }}
                        >
                          {vitals.notice.button}
                        </button>
                      </div>
                    )}
                  </>
                }
                onPointerDown={drag.onCanvasDown}
              />
              <div className="pb-settings">
                {tree.sel ? (
                  <BlockSettings
                    key={blocks.pick}
                    {...{ tree, drawn, state, from, env, naming, setNaming, edit }}
                    inks={{ env, used, wheel, setWheel }}
                  />
                ) : (
                  <p className="pb-void">
                    Click a block to change it. Drag a value from the list to a line.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
        {!inScript && <KeysField field={field} keys={keys} />}
        {drag.dragged && (
          <div ref={drag.putGhost} className="pb-lift">
            <Ghost dragged={drag.dragged} list={ghostUnits()} drawn={drawn} env={env} />
          </div>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          title="Remove your game's prompt?"
          body={`Vosh no longer reads your prompt for ${blocks.owner}, and the game's own prompt shows again. Vosh keeps your design.`}
          confirmLabel="Remove"
          onConfirm={() => {
            void blocks.change({ capture: { kind: 'none' } }).then(() => onSteps());
          }}
          onCancel={() => setRemoving(false)}
        />
      )}
    </>
  );

  function ghostUnits(): ScriptUnit[] {
    if (!tree || !drag.dragged || !('blocks' in drag.dragged)) return [];
    const { path, a, b } = drag.dragged.blocks;
    return listAt(tree.script, path)?.slice(a, b) ?? [];
  }
}

/** What you drag, as it reads. */
function Ghost({
  dragged,
  list,
  drawn,
  env,
}: {
  dragged: Dragged;
  list: ScriptUnit[];
  drawn: ReadonlyMap<ScriptUnit, PromptBlock>;
  env: BandEnv;
}) {
  if ('piece' in dragged) return <>{dragged.sample}</>;
  return (
    <>
      {list.map((unit, i) =>
        unit.t === 'val' ? (
          <Drawn key={i} ansi={drawn.get(unit)?.ansi ?? ''} env={env} />
        ) : (
          sayUnit(unit)
        ),
      )}
    </>
  );
}
