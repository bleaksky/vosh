import type { CSSProperties, Ref } from 'react';
import type { Vital, VitalOff, VitalsOptions } from '../ipc/uiConfigVitals';
import type { CombatOpponent, Fight } from '../stores/gmcp/combatStore';
import type { VitalSample, Vitals } from '../stores/gmcp/vitalsStore';
import { HitGhost } from './HitGhost';
import { textPx, usePaneText } from './paneTextSize';
import { DrawnSection } from './VitalsDrawnSection';
import { VitalsClassic, VitalsInset } from './VitalsEarly';
import { isDrawnFit, isLookFit, type VitalsFit } from './vitalsFit';
import { VitalsGauges } from './VitalsGauges';
import { hitFill, type HitView, type HitViews } from './vitalsHit';
import { VitalsLedger } from './VitalsLedger';
import { ledgerHeight } from './vitalsLedgerFit';
import { VitalsLooks } from './VitalsLooks';
import { marksHeight } from './vitalsMarksFit';
import { VitalsPips } from './VitalsPips';
import {
  opponentHealth,
  shownRows,
  vitalChanges,
  VITAL_LABELS,
  vitalsFooterHeight,
  vitalsGeometry,
  vitalsOn,
  type ShownVital,
  type VitalInks,
  type VitalsGeometry,
  type VitalTone,
} from './vitalsView';

/** No trail on any mark, for a footer drawn without Show each hit. */
const NO_HITS: HitViews = {};

export interface VitalsBlockProps {
  vitals: Vitals | null;
  combat: CombatOpponent | null;
  /** The fight so far, for the tick Bands stands where it began and
   *  your opponent's trace. */
  fight?: Fight | null;
  /** Your last Char.Vitals, oldest first, which Traces draws. */
  history?: readonly VitalSample[];
  /** The style the footer draws and how it fits the panel. */
  fit: VitalsFit;
  options: VitalsOptions;
  /** The color of each vital you gave one, lifted (vitalInks). */
  inks?: VitalInks;
  /** What Show each hit leaves on each mark now (useVitalsHits). */
  hits?: HitViews;
  /** The color the Candles flame burns in (vitalsFlame). */
  flame?: string;
  sectionRef?: Ref<HTMLElement>;
  /** Only the opponent row, and nothing out of a fight, as when every
   *  vital is off. */
  opponentOnly?: boolean;
}

/** The footer drawn from plain values, so every combination of the
 *  Vitals rows renders in a test. */
export function VitalsBlock({
  vitals,
  combat,
  fight = null,
  history = [],
  fit,
  options,
  inks = {},
  hits = NO_HITS,
  flame,
  sectionRef,
  opponentOnly = false,
}: VitalsBlockProps) {
  const { size } = usePaneText();
  const on = opponentOnly ? [] : vitalsOn(options.order, options.off);
  const foe = options.off.includes('opponent') ? null : combat;
  const rows = vitals === null ? [] : shownRows(vitals, on, options);
  const mine = vitals === null ? on.length : rows.length;
  return (
    <StyleBlock
      sectionRef={sectionRef}
      fit={fit}
      size={size}
      rows={rows}
      mine={mine}
      waiting={vitals === null && mine > 0}
      foe={foe}
      fight={fight}
      history={history}
      options={options}
      inks={inks}
      hits={hits}
      flame={flame}
    />
  );
}

export interface StyleBlockProps {
  sectionRef?: Ref<HTMLElement> | undefined;
  fit: VitalsFit;
  /** Your panel size in px. */
  size: number;
  /** The vitals it draws, and how many it holds room for. */
  rows: readonly ShownVital[];
  mine: number;
  /** Your vitals are on but have not come yet, so a line says so. */
  waiting: boolean;
  /** Your opponent, or null for none. */
  foe: CombatOpponent | null;
  fight: Fight | null;
  history: readonly VitalSample[];
  options: Pick<VitalsOptions, 'meter' | 'opponent' | 'glyphs'>;
  inks: VitalInks;
  hits: HitViews;
  flame: string | undefined;
}

/** `rows` and your opponent in the style of `fit`. With neither, out of a
 *  fight, it draws nothing and the panes take the room. */
export function StyleBlock({
  sectionRef,
  fit,
  size,
  rows,
  mine,
  waiting,
  foe,
  fight,
  history,
  options,
  inks,
  hits,
  flame,
}: StyleBlockProps) {
  if (mine === 0 && !foe) return null;
  const geometry = geometryAt(vitalsGeometry(options.meter), size);
  const label = mine === 0 ? 'Opponent' : 'Vitals';
  if (isLookFit(fit)) {
    return (
      <VitalsLooks
        sectionRef={sectionRef}
        label={label}
        fit={fit}
        size={size}
        mine={mine}
        rows={rows}
        waiting={waiting}
        combat={foe}
        place={options.opponent}
        inks={inks}
        hits={hits}
        fight={fight}
        history={history}
      />
    );
  }
  if (fit.style === 'ledger') {
    return (
      <section
        ref={sectionRef}
        className="panel-vitals panel-vitals-ledger"
        style={ledgerStyle(geometry, waiting ? ledgerHeight(size, geometry.meter) : 0)}
        aria-label={label}
      >
        <VitalsLedger
          rows={rows}
          waiting={waiting}
          combat={foe}
          place={options.opponent}
          fit={fit.fit}
          size={size}
          meter={geometry.meter > 0}
          inks={inks}
          hits={hits}
        />
      </section>
    );
  }
  if (fit.style === 'classic' || fit.style === 'inset') {
    const early = {
      rows,
      waiting,
      combat: foe,
      place: options.opponent,
      inks,
      hits,
      fit: fit.fit,
    };
    return (
      <section ref={sectionRef} className={`panel-vitals panel-vitals-early`} aria-label={label}>
        {fit.style === 'classic' ? (
          <VitalsClassic {...early} />
        ) : (
          <VitalsInset {...early} changes={vitalChanges(history)} />
        )}
      </section>
    );
  }
  if (fit.style === 'gauges' || fit.style === 'pips') {
    const marked = {
      rows,
      waiting,
      combat: foe,
      place: options.opponent,
      inks,
      hits,
    };
    return (
      <section
        ref={sectionRef}
        className={`panel-vitals panel-vitals-marks${fit.fit === 'under' ? ' is-under' : ''}`}
        style={waitingStyle(waiting ? marksHeight(size, mine) : 0)}
        aria-label={label}
      >
        {fit.style === 'gauges' ? (
          <VitalsGauges {...marked} fit={fit.fit} />
        ) : (
          <VitalsPips {...marked} fit={fit.fit} />
        )}
      </section>
    );
  }
  if (isDrawnFit(fit)) {
    return (
      <DrawnSection
        fit={fit}
        sectionRef={sectionRef}
        label={label}
        size={size}
        mine={mine}
        rows={rows}
        waiting={waiting}
        combat={foe}
        place={options.opponent}
        inks={inks}
        hits={hits}
        fight={fight}
        history={history}
        flame={flame}
        glyphs={options.glyphs}
      />
    );
  }
  const line = mine > 0 && fit.style === 'line' && fit.fit !== 'rows';
  const meter = geometry.meter > 0;
  // Rows holds the vitals that show, and every vital you left on while
  // it waits for your vitals, so logging in moves nothing. One line
  // and the opponent alone hold one row.
  const held = mine === 0 || fit.style === 'line' ? 1 : mine;
  const opponent = foe && <OpponentRow combat={foe} meter={meter} hit={hits.foe} />;

  return (
    <section
      ref={sectionRef}
      className={`panel-vitals${line ? ' is-one-line' : ''}`}
      style={footerStyle(geometry, held)}
      aria-label={label}
    >
      {options.opponent === 'top' && opponent}
      {mine === 0 ? null : waiting ? (
        <div className="panel-vitals-row">
          <p className="panel-vitals-empty">Vitals appear when you log in.</p>
        </div>
      ) : line ? (
        <div className="panel-vitals-row panel-vitals-oneline">
          {rows.map((r) => (
            <VitalItem
              key={r.key}
              vital={r.key}
              ink={inks[r.key]}
              showLabel={fit.fit === 'labels'}
              value={r.value}
              pct={r.pct}
              tone={r.tone}
              meter={meter}
              hit={hits[r.key]}
            />
          ))}
        </div>
      ) : (
        rows.map((r) => (
          <VitalRow
            key={r.key}
            className={toneClass(r.tone)}
            vital={r.key}
            label={VITAL_LABELS[r.key]}
            ink={inks[r.key]}
            value={r.value}
            pct={r.pct}
            meter={meter}
            hit={hits[r.key]}
          />
        ))
      )}
      {options.opponent === 'bottom' && opponent}
    </section>
  );
}

/** `geometry` at panel size `size` px: the rows, the space above the
 *  text, the gap to the meter and the footer's padding scale as the
 *  text does, and the meter keeps its px. */
function geometryAt(geometry: VitalsGeometry, size: number): VitalsGeometry {
  return {
    ...geometry,
    row: textPx(geometry.row, size),
    rowTop: textPx(geometry.rowTop, size),
    meterGap: textPx(geometry.meterGap, size),
    padTop: textPx(geometry.padTop, size),
    padBottom: textPx(geometry.padBottom, size),
  };
}

/** Ledger's meter as custom properties panel.css reads, and the height
 *  it holds while it waits for your vitals, 0 once they show. */
function ledgerStyle(geometry: VitalsGeometry, waiting: number): CSSProperties {
  return {
    '--vitals-meter': `${geometry.meter}px`,
    '--vitals-meter-radius': `${geometry.meterRadius}px`,
    ...waitingStyle(waiting),
  } as CSSProperties;
}

/** The height a footer holds while it waits for your vitals, none once
 *  they show. */
function waitingStyle(waiting: number): CSSProperties | undefined {
  return waiting > 0 ? ({ '--vitals-min-height': `${waiting}px` } as CSSProperties) : undefined;
}

/** The geometry as custom properties panel.css reads. */
function footerStyle(geometry: VitalsGeometry, rows: number): CSSProperties {
  return {
    '--vitals-pad-top': `${geometry.padTop}px`,
    '--vitals-pad-bottom': `${geometry.padBottom}px`,
    '--vitals-min-height': `${vitalsFooterHeight(geometry, rows)}px`,
    '--vitals-row': `${geometry.row}px`,
    '--vitals-row-top': `${geometry.rowTop}px`,
    '--vitals-meter': `${geometry.meter}px`,
    '--vitals-meter-gap': `${geometry.meterGap}px`,
    '--vitals-meter-radius': `${geometry.meterRadius}px`,
  } as CSSProperties;
}

function toneClass(tone: VitalTone): string | undefined {
  if (tone === 'danger') return 'panel-vitals-row-low';
  if (tone === 'warn') return 'panel-vitals-row-warn';
  if (tone === 'hidden') return 'panel-vitals-row-hidden';
  return undefined;
}

/** A vital's color on its row or One line item, as panel.css reads it. */
function inkProps(ink: string | undefined, className: string) {
  return ink
    ? {
        className: `${className} panel-vitals-swatch`,
        style: { '--vital-ink': ink } as CSSProperties,
      }
    : { className };
}

function VitalRow({
  vital,
  label,
  value,
  pct,
  meter,
  hit,
  className,
  ink,
}: {
  vital: VitalOff;
  label: string;
  value: string;
  pct: number | null;
  meter: boolean;
  hit: HitView | undefined;
  className?: string | undefined;
  ink?: string | undefined;
}) {
  return (
    <div
      data-vital={vital}
      {...inkProps(ink, `panel-vitals-row${className ? ` ${className}` : ''}`)}
    >
      <div className="panel-vitals-line">
        <span className="panel-vitals-label">{label}</span>
        <span className="panel-vitals-value">{value}</span>
      </div>
      {meter && <Meter pct={pct} hit={hit} />}
    </div>
  );
}

/** Your opponent's name and health, in warn, or a quiet `?` while the
 *  game withholds the health. */
function OpponentRow({
  combat,
  meter,
  hit,
}: {
  combat: CombatOpponent;
  meter: boolean;
  hit: HitView | undefined;
}) {
  const health = opponentHealth(combat);
  return (
    <VitalRow
      className={`panel-vitals-row-combat${health.hidden ? ' panel-vitals-row-hidden' : ''}`}
      vital="opponent"
      label={combat.name}
      value={health.value}
      pct={health.pct}
      meter={meter}
      hit={hit}
    />
  );
}

/** One vital on the One line row. Without its visible label, the label
 *  still names the value for a screen reader, and the value sits at the
 *  right end of its meter. */
function VitalItem({
  vital,
  showLabel,
  value,
  pct,
  tone,
  meter,
  hit,
  ink,
}: {
  vital: Vital;
  ink: string | undefined;
  showLabel: boolean;
  value: string;
  pct: number | null;
  tone: VitalTone;
  meter: boolean;
  hit: HitView | undefined;
}) {
  const toned = toneClass(tone);
  return (
    <div
      data-vital={vital}
      {...inkProps(
        ink,
        `panel-vitals-item${showLabel ? '' : ' is-bare'}${toned ? ` ${toned}` : ''}`,
      )}
    >
      <div className="panel-vitals-line">
        <span className={showLabel ? 'panel-vitals-label' : 'visually-hidden'}>
          {VITAL_LABELS[vital]}
        </span>
        <span className="panel-vitals-value">{value}</span>
      </div>
      {meter && <Meter pct={pct} hit={hit} />}
    </div>
  );
}

/** A meter at `pct`, with the part Show each hit leaves pale. */
function Meter({ pct, hit }: { pct: number | null; hit: HitView | undefined }) {
  const { fill, ghost, draining } = hitFill(pct, hit);
  return (
    <div className="panel-vitals-meter" aria-hidden="true">
      {fill !== null && ghost !== null && (
        <HitGhost className="panel-vitals-gone" fill={fill} ghost={ghost} draining={draining} />
      )}
      {fill !== null && <div className="panel-vitals-fill" style={{ width: `${fill}%` }} />}
    </div>
  );
}
