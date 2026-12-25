import { Fragment, memo, useMemo } from 'react';
import { bandRuns, type BandEnv, type BandRun } from '../../terminal/bandCells';
import { parseSgrCells } from '../../terminal/sgrCells';
import { lookStyle } from './textLook';

// What the backend drew, as text on the page in the colors and the font
// of the terminal.

interface DrawnProps {
  ansi: string;
  env: BandEnv;
}

const useRows = (ansi: string, env: BandEnv) =>
  useMemo(
    () => parseSgrCells(ansi).map((row) => bandRuns(row, env, Number.POSITIVE_INFINITY)),
    [ansi, env],
  );

const Runs = ({ runs }: { runs: readonly BandRun[] }) =>
  runs.map((run) => (
    <span key={run.col} style={lookStyle(run.look)}>
      {run.text}
    </span>
  ));

/** A block, in one line. */
export const Drawn = memo(function Drawn({ ansi, env }: DrawnProps) {
  return useRows(ansi, env).map((runs, r) => (
    <Fragment key={r}>
      {r > 0 && ' '}
      <Runs runs={runs} />
    </Fragment>
  ));
});

/** A prompt, line by line. */
export const DrawnLines = memo(function DrawnLines({ ansi, env }: DrawnProps) {
  return useRows(ansi, env).map((runs, r) => (
    <div key={r} className="pb-drawn-line">
      <Runs runs={runs} />
    </div>
  ));
});
