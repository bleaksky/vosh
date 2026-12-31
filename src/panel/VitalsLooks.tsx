import type { CSSProperties, ReactNode, Ref } from 'react';
import type { VitalOff, VitalsOpponent } from '../ipc/uiConfigVitals';
import type { CombatOpponent, Fight } from '../stores/gmcp/combatStore';
import type { VitalSample } from '../stores/gmcp/vitalsStore';
import type { LookFit } from './vitalsFit';
import type { HitView, HitViews } from './vitalsHit';
import { rowFigure } from './vitalsLedgerFit';
import { ChartLine, GrowChart, LookFill, LookMeter } from './VitalsLookMarks';
import {
  fullBarsHeight,
  healthFirstHeight,
  healthsOf,
  LEAD_CHART_H,
  minuteOf,
  ONE_CHART_H,
  oneChartHeight,
} from './vitalsLooksFit';
import {
  changeClass,
  changeText,
  currentOnly,
  opponentHealth,
  toneProps,
  vitalChanges,
  VITAL_LABELS,
  type ShownVital,
  type VitalInks,
} from './vitalsView';

// The three looks made for the Vitals pane.
//
// Health first writes the first of your vitals large, with its change
// since your last update over it, a chart of its last minute beside it
// and a line under both. The others share a row.
//
// Full bars fills a bar for each vital, its name and its value inside.
//
// One chart draws the last minute of all your vitals in one chart, over
// a figure for each. A dashed line marks one third.
//
// Each turns a vital red under one third (limitsOf). In a taller pane
// the charts take the room left over (VitalsPane.tsx).

export interface LooksProps {
  sectionRef?: Ref<HTMLElement> | undefined;
  label: string;
  fit: LookFit;
  /** Your panel size in px. */
  size: number;
  /** How many of your vitals the look holds room for. */
  mine: number;
  rows: readonly ShownVital[];
  /** Your vitals are on but have not come yet, so a line says so. */
  waiting: boolean;
  combat: CombatOpponent | null;
  place: VitalsOpponent;
  inks: VitalInks;
  hits: HitViews;
  fight: Fight | null;
  /** Your last Char.Vitals, oldest first. */
  history: readonly VitalSample[];
}

export function VitalsLooks(props: LooksProps) {
  const { sectionRef, label, fit, size, mine, waiting, combat, place } = props;
  const height =
    fit.style === 'health_first'
      ? healthFirstHeight(size, mine)
      : fit.style === 'full_bars'
        ? fullBarsHeight(size, mine)
        : oneChartHeight(size);
  const foe = combat && (
    <Opponent combat={combat} hit={props.hits.foe} bar={fit.style === 'full_bars'} />
  );
  return (
    <section
      ref={sectionRef}
      className="panel-vitals panel-vitals-looks"
      style={waiting ? ({ '--vitals-min-height': `${height}px` } as CSSProperties) : undefined}
      aria-label={label}
    >
      <div className={`vitals-look is-${fit.style.replace('_', '-')}`}>
        {place === 'top' && foe}
        {waiting && <p className="panel-vitals-empty">Vitals appear when you log in.</p>}
        {fit.style === 'health_first' && <HealthFirst {...props} {...fit.fit} />}
        {fit.style === 'full_bars' && <FullBars {...props} max={fit.fit === 'full'} />}
        {fit.style === 'one_chart' && <OneChart {...props} under={fit.fit === 'under'} />}
        {place === 'bottom' && foe}
      </div>
    </section>
  );
}

function HealthFirst({
  rows,
  inks,
  hits,
  history,
  max,
  pair,
}: LooksProps & { max: boolean; pair: boolean }) {
  const [lead, ...rest] = rows;
  if (!lead) return null;
  const change = vitalChanges(history)[lead.key];
  return (
    <>
      <div data-vital={lead.key} {...toneProps(lead.tone, inks[lead.key], 'vitals-lead')}>
        <div className="vitals-look-line">
          <span className="vitals-look-name">{VITAL_LABELS[lead.key]}</span>
          {lead.tone !== 'hidden' && (
            <span className={`vitals-look-change${changeClass(change)}`}>{changeText(change)}</span>
          )}
        </div>
        <div className="vitals-lead-now">
          <Figure row={lead} max={max} className="vitals-lead-figure" />
          <GrowChart from={LEAD_CHART_H} className="vitals-lead-chart">
            {lead.pct !== null && (
              <ChartLine points={minuteOf(history, lead.key, lead.pct)} width={1.75} area />
            )}
          </GrowChart>
        </div>
        <LookMeter pct={lead.pct} hit={hits[lead.key]} />
      </div>
      {rest.length > 0 && (
        <div className={`vitals-look-rest${pair && rest.length > 1 ? ' is-pair' : ''}`}>
          {rest.map((row) => (
            <div
              key={row.key}
              data-vital={row.key}
              {...toneProps(row.tone, inks[row.key], 'vitals-look-row')}
            >
              <div className="vitals-look-line">
                <span className="vitals-look-name">{VITAL_LABELS[row.key]}</span>
                <Figure row={row} max className="vitals-look-value" />
              </div>
              <LookMeter pct={row.pct} hit={hits[row.key]} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function FullBars({ rows, inks, hits, max }: LooksProps & { max: boolean }) {
  return rows.map((row) => {
    const value = max ? row.value : currentOnly(row);
    const [current, ...rest] = value.split(' / ');
    return (
      <Bar
        key={row.key}
        tone={toneProps(row.tone, inks[row.key], 'vitals-full')}
        pct={row.pct}
        hit={hits[row.key]}
        name={VITAL_LABELS[row.key]}
        vital={row.key}
      >
        {current}
        {rest.length > 0 && <span className="vitals-look-max"> / {rest.join(' / ')}</span>}
      </Bar>
    );
  });
}

function OneChart({ under, ...props }: LooksProps & { under: boolean }) {
  const { rows, inks, hits } = props;
  if (rows.length === 0) return null;
  return (
    <>
      <SharedChart {...props} />
      <div className={`vitals-chart-figures${under ? ' is-under' : ''}`}>
        {rows.map((row) => (
          <div
            key={row.key}
            data-vital={row.key}
            {...toneProps(row.tone, inks[row.key], 'vitals-chart-column')}
          >
            <span className="vitals-look-name">{VITAL_LABELS[row.key]}</span>
            <Figure row={row} max className="vitals-chart-figure" />
            <LookMeter pct={row.pct} hit={hits[row.key]} />
          </div>
        ))}
      </div>
    </>
  );
}

/** The last minute of `rows` in one chart, with your opponent's health
 *  in a fight and a dashed line at one third. */
export function SharedChart({
  rows,
  inks,
  history,
  fight,
  combat,
}: Pick<LooksProps, 'rows' | 'inks' | 'history' | 'fight' | 'combat'>) {
  const foe = combat && !combat.hidden ? (fight?.healths ?? []) : [];
  // The first of your vitals draws last, over the others.
  const lines = rows.map((row, i) => ({ row, width: [2, 1.5][i] ?? 1.25, area: i === 0 }));
  return (
    <div className="vitals-chart-box">
      <GrowChart from={ONE_CHART_H} className="vitals-chart">
        <line className="vitals-chart-foot" x1="0" x2="100" y1="100" y2="100" />
        <line className="vitals-chart-third" x1="0" x2="100" y1="66.67" y2="66.67" />
        {foe.length > 0 && (
          <g className="vitals-tone is-foe">
            <ChartLine points={healthsOf(foe)} width={1.25} />
          </g>
        )}
        {lines.reverse().map(({ row, ...line }) => (
          <g key={row.key} {...toneProps(row.tone, inks[row.key], '')}>
            {row.pct !== null && (
              <ChartLine points={minuteOf(history, row.key, row.pct)} {...line} />
            )}
          </g>
        ))}
      </GrowChart>
    </div>
  );
}

/** A vital's number and its quieter max. */
function Figure({ row, max, className }: { row: ShownVital; max: boolean; className: string }) {
  const figure = rowFigure(row);
  return (
    <span className={className}>
      <span>{figure.current}</span>
      {max && figure.max !== null && (
        <>
          {' '}
          <span className="vitals-look-max">{figure.max}</span>
        </>
      )}
    </span>
  );
}

/** A bar with a name and a value inside. */
function Bar({
  tone,
  pct,
  hit,
  name,
  vital,
  children,
}: {
  tone: { className: string; style?: CSSProperties };
  pct: number | null;
  hit: HitView | undefined;
  name: string;
  vital: VitalOff;
  children: ReactNode;
}) {
  return (
    <div {...tone} data-vital={vital}>
      <LookFill pct={pct} hit={hit} />
      <span className="vitals-look-name">{name}</span>
      <span className="vitals-full-value">{children}</span>
    </div>
  );
}

/** Your opponent's name and health, as a bar in Full bars and over a
 *  line in the others. */
function Opponent({
  combat,
  hit,
  bar,
}: {
  combat: CombatOpponent;
  hit: HitView | undefined;
  bar: boolean;
}) {
  const health = opponentHealth(combat);
  const tone = `vitals-tone is-foe${health.hidden ? ' is-hidden' : ''}`;
  if (bar) {
    return (
      <Bar
        tone={{ className: `vitals-full ${tone}` }}
        pct={health.pct}
        hit={hit}
        name={combat.name}
        vital="opponent"
      >
        {health.value}
      </Bar>
    );
  }
  return (
    <div className={`vitals-look-foe ${tone}`} data-vital="opponent">
      <div className="vitals-look-line">
        <span className="vitals-look-name">{combat.name}</span>
        <span className="vitals-look-value">{health.value}</span>
      </div>
      <LookMeter pct={health.pct} hit={hit} />
    </div>
  );
}
