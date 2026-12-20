import { useEffect, useState } from 'react';
import { HISTORY_STEP_MS, useHistory, type History } from '../../stores/gmcp/historyStore';
import { areaMask } from '../dither';
import { PaneHeader, PaneMeta } from '../PaneHeader';
import { HISTORY_H, HISTORY_W, fightBands, historyPaths } from './historyView';

// The History pane: your health over the last half hour as a line over
// a dithered area, with each fight shaded behind it in red, so you see
// at a glance where you took your hits and how fast you healed. The
// left edge is half an hour ago and the right edge now. Two faint lines
// mark the thirds the vitals warn at. The chart moves on each five
// seconds, and the store keeps the history while the pane is closed.

export function HistoryPane() {
  const history = useHistory();
  const now = useNow(HISTORY_STEP_MS);
  return <HistoryView history={history} now={now} />;
}

/** Date.now(), fresh every `step` ms. */
function useNow(step: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), step);
    return () => window.clearInterval(id);
  }, [step]);
  return now;
}

/** The pane drawn from a plain history at `now`, so it renders in a
 *  test. */
export function HistoryView({ history, now }: { history: History; now: number }) {
  const paths = historyPaths(history.points, now);
  const bands = fightBands(history.fights, now);
  const fighting = history.fights.at(-1)?.end === null;
  return (
    <>
      <PaneHeader
        meta={
          fighting ? (
            <PaneMeta tone="danger">in a fight</PaneMeta>
          ) : (
            <PaneMeta tone="quiet">30 min</PaneMeta>
          )
        }
      />
      <div className="pane-body history-body">
        {history.points.length === 0 ? (
          <p className="pane-empty">Your health shows here as you play.</p>
        ) : (
          <figure
            className="history-chart"
            aria-label={`Your health over the last half hour, with ${bands.length} ${
              bands.length === 1 ? 'fight' : 'fights'
            }`}
          >
            {bands.map((b) => (
              <span
                key={b.key}
                className="history-fight"
                style={{ left: `${b.left}%`, width: `${b.width}%` }}
                title={`Fight with ${b.name}`}
              />
            ))}
            <span className="history-third is-upper" aria-hidden="true" />
            <span className="history-third is-lower" aria-hidden="true" />
            <span
              className="history-dither"
              style={areaMask(paths.area, HISTORY_W, HISTORY_H)}
              aria-hidden="true"
            />
            <svg
              viewBox={`0 0 ${HISTORY_W} ${HISTORY_H}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path className="history-line" d={paths.line} vectorEffect="non-scaling-stroke" />
            </svg>
            {paths.now && (
              <i
                className="history-now"
                style={{ top: `${(paths.now.y / HISTORY_H) * 100}%` }}
                aria-hidden="true"
              />
            )}
            <span className="history-axis" aria-hidden="true">
              <span>30m</span>
              <span>15m</span>
              <span>now</span>
            </span>
          </figure>
        )}
      </div>
    </>
  );
}
