import { useMemo, type CSSProperties } from 'react';
import type { PieceCell } from '../../panel/vitalsTextFit';
import { TextRuns } from '../../panel/VitalsText';
import type { BandEnv } from '../../terminal/bandCells';
import { cx } from '../../ui';
import type { Drawing } from './drawing';
import { vitalsRows, type VitalsRow } from './vitalsRows';

// Your vitals text at the top of its editor, as wide as your panel, so a
// line ends here where it ends there. With the panel off it is the one
// line of the status line. A click on a part of it picks its block.

/** Where your vitals text shows in the game. */
export interface VitalsPlaceView {
  /** The characters your panel holds across, or null while your vitals
   *  sit in the status line. */
  cols: number | null;
  /** The face the panel draws your text in. */
  family: string;
  /** What your vitals show as in place of the text, such as `as gauges`,
   *  or null while the text shows. */
  hiddenBy: string | null;
  /** Show the text in the game again. */
  onShow: () => void;
}

interface PicksProps {
  /** The place of each unit, by its count. */
  keys: readonly string[];
  /** The units you picked, by their count. */
  picked: ReadonlySet<number>;
  onPick: (piece: number) => void;
}

interface VitalsPreviewProps extends PicksProps {
  drawing: Drawing | null;
  view: VitalsPlaceView;
  env: BandEnv;
}

export function VitalsPreview({ drawing, view, env, ...picks }: VitalsPreviewProps) {
  const { cols, family } = view;
  const drawn = useMemo(() => drawing && vitalsRows(drawing, cols), [drawing, cols]);
  const style = {
    '--pb-rows': drawn?.most ?? 1,
    fontFamily: family,
    color: env.fg,
    ...(cols === null ? {} : { width: `calc(${cols}ch + 32px)` }),
  } as CSSProperties;
  return (
    <div className={cx('pb-see is-vitals', cols === null && 'is-line')}>
      <div className="pb-vitals" style={style}>
        {drawn?.rows.length === 0 && (
          <span className="pb-see-none">Your text shows nothing here.</span>
        )}
        {drawn && <VitalsRowsView rows={drawn.rows} env={env} picks={picks} />}
      </div>
      {cols !== null && (
        <div className="pb-see-as">
          <p>{`As your panel draws it, ${cols} characters wide.`}</p>
          {drawn?.wraps && (
            <p>One line is too long for your panel, so it goes on to the next line.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** The rows of a vitals text, with its parts to click when `picks` says
 *  what each does. */
export function VitalsRowsView({
  rows,
  env,
  picks,
}: {
  rows: readonly VitalsRow[];
  env: BandEnv;
  picks?: PicksProps;
}) {
  const side = (cells: PieceCell[]) =>
    picks ? <Parts cells={cells} env={env} {...picks} /> : <TextRuns cells={cells} env={env} />;
  return rows.map(({ left, right }, i) => (
    <div key={i} className="pb-vitals-row">
      {left.map((cells, n) => (
        <span key={n} className="pb-vitals-left">
          {side(cells)}
        </span>
      ))}
      {right && <span className="pb-vitals-right">{side(right)}</span>}
    </div>
  ));
}

function Parts({
  cells,
  env,
  keys,
  picked,
  onPick,
}: { cells: PieceCell[]; env: BandEnv } & PicksProps) {
  const parts: { piece: number | undefined; cells: PieceCell[] }[] = [];
  for (const cell of cells) {
    const last = parts[parts.length - 1];
    if (last && last.piece === cell.piece) last.cells.push(cell);
    else parts.push({ piece: cell.piece, cells: [cell] });
  }
  return parts.map(({ piece, cells: own }, i) => {
    const key = piece === undefined ? undefined : keys[piece];
    if (piece === undefined || !key) return <TextRuns key={i} cells={own} env={env} />;
    return (
      <span
        key={i}
        className={cx(
          'pb-vitals-part',
          picked.has(piece) && 'is-on',
          own.every((cell) => !cell.ch.trim()) && 'is-blank',
        )}
        data-piece={key}
        onClick={() => onPick(piece)}
      >
        <TextRuns cells={own} env={env} />
      </span>
    );
  });
}
