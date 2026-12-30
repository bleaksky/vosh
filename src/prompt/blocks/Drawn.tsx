import { Fragment, memo, useMemo } from 'react';
import { bandRuns, type BandEnv } from '../../terminal/bandCells';
import { parseSgrCells } from '../../terminal/sgrCells';
import { Runs } from '../../terminal/TextRuns';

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
