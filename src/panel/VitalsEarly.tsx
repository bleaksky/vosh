import type { CSSProperties, ReactNode } from 'react';
import type { Vital, VitalsOpponent } from '../ipc/uiConfigVitals';
import type { CombatOpponent } from '../stores/gmcp/combatStore';
import { HitGhost } from './HitGhost';
import { earlyWidest, type EarlyFit } from './vitalsEarlyFit';
import { hitFill, type HitView, type HitViews } from './vitalsHit';
import {
  changeClass,
  changeText,
  currentOnly,
  opponentHealth,
  percentText,
  toneProps,
  VITAL_LABELS,
  VITAL_SHORT,
  type ShownVital,
  type VitalInks,
  VITALS_EMPTY,
} from './vitalsView';

// Classic and Inset, two looks from the first versions of Vosh.
//
// Classic, from May 8, writes each vital's short label and its percent
// in the vital's color before a bar, with its numbers centered under
// the bar. The bars line up in one column.
//
// Inset, from May 9, writes the numbers inside the bar, over the fill,
// with a quiet label and percent before it and the change since your
// last update after it, a green ▲ for a gain and a red ▼ for a loss.
//
// Your opponent reads its name and its health on a row of its own, as
// on Gauges. With Show each hit on, the part a hit took stays pale
// beside the fill.

interface EarlyProps {
  rows: readonly ShownVital[];
  /** Your vitals are on but have not come yet, so a line says so. */
  waiting: boolean;
  combat: CombatOpponent | null;
  place: VitalsOpponent;
  inks: VitalInks;
  hits: HitViews;
  /** Whether the values keep their max (vitalsEarlyFit.ts). */
  fit: EarlyFit;
}

/** A vital's value as `fit` lets it read. */
function shown(row: ShownVital, fit: EarlyFit): string {
  return fit === 'current' ? currentOnly(row) : row.value;
}

export function VitalsClassic(props: EarlyProps) {
  return (
    <EarlyRows {...props} kind="classic">
      {(row) => (
        <div
          key={row.key}
          data-vital={row.key}
          {...toneProps(row.tone, props.inks[row.key], 'vitals-early-row')}
        >
          <span className="vitals-early-label" title={VITAL_LABELS[row.key]}>
            {VITAL_SHORT[row.key]}
          </span>
          <span className="vitals-early-pct">{percentText(row)}</span>
          <Track row={row} hit={props.hits[row.key]} />
          <span className="vitals-early-value">{shown(row, props.fit)}</span>
        </div>
      )}
    </EarlyRows>
  );
}

export function VitalsInset({
  changes,
  ...props
}: EarlyProps & { changes: Partial<Record<Vital, number>> }) {
  return (
    <EarlyRows {...props} kind="inset">
      {(row) => {
        const change = changes[row.key];
        return (
          <div
            key={row.key}
            data-vital={row.key}
            {...toneProps(row.tone, props.inks[row.key], 'vitals-early-row')}
          >
            <span className="vitals-early-label" title={VITAL_LABELS[row.key]}>
              {VITAL_SHORT[row.key]}
            </span>
            <span className="vitals-early-pct">{percentText(row)}</span>
            <Track row={row} hit={props.hits[row.key]}>
              <span className="vitals-early-widest" aria-hidden="true">
                {earlyWidest(row, props.fit)}
              </span>
              <OnFill pct={row.pct} hit={props.hits[row.key]}>
                {shown(row, props.fit)}
              </OnFill>
            </Track>
            <span className={`vitals-early-change${changeClass(change)}`}>
              {changeText(change)}
            </span>
          </div>
        );
      }}
    </EarlyRows>
  );
}

function EarlyRows({
  kind,
  rows,
  waiting,
  combat,
  place,
  children,
}: EarlyProps & {
  kind: 'classic' | 'inset';
  children: (row: ShownVital) => ReactNode;
}) {
  const foe = combat && <EarlyOpponent combat={combat} />;
  return (
    <div className={`vitals-early is-${kind}`}>
      {place === 'top' && foe}
      {waiting && <p className="panel-vitals-empty">{VITALS_EMPTY}</p>}
      {rows.map(children)}
      {place === 'bottom' && foe}
    </div>
  );
}

/** The value inside an Inset bar twice: in the text color over the
 *  track, and in the ground color over the fill, cut to the fill, so
 *  each part reads on what it sits on. */
function OnFill({
  pct,
  hit,
  children,
}: {
  pct: number | null;
  hit: HitView | undefined;
  children: string;
}) {
  const fill = hitFill(pct, hit).fill ?? 0;
  return (
    <>
      <span className="vitals-early-inside">{children}</span>
      <span
        className="vitals-early-inside is-on-fill"
        style={{ clipPath: `inset(0 ${100 - fill}% 0 0)` }}
        aria-hidden="true"
      >
        {children}
      </span>
    </>
  );
}

/** The bar, its fill in the vital's color, and what Show each hit
 *  leaves beside it. */
function Track({
  row,
  hit,
  children,
}: {
  row: ShownVital;
  hit: HitView | undefined;
  children?: ReactNode;
}) {
  const { fill, ghost, draining } = hitFill(row.pct, hit);
  return (
    <span className="vitals-early-track">
      {fill !== null && ghost !== null && (
        <HitGhost className="vitals-early-gone" fill={fill} ghost={ghost} draining={draining} />
      )}
      {fill !== null && (
        <span className="vitals-early-fill" style={{ width: `${fill}%` } as CSSProperties} />
      )}
      {children}
    </span>
  );
}

function EarlyOpponent({ combat }: { combat: CombatOpponent }) {
  const health = opponentHealth(combat);
  return (
    <div
      className={`vitals-early-foe vitals-tone is-foe${health.hidden ? ' is-hidden' : ''}`}
      data-vital="opponent"
    >
      <span className="vitals-early-name">{combat.name}</span>
      <span className="vitals-early-value">{health.value}</span>
    </div>
  );
}
