import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { PromptState } from '../../ipc/prompt';
import type { Script } from '../../ipc/promptScript';
import { scrollWithin } from '../../lib/scrollWithin';
import { cx } from '../../ui';
import type { BandEnv } from '../../terminal/bandCells';
import { Drawn } from './Drawn';
import { useUnitsDrawn, type UnitsFrom } from './drawing';
import { ownBlocks, sampleUnit, valueUnit, type Piece } from './edits';
import { commandToSend } from './notSent';
import { firstName, grouped, valueList, type ValueInfo } from './values';

// The values on the left, each with what it draws now. A click adds one
// after the block you picked, and a drag puts it where you drop it.

interface ShelfProps {
  script: Script;
  state: PromptState | null;
  from: UnitsFrom;
  env: BandEnv;
  find: RefObject<HTMLInputElement>;
  onAdd: (piece: Piece) => void;
  onDown: (piece: Piece, sample: ReactNode, e: PointerEvent<HTMLElement>) => void;
  /** Escape in the search, with nothing in it. */
  onLeave: () => void;
}

const LAYOUT: readonly { piece: Piece; label: string; sample: ReactNode }[] = [
  { piece: 'line', label: 'New line', sample: <i className="pb-key">↵</i> },
  { piece: 'right', label: 'Right edge', sample: <i className="pb-key">⇥</i> },
  { piece: 'group', label: 'A group with a test', sample: 'if … otherwise' },
];

export function Shelf({ script, state, from, env, find, onAdd, onDown, onLeave }: ShelfProps) {
  const [typed, setTyped] = useState('');
  const [on, setOn] = useState(0);
  const list = useRef<HTMLDivElement | null>(null);
  const values = useMemo(() => valueList(state), [state]);
  const own = ownBlocks(script).filter(({ inputs }) => inputs.length === 0);
  const units = [...values.map(sampleUnit), ...own.map(({ name }) => valueUnit(name))];
  const drawn = useUnitsDrawn(units, from);

  const query = typed.toLowerCase().trim();
  const hits = (info: ValueInfo) =>
    `${info.label} ${info.name} ${info.group}`.toLowerCase().includes(query);
  const mine = own.filter(({ name }) => name.includes(query));
  const groups = grouped(values.filter(hits));
  const layout = LAYOUT.filter(({ label }) => label.toLowerCase().includes(query));
  const pieces: Piece[] = [
    ...mine.map(({ name }) => ({ value: name })),
    ...groups.flatMap(([, members]) => members.map((info) => ({ value: firstName(info) }))),
    ...layout.map(({ piece }) => piece),
  ];
  const last = pieces.length - 1;
  const marked = Math.min(on, last);

  useEffect(() => {
    scrollWithin(list.current?.querySelector('.is-on'), { block: 'nearest' });
  }, [marked, query]);

  let count = 0;
  const row = (label: string, piece: Piece, sample: ReactNode) => {
    const at = count++;
    return (
      <button
        key={typeof piece === 'string' ? piece : piece.value}
        type="button"
        className={cx('pb-value', at === marked && query !== '' && 'is-on')}
        onPointerDown={(e) => onDown(piece, sample, e)}
        onClick={() => add(piece)}
      >
        <span>{label}</span>
        <samp>{sample}</samp>
      </button>
    );
  };
  const sampled = (info: ValueInfo) => {
    if (commandToSend(info.name, state)) return <span className="pb-dim">not sent</span>;
    const { ansi } = drawn(sampleUnit(info));
    return ansi ? <Drawn ansi={ansi} env={env} /> : <span className="pb-dim">no value</span>;
  };
  const add = (piece: Piece) => {
    setTyped('');
    setOn(0);
    onAdd(piece);
  };

  return (
    <div className="pb-shelf">
      <input
        ref={find}
        className="pb-input pb-find"
        placeholder="Find a value"
        aria-label="Find a value"
        spellCheck={false}
        autoComplete="off"
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setOn(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (pieces[marked]) add(pieces[marked]);
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOn(Math.max(0, Math.min(last, marked + (e.key === 'ArrowDown' ? 1 : -1))));
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setOn(0);
            if (typed) setTyped('');
            else onLeave();
          }
        }}
      />
      <div ref={list} className="pb-values">
        {mine.length > 0 && <h4>Your blocks</h4>}
        {mine.map(({ name }) =>
          row(name, { value: name }, <Drawn ansi={drawn(valueUnit(name)).ansi} env={env} />),
        )}
        {groups.map(([group, members]) => (
          <div key={group}>
            <h4>{group}</h4>
            {members.map((info) => row(info.label, { value: firstName(info) }, sampled(info)))}
          </div>
        ))}
        {layout.length > 0 && <h4>Layout</h4>}
        {layout.map(({ piece, label, sample }) => row(label, piece, sample))}
        {pieces.length === 0 && <p className="pb-void">No value matches {typed.trim()}.</p>}
      </div>
    </div>
  );
}
