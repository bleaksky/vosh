import { bandRuns, type BandEnv, type BandRun } from './bandCells';
import type { Flashes } from './cellFx';
import { groundFx, letterClass, lookStyle, runKeys } from './runLook';
import type { Cell } from './sgrCells';

// Terminal text drawn in the flow of the page, as your vitals text and the
// blocks of the prompt editor are.

/** Runs of one look each, in the colors they draw in. */
export function Runs({
  runs,
  flashes,
}: {
  runs: readonly BandRun[];
  flashes?: Flashes | undefined;
}) {
  const keys = runKeys(runs, flashes);
  return runs.map((run, i) => {
    const ground = groundFx(run, flashes);
    const names = [letterClass(run.look), ground.className].filter(Boolean);
    // The gradient shows through the letters, so the cells of a bar join.
    // A ground or a light behind them needs a color for each instead.
    const through = run.ink && names.length === 0 && !run.look.background;
    return (
      <span
        key={keys[i]}
        className={through ? 'fx-ink' : names.join(' ') || undefined}
        style={{
          ...lookStyle(run.look),
          ...ground.style,
          ...(through && { backgroundImage: run.ink, WebkitTextFillColor: 'transparent' }),
        }}
      >
        {run.ink && !through
          ? run.glyphs.map(({ col, ch, color }) => (
              <span key={col} style={{ color, textDecoration: 'inherit' }}>
                {ch}
              </span>
            ))
          : run.text}
      </span>
    );
  });
}

/** `cells` as runs of one look each, in the colors `env` draws. */
export function TextRuns({
  cells,
  env,
  flashes,
}: {
  cells: Cell[];
  env: BandEnv;
  flashes?: Flashes | undefined;
}) {
  return <Runs runs={bandRuns(cells, env, Number.POSITIVE_INFINITY)} flashes={flashes} />;
}
