import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { BandEnv } from '../terminal/bandCells';
import { parseSgrCells, shownColumns, type Cell } from '../terminal/sgrCells';
import { promptRender, type PromptPreviewName, type PromptSpan } from '../ipc/promptDesign';
import { CellLine, type CellMark } from './PromptCells';

// Your prompt as it draws, in the prompt card under the editor, in the
// preview the card's foot picks, each value with nothing to show drawn
// as its name. The parts the editor selects carry the selection token,
// and a click on a part selects it in the editor.

interface PromptPreviewLinesProps {
  template: string;
  preview: PromptPreviewName;
  session: number;
  env: BandEnv;
  cellW: number;
  /** Counts each change of a live value, so the preview draws again. */
  refresh: number;
  /** The first and last piece the editor selects. */
  picked: [number, number] | null;
  onPick: (piece: number) => void;
}

interface Drawn {
  rows: Cell[][];
  spans: PromptSpan[];
}

export function PromptPreviewLines({
  template,
  preview,
  session,
  env,
  cellW,
  refresh,
  picked,
  onPick,
}: PromptPreviewLinesProps) {
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  useEffect(() => {
    let alive = true;
    promptRender(
      { template, preview: preview === 'now' ? null : preview, placeholders: true },
      session,
    )
      .then((r) => {
        if (!alive) return;
        const rows = parseSgrCells(r.ansi);
        while (rows.length > 0 && shownColumns(rows[rows.length - 1]) === 0) rows.pop();
        setDrawn({ rows, spans: r.spans });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [template, preview, session, refresh]);

  if (!drawn || drawn.rows.length === 0) return null;

  const marksOn = (row: number): CellMark[] =>
    picked === null
      ? []
      : drawn.spans
          .filter((s) => s.row === row && s.piece >= picked[0] && s.piece <= picked[1])
          .map((s) => ({ from: s.col, to: s.col + s.width, warn: false }));

  const click = (row: number) => (e: ReactMouseEvent<HTMLDivElement>) => {
    const left = e.currentTarget.getBoundingClientRect().left;
    const col = Math.floor((e.clientX - left) / cellW);
    const span = drawn.spans.find((s) => s.row === row && col >= s.col && col < s.col + s.width);
    if (span) onPick(span.piece);
  };

  return (
    <div className="pc-live">
      <span className="pc-live-label">Preview</span>
      <div className="pc-live-lines" style={{ background: env.bg }}>
        {drawn.rows.map((cells, row) => (
          <div key={row} className="pc-live-row" onMouseDown={click(row)}>
            <CellLine cells={cells} env={env} cellW={cellW} marks={marksOn(row)} />
          </div>
        ))}
      </div>
    </div>
  );
}
