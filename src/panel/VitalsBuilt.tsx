import type { CSSProperties, ReactNode, Ref } from 'react';
import type { Vital, VitalsOptions } from '../ipc/uiConfigVitals';
import type { CombatOpponent, Fight } from '../stores/gmcp/combatStore';
import type { VitalSample } from '../stores/gmcp/vitalsStore';
import { VitalCell } from './VitalCell';
import { cellFit, cellWidth, type CellFit } from './vitalCellFit';
import type { HitViews } from './vitalsHit';
import { FOOTER_INSETS, type MeasureText } from './vitalsLedgerFit';
import { SharedChart } from './VitalsLooks';
import {
  headsWithCaps,
  type CellPart,
  type PlanPart,
  type PlanRow,
  type StylePart,
} from './vitalTraits';
import {
  maxOf,
  meterFill,
  vitalChanges,
  type ShownVital,
  type VitalInks,
  VITALS_EMPTY,
} from './vitalsView';

// Your vitals once you changed one of them alone, in the rows vitalsPlan
// (vitalTraits.ts) lays out. A style of the panel draws the parts it can,
// and a cell the rest. Your opponent draws as your design draws it, and
// under One chart the shared chart stays on top.

export function VitalsBuilt({
  sectionRef,
  label,
  plan,
  rows,
  waiting,
  options,
  inks,
  hits,
  history,
  fight,
  combat,
  flame,
  width,
  size,
  measure,
  foe,
  draw,
}: {
  sectionRef?: Ref<HTMLElement> | undefined;
  label: string;
  plan: readonly PlanRow[];
  rows: readonly ShownVital[];
  /** Your vitals have not come yet. The rows then hold their height
   *  unseen under a line that says so. */
  waiting: boolean;
  options: VitalsOptions;
  inks: VitalInks;
  hits: HitViews;
  history: readonly VitalSample[];
  fight: Fight | null;
  combat: CombatOpponent | null;
  flame: string | undefined;
  /** The width of the panel, and your panel size in px. */
  width: number;
  size: number;
  measure: MeasureText;
  /** Your opponent, as your design draws it. */
  foe: ReactNode;
  /** Draws a part a style of the panel can draw, `width` px wide. */
  draw: (part: StylePart, rows: readonly ShownVital[], width: number) => ReactNode;
}) {
  const of = (part: PlanPart) =>
    rows.filter((row) =>
      part.kind === 'cell' ? row.key === part.key : part.keys.includes(row.key),
    );
  const shared = options.style === 'one_chart';
  // One chart draws the last minute of each vital in the chart on top.
  const traitsOf = (part: CellPart) => (shared ? { ...part.traits, minute: false } : part.traits);
  const innerOf = (row: PlanRow, at: number) =>
    cellWidth(
      width,
      row[at].span,
      row.every((part) => part.span === 3),
      at === 0,
    );
  const caps = headsWithCaps(options.style);
  const changes = vitalChanges(history);
  const start = combat ? (fight?.start ?? null) : null;
  const charted = plan.flat().flatMap((part) => (part.kind === 'cell' ? [part] : []));

  const fits = new Map<Vital, CellFit>();
  for (const row of plan) {
    row.forEach((part, at) => {
      const [vital] = of(part);
      if (part.kind !== 'cell' || !vital) return;
      fits.set(vital.key, cellFit(vital, traitsOf(part), innerOf(row, at), size, measure));
    });
  }
  // One chart alone takes the room of a taller pane.
  const grower = shared ? undefined : [...fits].find(([, fit]) => fit.chart === 'beside')?.[0];

  const drawPart = (part: PlanPart, row: PlanRow, at: number) => {
    const [vital] = of(part);
    if (!vital) return null;
    if (part.kind === 'style') return draw(part, of(part), innerOf(row, at) + FOOTER_INSETS);
    const fit = fits.get(vital.key);
    if (!fit) return null;
    return (
      <VitalCell
        row={vital}
        traits={part.traits}
        fit={fit}
        ink={inks[vital.key]}
        hit={hits[vital.key]}
        change={changes[vital.key]}
        history={history}
        glyphs={options.glyphs}
        tick={start ? meterFill(start[vital.key], start[maxOf(vital.key)]) : null}
        caps={caps}
        grows={grower === vital.key}
      />
    );
  };

  const body = (
    <>
      {shared && (
        <SharedChart
          rows={charted
            .filter((part) => part.traits.minute)
            .flatMap((part) => rows.find((row) => row.key === part.key) ?? [])}
          inks={inks}
          history={history}
          fight={fight}
          combat={combat}
        />
      )}
      {plan.map((row, i) => {
        const full = row.length === 1 && row[0].span === 6;
        const kind = full ? 'full' : row.every((part) => part.span === 3) ? 'halves' : 'mixed';
        return (
          <div key={i} className={`vitals-built-row is-${kind}`}>
            {row.map((part, at) => (
              <div
                key={part.kind === 'cell' ? part.key : part.keys[0]}
                className={`vitals-built-part is-${part.kind}`}
                style={kind === 'mixed' ? { gridColumn: `span ${part.span}` } : undefined}
              >
                {drawPart(part, row, at)}
              </div>
            ))}
          </div>
        );
      })}
    </>
  );

  return (
    <section
      ref={sectionRef}
      className="panel-vitals panel-vitals-built"
      style={flame ? ({ '--vitals-flame': flame } as CSSProperties) : undefined}
      aria-label={label}
    >
      {options.opponent === 'top' && foe && <div className="vitals-built-foe is-top">{foe}</div>}
      {waiting ? (
        <div className="vitals-built-waiting">
          <p className="panel-vitals-empty">{VITALS_EMPTY}</p>
          <div className="vitals-built-held" aria-hidden="true">
            {body}
          </div>
        </div>
      ) : (
        body
      )}
      {options.opponent === 'bottom' && foe && (
        <div className="vitals-built-foe is-bottom">{foe}</div>
      )}
    </section>
  );
}
