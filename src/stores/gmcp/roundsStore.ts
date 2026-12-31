import { createSessionStore } from '../sessionStore';
import { getCombatOf, subscribeCombatOf, withHidden, type CombatOpponent } from './combatStore';
import { getHiddenOf } from './hiddenStore';
import { getVitalsOf } from './vitalsStore';

// The rounds of the fight now, for the fight chart: your health and
// your opponent's at each Char.Combat the game sends while you fight,
// one a round, in whole percent. A health the game hides is null. A new
// opponent starts the rounds over, and the end of a fight or a new
// login forgets them.

/** How many rounds the chart keeps, more than a wide panel shows. */
export const FIGHT_ROUNDS = 80;

export interface FightRound {
  you: number | null;
  foe: number | null;
}

export interface FightRounds {
  /** The opponent the rounds are with. */
  name: string;
  rounds: readonly FightRound[];
}

/** The rounds after a Char.Combat with `sent`, where `you` is your
 *  health now in whole percent. */
export function nextRounds(
  last: FightRounds | null,
  sent: CombatOpponent | null,
  you: number | null,
): FightRounds | null {
  if (sent === null) return null;
  const round: FightRound = { you, foe: sent.hidden ? null : sent.hp_pct };
  if (last === null || last.name !== sent.name) return { name: sent.name, rounds: [round] };
  return { ...last, rounds: [...last.rounds, round].slice(-FIGHT_ROUNDS) };
}

/** Your health now in whole percent, or null while the game hides it. */
function healthOf(session: number): number | null {
  const vitals = getVitalsOf(session);
  if (vitals === null || vitals.hidden || !(vitals.maxhp > 0)) return null;
  return Math.max(0, Math.min(100, Math.round((100 * vitals.hp) / vitals.maxhp)));
}

const store = createSessionStore<FightRounds | null>({
  state: null,
  keeps: 'login',
  events: [
    (apply) =>
      subscribeCombatOf((session) =>
        apply(session, (rounds) =>
          nextRounds(
            rounds,
            withHidden(getCombatOf(session), getHiddenOf(session)),
            healthOf(session),
          ),
        ),
      ),
  ],
});

/** The selected session's rounds in the fight now, or null out of one. */
export const useFightRounds = store.use;
