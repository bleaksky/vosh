import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { DrawnOpponent, DrawnVitals, MarkRows, type DrawnVitalsProps } from './VitalsDrawn';
import { hitFill, type HitView } from './vitalsHit';
import { dashMarks, DASHES, FOE_DASHES, tickCount, tickMarks } from './vitalsTicksFit';

// Ticks and Dashes, two looks in the family of rows with a mark. Each
// vital writes its label and value on one line and draws its mark
// under them. Ticks stand 2 px wide and 2 px apart across the footer,
// brighter toward your value, taller at each quarter, and tallest at
// your value with a glow. Dashes are 18 segments, and the last lit one
// fills part of the way and glows. With Show each hit on, the part a
// hit took stays pale until the drain starts. Your opponent's mark runs
// the footer under its name (vitalsTicksFit.ts).

export function VitalsTicks({
  rows,
  waiting,
  combat,
  place,
  inks,
  hits,
  kind,
}: DrawnVitalsProps & { kind: 'ticks' | 'dashes' }) {
  const Mark = kind === 'ticks' ? TickBar : DashBar;
  const foe = combat && (
    <DrawnOpponent
      combat={combat}
      rows={rows}
      waiting={waiting}
      place={place}
      under={(health) => <Mark pct={health.pct} hit={hits.foe} foe />}
    />
  );
  return (
    <DrawnVitals kind={kind} waiting={waiting} place={place} foe={foe}>
      <MarkRows
        kind={kind}
        under
        rows={rows}
        inks={inks}
        mark={(row) => <Mark pct={row.pct} hit={hits[row.key]} />}
      />
    </DrawnVitals>
  );
}

interface MarkProps {
  pct: number | null;
  hit: HitView | undefined;
  /** Your opponent's mark, which runs the footer. */
  foe?: boolean;
}

/** The ticks that fit the mark's width, lit up to the fill. */
export function TickBar({ pct, hit }: MarkProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const count = useTickCount(ref);
  const { fill, ghost, draining } = hitFill(pct, hit);
  const ticks = tickMarks(fill, ghost !== null && !draining ? ghost : null, count);
  return (
    <span ref={ref} className="vitals-ticks">
      {ticks.map((tick, i) => (
        <i
          key={i}
          className={`vitals-tick is-${tick.state}${tick.quarter ? ' is-quarter' : ''}${tick.now ? ' is-now' : ''}`}
          style={
            tick.state === 'lit'
              ? ({ '--tick-a': tick.alpha.toFixed(2) } as CSSProperties)
              : undefined
          }
        />
      ))}
    </span>
  );
}

/** Eighteen dashes, your opponent's thirty six, lit up to the fill. */
export function DashBar({ pct, hit, foe = false }: MarkProps) {
  const { fill, ghost, draining } = hitFill(pct, hit);
  const dashes = dashMarks(
    fill,
    ghost !== null && !draining ? ghost : null,
    foe ? FOE_DASHES : DASHES,
  );
  return (
    <span className="vitals-dashes">
      {dashes.map((dash, i) => {
        const part = dash.fill > 0 && dash.fill < 1;
        const cls = dash.fill >= 1 ? ' is-lit' : part ? ' is-part' : dash.gone ? ' is-gone' : '';
        return (
          <i
            key={i}
            className={`vitals-dash${cls}`}
            style={
              part
                ? ({ '--dash-fill': `${Math.round(dash.fill * 100)}%` } as CSSProperties)
                : undefined
            }
          />
        );
      })}
    </span>
  );
}

/** How many ticks fit the mark `ref` lands on, again as it resizes.
 *  The floor until it is measured. */
function useTickCount(ref: { current: HTMLSpanElement | null }): number {
  const [count, setCount] = useState(() => tickCount(0));
  useLayoutEffect(() => {
    const mark = ref.current;
    if (!mark) return;
    const measure = () => setCount(tickCount(mark.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(mark);
    return () => observer.disconnect();
  }, [ref]);
  return count;
}
