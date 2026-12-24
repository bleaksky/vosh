import { Fragment, memo, useMemo } from 'react';
import { bandRuns, type BandEnv } from '../../terminal/bandCells';
import { parseSgrCells } from '../../terminal/sgrCells';
import { lookStyle } from './textLook';

// What the backend drew for a block, as text on the page in the colors
// and the font of the terminal.

export const Drawn = memo(function Drawn({ ansi, env }: { ansi: string; env: BandEnv }) {
  const rows = useMemo(
    () => parseSgrCells(ansi).map((row) => bandRuns(row, env, Number.POSITIVE_INFINITY)),
    [ansi, env],
  );
  return (
    <>
      {rows.map((runs, r) => (
        <Fragment key={r}>
          {r > 0 && ' '}
          {runs.map((run) => (
            <span key={run.col} style={lookStyle(run.look)}>
              {run.text}
            </span>
          ))}
        </Fragment>
      ))}
    </>
  );
});
