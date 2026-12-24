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
import type { PromptMoment, PromptBlock, ScriptUnit } from '../../ipc/promptScript';
import { useEscape } from '../../lib/escapeStack';
import { keepFocus, type FocusKeeper } from '../../lib/focusKeeper';
import { scrollWithin } from '../../lib/scrollWithin';
import type { BandEnv } from '../../terminal/bandCells';
import { cx } from '../../ui';
import { dockGap, dockHeight, type CellSize } from '../pinnedDock';
import { PinnedBand } from '../PromptDock';
import { useBandEnv } from '../useBandEnv';
import { KeysField } from './KeysField';
import { useBlockKeys } from './useBlockKeys';
import { BlockSettings } from './BlockSettings';
import { Canvas } from './Canvas';
import { Drawn } from './Drawn';
import type { UnitsFrom } from './drawing';
import { pieceUnit, type Piece } from './edits';
import { sayUnit } from './say';
import { Shelf } from './Shelf';
import { eachUnit, insert, listAt, move } from './tree';
import { useBlockDrag, type Dragged } from './useBlockDrag';
import { useBlocks } from './useBlocks';

// Edit the prompt, over the terminal: the values on the left, your prompt
// in blocks, the settings of the block you pick, and under them the prompt
// as it draws. Every change saves as you make it.

const MOMENTS: readonly (readonly [PromptMoment, string])[] = [
  ['now', 'Now'],
  ['fight', 'In a fight'],
  ['low_health', 'Low health'],
  ['building', 'Building'],
  ['after_login', 'After login'],
  ['lament', 'Lament'],
];

/** The color names of a script on the terminal's palette. Orange is the
 *  one with no slot of its own. */
const INKS = {
  red: 1,
  gold: 3,
  green: 2,
  cyan: 6,
  blue: 4,
  purple: 5,
  gray: 8,
  white: 15,
} as const;
const ORANGE = '#d7875f';

/** A card with less room than this stacks its columns. */
const NARROW_PX = 820;

interface BlocksEditorProps {
  session: number;
  cell: CellSize;
  /** The terminal's face and size. */
  monoFamily: string;
  fontSize: number;
  themeTerminalColors: boolean;
  brightBold: boolean;
  blinkText: boolean;
  renderer: BandEnv['renderer'];
  /** Your profile has no prompt to read yet, which the older card asks
   *  for. */
  onSteps: () => void;
  onDone: () => void;
  onClose: () => void;
}

export function BlocksEditor({
  session,
  cell,
  monoFamily,
  fontSize,
  themeTerminalColors,
  brightBold,
  blinkText,
  renderer,
  onSteps,
  onDone,
  onClose,
}: BlocksEditorProps) {
  const env = useBandEnv(themeTerminalColors, brightBold, renderer);
  const blocks = useBlocks(session, cell.cols, onSteps);
  const { tree, drawing, state, config, moment, select, edit, repick } = blocks;
  const root = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLDivElement | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const find = useRef<HTMLInputElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [naming, setNaming] = useState(false);
  const script = tree?.script ?? null;

  const focus = useCallback(() => field.current?.focus({ preventScroll: true }), []);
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

  // Escape stops naming a part, then lets the block go, then closes. The
  // search for a value has its own.
  const inFind = () => find.current;
  useEscape(true, onClose, inFind);
  useEscape(!!(tree?.sel ?? tree?.car), () => select({ sel: null, car: null }), inFind);
  useEscape(naming, () => setNaming(false), inFind);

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
    Object.entries(INKS).map(([name, slot]) => [`--pb-c-${name}`, env.palette[slot]]),
  );
  const style = {
    '--pb-mono': monoFamily,
    '--pb-fg': env.fg,
    '--pb-c-orange': ORANGE,
    '--pb-dock-gap': `${dockGap(cell.height)}px`,
    ...inks,
  } as CSSProperties;

  const paused = config !== null && !config.draw;
  const prompt = drawing?.prompt;
  const pin = paused ? blocks.gamePrompt : (prompt?.ansi ?? '');

  /** The keys of the blocks from a button too, which keeps Space and
   *  Return, and from the search and the fields none. */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const at = e.target;
    if (at instanceof HTMLInputElement || at instanceof HTMLSelectElement) return;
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
    <div
      ref={root}
      className="pb"
      role="dialog"
      aria-label="Edit the prompt"
      tabIndex={-1}
      style={style}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        if (e.target === e.currentTarget) focus();
      }}
      onMouseUp={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.stopPropagation();
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
      }}
    >
      <div className="pb-term">
        <div ref={card} className={cx('pb-card', narrow && 'is-narrow')}>
          <div className="pb-head">
            <b>Edit the prompt</b>
            <div className="pb-seg" role="group" aria-label="Look at">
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
            {/* The menu comes with PE4, and the script with PE3. */}
            <button type="button" className="pb-btn" aria-label="More" disabled>
              ⋯
            </button>
            <button type="button" className="pb-btn" disabled>
              Script
            </button>
            <button type="button" className="pb-btn is-primary" onClick={onDone}>
              Done
            </button>
          </div>
          {tree && (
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
                note={
                  paused && (
                    <div className="pb-paused">
                      You see the game&apos;s own prompt. Vosh keeps your design.
                      <button type="button" className="pb-btn" onClick={blocks.drawPrompt}>
                        Draw your prompt
                      </button>
                    </div>
                  )
                }
                onPointerDown={drag.onCanvasDown}
              />
              <div className="pb-settings">
                {tree.sel ? (
                  <BlockSettings
                    key={blocks.pick}
                    {...{ tree, drawn, state, from, env, naming, setNaming, edit }}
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
      </div>
      <div
        className="pb-band"
        style={{ minHeight: dockHeight(1, cell.height) - dockGap(cell.height) }}
      >
        <PinnedBand
          state={{
            show: 'pinned',
            capture: true,
            draw: true,
            gameSent: true,
            zone: Math.max(1, prompt?.rows ?? 1),
            promptsOff: false,
          }}
          pin={pin || null}
          spans={paused || !prompt ? [] : prompt.spans}
          cell={cell}
          fontSize={fontSize}
          env={env}
          blinkText={blinkText}
        />
      </div>
      <KeysField field={field} keys={keys} />
      {drag.dragged && (
        <div ref={drag.putGhost} className="pb-lift">
          <Ghost dragged={drag.dragged} list={ghostUnits()} drawn={drawn} env={env} />
        </div>
      )}
    </div>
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
