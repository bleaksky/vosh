import { useEffect, useState, type CSSProperties } from 'react';
import type { CombatOpponent } from '../stores/gmcp/combatStore';
import { Columns, DrawnVitals, type DrawnVitalsProps } from './VitalsDrawn';
import { hitFill, type HitView } from './vitalsHit';
import { rowFigure } from './vitalsLedgerFit';
import { capSlat, SLAT_GAP, SLAT_HEIGHT, slatMarks, SLATS } from './vitalsSlatsFit';
import { opponentHealth, VITAL_LABELS } from './vitalsView';

// Slats, a look in the family of instruments. Each vital stands as a
// column of 18 slats 2 px tall, its value over the column and its
// name under it. The lit slats grow stronger toward your value. A cap
// sits on the slat of your highest value of the last two seconds, then
// sinks to your value, so after a hit the gap under it shows what you
// lost. In a fight your opponent takes a column at the end, its health
// as a percent (vitalsSlatsFit.ts).

/** How long the cap holds your recent high before it sinks. */
export const CAP_HOLD = 2000;

export function VitalsSlats({ rows, waiting, combat, place, inks, hits }: DrawnVitalsProps) {
  return (
    <DrawnVitals kind="slats" waiting={waiting} place={place} foe={null}>
      <Columns
        rows={rows}
        inks={inks}
        cell={(row) => (
          <SlatColumn
            value={rowFigure(row).current}
            label={VITAL_LABELS[row.key]}
            pct={row.pct}
            hit={hits[row.key]}
          />
        )}
        after={combat ? <FoeColumn combat={combat} hit={hits.foe} /> : null}
      />
    </DrawnVitals>
  );
}

/** Your opponent's column, its health as a percent and its name. */
function FoeColumn({ combat, hit }: { combat: CombatOpponent; hit: HitView | undefined }) {
  const health = opponentHealth(combat);
  return (
    <div
      className={`vitals-col vitals-tone is-foe${health.hidden ? ' is-hidden' : ''}`}
      data-vital="opponent"
    >
      <SlatColumn value={health.value} label={combat.name} pct={health.pct} hit={hit} />
    </div>
  );
}

function SlatColumn({
  value,
  label,
  pct,
  hit,
}: {
  value: string;
  label: string;
  pct: number | null;
  hit: HitView | undefined;
}) {
  return (
    <div className="vitals-slats">
      <span className="vitals-slats-value">{value}</span>
      <SlatStack pct={pct} hit={hit} />
      <span className="vitals-slats-label">{label}</span>
    </div>
  );
}

/** A column of `count` slats with its cap. */
export function SlatStack({
  pct,
  hit,
  count = SLATS,
}: {
  pct: number | null;
  hit: HitView | undefined;
  count?: number;
}) {
  const { fill, ghost, draining } = hitFill(pct, hit);
  const high = useRecentHigh(fill);
  const slats = slatMarks(fill, ghost !== null && !draining ? ghost : null, count);
  const cap = capSlat(fill, high, count);
  return (
    <span className="vitals-slats-column" aria-hidden="true">
      {slats.map((slat, i) => (
        <i
          key={i}
          className={`vitals-slat is-${slat.state}`}
          style={
            slat.state === 'lit'
              ? ({ '--slat-a': slat.alpha.toFixed(2) } as CSSProperties)
              : undefined
          }
        />
      ))}
      {cap >= 0 && (
        <b className="vitals-slats-cap" style={{ bottom: `${cap * (SLAT_HEIGHT + SLAT_GAP)}px` }} />
      )}
    </span>
  );
}

/** The highest `pct` of the last CAP_HOLD ms. It rises at once, and
 *  falls to `pct` once the hold runs out. */
function useRecentHigh(pct: number | null): number | null {
  const [high, setHigh] = useState(pct);
  useEffect(() => {
    if (pct === null || high === null || pct >= high) {
      setHigh(pct);
      return;
    }
    const timer = setTimeout(() => setHigh(pct), CAP_HOLD);
    return () => clearTimeout(timer);
  }, [pct, high]);
  return pct !== null && high !== null ? Math.max(pct, high) : pct;
}
