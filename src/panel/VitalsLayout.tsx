import type { Ref } from 'react';
import type { VitalsMeter, VitalsOptions, VitalsStyle } from '../ipc/uiConfigVitals';
import type { CombatOpponent, Fight } from '../stores/gmcp/combatStore';
import type { VitalSample, Vitals } from '../stores/gmcp/vitalsStore';
import { StyleBlock } from './VitalsBlock';
import { VitalsBuilt } from './VitalsBuilt';
import { vitalsFitOf } from './vitalsFit';
import type { HitViews } from './vitalsHit';
import type { MeasureText } from './vitalsLedgerFit';
import { vitalsPlan } from './vitalTraits';
import { shownRows, vitalsOn, type ShownVital, type VitalInks } from './vitalsView';

// Your vitals from plain values, for the Vitals pane and for the preview
// and the tiles in Settings. Your design draws them all until you change
// one alone. Then vitalsPlan lays them out, and VitalsBuilt draws them.

export interface VitalsLayoutProps {
  sectionRef?: Ref<HTMLElement> | undefined;
  vitals: Vitals | null;
  /** Your opponent, or null out of a fight or while the fight chart
   *  draws it. */
  combat: CombatOpponent | null;
  fight: Fight | null;
  /** Your last Char.Vitals, oldest first. */
  history: readonly VitalSample[];
  options: VitalsOptions;
  inks: VitalInks;
  hits: HitViews;
  /** The color the flame of Candles burns in. */
  flame: string | undefined;
  /** The width of the panel, and your panel size in px. */
  width: number;
  size: number;
  measure: MeasureText;
  /** Measures in the game face, which Blocks draws in. */
  measureGame: MeasureText;
  /** Only your opponent, as while your pinned prompt hides your vitals. */
  opponentOnly?: boolean;
}

/** The numbers the rows hold room for until yours come. */
const HELD: Vitals = {
  hp: 1000,
  maxhp: 1000,
  mana: 1000,
  maxmana: 1000,
  move: 1000,
  maxmove: 1000,
  hidden: false,
  low: { hp: false, mana: false, move: false },
};

export function VitalsLayout({
  sectionRef,
  vitals,
  combat,
  fight,
  history,
  options,
  inks,
  hits,
  flame,
  width,
  size,
  measure,
  measureGame,
  opponentOnly = false,
}: VitalsLayoutProps) {
  const design = options.style;
  if (design === 'text') return null;
  const on = opponentOnly ? [] : vitalsOn(options.order, options.off);
  const foe = options.off.includes('opponent') ? null : combat;
  const rows = vitals === null ? [] : shownRows(vitals, on, options);
  const mine = vitals === null ? on.length : rows.length;
  const waiting = vitals === null && mine > 0;
  const shared = { size, fight, history, inks, hits, flame };
  const block = (
    style: Exclude<VitalsStyle, 'text'>,
    meter: VitalsMeter,
    of: readonly ShownVital[],
    at: number,
    against: CombatOpponent | null,
    more: { sectionRef?: Ref<HTMLElement> | undefined; mine: number; waiting: boolean },
  ) => (
    <StyleBlock
      {...shared}
      {...more}
      fit={vitalsFitOf(style, at, size, of, against, measure, measureGame)}
      rows={of}
      foe={against}
      options={{ ...options, meter }}
    />
  );
  const held = waiting ? shownRows(HELD, on, options) : rows;
  const plan = vitalsPlan(
    options,
    held.map((row) => row.key),
  );
  if (plan === null || mine === 0) {
    return block(design, options.meter, rows, width, foe, { sectionRef, mine, waiting });
  }
  return (
    <VitalsBuilt
      {...shared}
      sectionRef={sectionRef}
      label="Vitals"
      plan={plan}
      rows={held}
      waiting={waiting}
      options={options}
      combat={foe}
      width={width}
      measure={measure}
      // The slats of an opponent alone would fill the pane, so it takes a line.
      foe={
        foe &&
        block(design === 'slats' ? 'dials' : design, options.meter, [], width, foe, {
          mine: 0,
          waiting: false,
        })
      }
      draw={(part, of, at) =>
        block(part.style, part.meter, of, at, null, { mine: of.length, waiting: false })
      }
    />
  );
}
