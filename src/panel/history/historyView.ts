import {
  HISTORY_SPAN_MS,
  HISTORY_STEP_MS,
  type HistoryFight,
  type HistoryPoint,
} from '../../stores/gmcp/historyStore';

// The History chart in numbers, kept pure for the unit tests. The chart
// is a box 1000 wide and 100 high that stretches to the pane. The left
// edge is half an hour ago and the right edge now. Health runs from 0 at
// the foot to 100 at the top. A gap of more than two minutes with no
// health, as after a disconnect, breaks the line. A shorter one holds
// the last health, since the game sends vitals only when they move.

export const HISTORY_W = 1000;
export const HISTORY_H = 100;
/** The longest quiet the line holds across. */
export const HISTORY_GAP_MS = 2 * 60 * 1000;

const round = (n: number) => Math.round(n * 10) / 10;

/** Where `at` falls across the chart, from 0 to HISTORY_W. */
export function historyX(at: number, now: number): number {
  return Math.min(
    HISTORY_W,
    Math.max(0, ((at - (now - HISTORY_SPAN_MS)) / HISTORY_SPAN_MS) * HISTORY_W),
  );
}

export interface HistoryPaths {
  /** The health line, one subpath for each unbroken stretch. */
  line: string;
  /** The area under it, closed at the foot. */
  area: string;
  /** Where the line ends while it reaches now, for the dot. */
  now: { x: number; y: number } | null;
}

/** The line and area of `points` as the chart draws them at `now`. */
export function historyPaths(points: readonly HistoryPoint[], now: number): HistoryPaths {
  const runs: [number, number][][] = [];
  let run: [number, number][] = [];
  let lastAt = -Infinity;
  for (const p of points) {
    const at = p.at + HISTORY_STEP_MS / 2;
    if (at - lastAt > HISTORY_GAP_MS && run.length > 0) {
      runs.push(run);
      run = [];
    }
    run.push([round(historyX(at, now)), HISTORY_H - p.hp]);
    lastAt = at;
  }
  const reaches = run.length > 0 && now - lastAt <= HISTORY_GAP_MS;
  if (reaches) run.push([HISTORY_W, run[run.length - 1][1]]);
  if (run.length > 0) runs.push(run);
  const line = runs
    .map((r) => (r.length === 1 ? [r[0], [r[0][0] + 1, r[0][1]] as [number, number]] : r))
    .map((r) => `M${r.map(([x, y]) => `${x} ${y}`).join(' L')}`)
    .join(' ');
  const area = runs
    .map(
      (r) =>
        `M${r[0][0]} ${HISTORY_H} L${r.map(([x, y]) => `${x} ${y}`).join(' L')} L${r[r.length - 1][0]} ${HISTORY_H} Z`,
    )
    .join(' ');
  const end = run[run.length - 1];
  return { line, area, now: reaches && end ? { x: end[0], y: end[1] } : null };
}

/** Each fight in view as a share of the chart's width, from its left
 *  edge, in percent. */
export function fightBands(
  fights: readonly HistoryFight[],
  now: number,
): { key: string; name: string; left: number; width: number }[] {
  return fights.flatMap((f) => {
    const left = historyX(f.start, now);
    const right = historyX(f.end ?? now, now);
    if (right <= 0 || right - left <= 0) return [];
    const pct = (x: number) => round((x / HISTORY_W) * 100);
    return [
      { key: `${f.start}`, name: f.name, left: pct(left), width: Math.max(0.3, pct(right - left)) },
    ];
  });
}
