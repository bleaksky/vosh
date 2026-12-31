import type { CombatOpponent } from '../stores/gmcp/combatStore';
import type { FightRound } from '../stores/gmcp/roundsStore';
import { opponentHealth } from './vitalsView';

// The fight chart, a choice for your opponent in the vitals menu and
// under What shows. While you fight, each round is a column: your
// health stands above a line and your opponent's hangs below it, so you
// read who is winning by which side shrinks faster. The newest round is
// at the right edge and glows. Older rounds go off the left edge as the
// fight runs on. Your column turns yellow under two thirds and red
// under one third. A health the game hides leaves its half empty.

/** The height of one half of the chart, in px. */
export const FIGHT_HALF = 22;

export function VitalsFightChart({
  combat,
  rounds,
}: {
  combat: CombatOpponent;
  rounds: readonly FightRound[];
}) {
  const foe = opponentHealth(combat);
  const you = rounds.at(-1)?.you ?? null;
  return (
    <section
      className="panel-vitals vitals-fight"
      aria-label={`Fight with ${combat.name}`}
      data-vital="opponent"
    >
      <div className="vitals-fight-line">
        <span className="vitals-fight-who">You</span>
        <span className="vitals-fight-pct">{you === null ? '?' : `${you}%`}</span>
      </div>
      <div className="vitals-fight-chart" aria-hidden="true">
        {rounds.map((round, i) => (
          <span key={i} className={`vitals-fight-round${i === rounds.length - 1 ? ' is-now' : ''}`}>
            <i
              className={`vitals-fight-you${toneOf(round.you)}`}
              style={{ height: `${halfOf(round.you)}px` }}
            />
            <i className="vitals-fight-foe" style={{ height: `${halfOf(round.foe)}px` }} />
          </span>
        ))}
      </div>
      <div className="vitals-fight-line">
        <span className="vitals-fight-who is-foe">{combat.name}</span>
        <span className="vitals-fight-pct is-foe">{foe.value}</span>
      </div>
    </section>
  );
}

/** A health as the height of its half, at least a pixel while above 0. */
function halfOf(pct: number | null): number {
  if (pct === null || pct <= 0) return 0;
  return Math.max(1, Math.round((pct / 100) * FIGHT_HALF));
}

/** Your column's tone by the thirds. */
function toneOf(pct: number | null): string {
  if (pct === null || pct >= 67) return '';
  return pct >= 34 ? ' is-warn' : ' is-danger';
}
