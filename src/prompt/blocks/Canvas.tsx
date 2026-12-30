import type { PointerEvent, ReactNode, RefObject } from 'react';
import type { PromptBlock, Script, ScriptIf, ScriptUnit } from '../../ipc/promptScript';
import { cx } from '../../ui';
import type { BandEnv } from '../../terminal/bandCells';
import { Drawn } from './Drawn';
import { useEditorWords } from './editorKind';
import { textLook, type TextLook } from './textLook';
import { pathKey, unitKey } from './places';
import { nameOf, sayTest } from './say';
import { arms, samePath, type Path, type Place, type Range } from './tree';

// Your prompt in blocks, one line of blocks for each line of it. A group
// with a test holds the lines that show while the test is true.

interface CanvasProps {
  canvas: RefObject<HTMLDivElement>;
  script: Script;
  sel: Range | null;
  /** Where the blocks you drag land. */
  drop: Place | null;
  /** What each block draws at the moment you look at. */
  drawn: ReadonlyMap<ScriptUnit, PromptBlock>;
  env: BandEnv;
  /** The game does not send the value of this block. */
  notSent: (unit: ScriptUnit) => boolean;
  /** What stands over the blocks while drawing is off. */
  note: ReactNode;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
}

export function Canvas({
  canvas,
  script,
  sel,
  drop,
  drawn,
  env,
  notSent,
  note,
  onPointerDown,
}: CanvasProps) {
  return (
    <div
      ref={canvas}
      className="pb-canvas"
      role="group"
      aria-label={useEditorWords().blocks}
      onPointerDown={onPointerDown}
    >
      {note}
      <Lines list={script.l} path={[]} {...{ sel, drop, drawn, env, notSent }} />
    </div>
  );
}

interface LinesProps {
  list: ScriptUnit[];
  path: Path;
  sel: Range | null;
  drop: Place | null;
  drawn: ReadonlyMap<ScriptUnit, PromptBlock>;
  env: BandEnv;
  notSent: (unit: ScriptUnit) => boolean;
}

function Lines({ list, path, ...rest }: LinesProps) {
  const { sel, drop, drawn, env, notSent } = rest;
  const mine = sel && samePath(sel.path, path) ? sel : null;
  const lands = drop && samePath(drop.path, path) ? drop.i : -1;
  const isPicked = (i: number) => mine !== null && i >= mine.a && i < mine.b;
  const lines: ReactNode[] = [];
  let line: ReactNode[] = [];
  const end = () => {
    lines.push(
      <div key={lines.length} className="pb-line" data-list={pathKey(path)}>
        {line}
      </div>,
    );
    line = [];
  };
  list.forEach((unit, i) => {
    if (i === lands) line.push(<span key="drop" className="pb-drop" />);
    const at = { 'data-unit': unitKey(path, i), 'data-kind': unit.t };
    const picked = isPicked(i) && 'is-picked';
    switch (unit.t) {
      case 'text': {
        const look = textLook(unit.st, drawn.get(unit)?.ansi ?? '', env);
        const gap = !/\S/.test(unit.s) && 'is-gap';
        line.push(
          <span
            key={i}
            className={cx('pb-block is-text', gap, picked, look.className)}
            style={look.style}
            {...at}
          >
            <span>
              <Dotted text={unit.s} letters={look.letters} />
            </span>
          </span>,
        );
        break;
      }
      case 'val': {
        const block = drawn.get(unit);
        line.push(
          <span key={i} className={cx('pb-block', picked)} {...at}>
            <small>
              {nameOf(unit)}
              {notSent(unit) && <NotSentDot />}
            </small>
            <span className={block?.off ? 'pb-off' : undefined}>
              {block?.ansi ? <Drawn ansi={block.ansi} env={env} /> : '–'}
            </span>
          </span>,
        );
        break;
      }
      case 'right':
        line.push(
          <span key={i} className={cx('pb-block is-wide', picked)} {...at}>
            <span>
              <i className="pb-key">⇥</i> right edge
            </span>
          </span>,
        );
        break;
      case 'nl':
        line.push(
          <span
            key={i}
            className={cx('pb-block is-text is-break', picked)}
            title="New line"
            {...at}
          >
            <i className="pb-key">↵</i>
          </span>,
        );
        end();
        break;
      case 'if':
        line.push(
          <Group
            key={i}
            unit={unit}
            path={path}
            i={i}
            picked={isPicked(i)}
            arm={drawn.get(unit)?.arm}
            {...rest}
          />,
        );
        break;
      // A note is part of the script, and shows there.
      case 'note':
        break;
    }
  });
  if (lands === list.length) line.push(<span key="drop" className="pb-drop" />);
  if (line.length === 0 && list.length === 0) {
    line.push(
      <span key="void" className="pb-void">
        Drop a value here
      </span>,
    );
  }
  if (line.length > 0) end();
  return <>{lines}</>;
}

/** The yellow dot of a value the game does not send. */
function NotSentDot() {
  return <i className="pb-warn dot is-warn" role="img" aria-label="Not sent" />;
}

/** Spaces as faint dots, so you see each one. */
function Dotted({ text, letters }: { text: string; letters: TextLook['letters'] }) {
  if (letters) {
    return [...text].map((ch, i) => (
      <span key={i} className={ch === ' ' ? 'pb-dot' : undefined} style={{ color: letters[i] }}>
        {ch === ' ' ? '·' : ch}
      </span>
    ));
  }
  return (
    <>
      {text.split(/( )/).map((part, i) =>
        part === ' ' ? (
          <span key={i} className="pb-dot">
            ·
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

interface GroupProps extends Omit<LinesProps, 'list'> {
  unit: ScriptIf;
  i: number;
  picked: boolean;
  /** The arm that shows at this moment. */
  arm: number | undefined;
}

function Group({ unit, path, i, picked, arm, ...rest }: GroupProps) {
  const lists = arms(unit);
  const big = lists.some((list) => list.some((inner) => inner.t === 'nl' || inner.t === 'if'));
  const key = unitKey(path, i);
  return (
    <div
      className={cx('pb-group', big && 'is-big', picked && 'is-picked')}
      data-unit={key}
      data-kind="if"
    >
      {lists.map((list, k) => (
        <div key={k}>
          <div className="pb-group-head" data-head={key} data-arm={k}>
            <i className={cx('pb-live', k === arm && 'is-on')} />
            {k < unit.arms.length ? (
              <>
                {k ? 'Or when' : 'When'} <b>{sayTest(unit.arms[k].c)}</b>
              </>
            ) : (
              <b>If not</b>
            )}
          </div>
          <Lines list={list} path={[...path, [i, k]]} {...rest} />
        </div>
      ))}
    </div>
  );
}
