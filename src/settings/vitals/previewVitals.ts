import type { CombatOpponent, Fight } from '../../stores/gmcp/combatStore';
import type { FightRound } from '../../stores/gmcp/roundsStore';
import type { VitalSample, Vitals, VitalValues } from '../../stores/gmcp/vitalsStore';
import type { GalleryVitals } from './vitalsStyles';

// The three states of the preview on the Vitals page. Now draws your own
// vitals. Low health and In a fight take your maximums and run your
// health down under a fifth over the last minute, so you see your warnings
// before you need them.

export type PreviewState = 'now' | 'low' | 'fight';

export const PREVIEW_STATES: readonly { value: PreviewState; label: string }[] = [
  { value: 'now', label: 'Now' },
  { value: 'low', label: 'Low health' },
  { value: 'fight', label: 'In a fight' },
];

export interface PreviewVitals {
  vitals: Vitals;
  history: readonly VitalSample[];
  combat: CombatOpponent | null;
  fight: Fight | null;
  rounds: readonly FightRound[];
}

/** Your health and mana over the last rounds, as shares of the max. */
const HEALTH = [
  1, 0.99, 0.95, 0.9, 0.89, 0.86, 0.8, 0.79, 0.74, 0.7, 0.7, 0.66, 0.61, 0.58, 0.57, 0.52, 0.47,
  0.44, 0.32, 0.18,
];
const MANA = [
  0.86, 0.86, 0.81, 0.81, 0.77, 0.77, 0.72, 0.72, 0.68, 0.68, 0.63, 0.63, 0.59, 0.59, 0.54, 0.54,
  0.5, 0.5, 0.46, 0.42,
];
const MOVES = 0.96;
/** The health of your opponent at each round, in percent. */
const THEIRS = [100, 96, 93, 88, 84, 79, 76, 70, 66, 61, 57, 52, 48, 43, 39, 35, 31, 26, 20, 14];
const ROUND_MS = 3000;
const NAME = 'a kelp farmer';

export function previewVitals(state: PreviewState, now: GalleryVitals): PreviewVitals {
  if (state === 'now') {
    return { vitals: now.vitals, history: now.history, combat: null, fight: null, rounds: [] };
  }
  const { maxhp, maxmana, maxmove } = now.vitals;
  const at = (share: number, max: number) => Math.round(share * max);
  const history = HEALTH.map((health, i): VitalSample => {
    const values: VitalValues = {
      hp: at(health, maxhp),
      maxhp,
      mana: at(MANA[i], maxmana),
      maxmana,
      move: at(MOVES, maxmove),
      maxmove,
    };
    return { at: i * ROUND_MS, values };
  });
  const last = history[history.length - 1].values;
  const vitals: Vitals = {
    ...last,
    hidden: false,
    // Under 20 percent, so every design shows its red.
    low: { hp: true, mana: false, move: false },
  };
  if (state === 'low') return { vitals, history, combat: null, fight: null, rounds: [] };
  return {
    vitals,
    history,
    combat: {
      name: NAME,
      hp_pct: THEIRS[THEIRS.length - 1],
      condition: null,
      hidden: false,
      tank: null,
    },
    fight: { name: NAME, start: history[0].values, healths: THEIRS },
    rounds: THEIRS.map((foe, i) => ({ you: Math.round(HEALTH[i] * 100), foe })),
  };
}
