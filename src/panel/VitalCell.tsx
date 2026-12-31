import type { VitalsGlyphs } from '../ipc/uiConfigVitals';
import type { VitalSample } from '../stores/gmcp/vitalsStore';
import { isRound, type CellFit } from './vitalCellFit';
import { VitalMark } from './VitalMark';
import type { HitView } from './vitalsHit';
import { rowFigure } from './vitalsLedgerFit';
import { ChartLine, GrowChart } from './VitalsLookMarks';
import { LEAD_CHART_H, minuteOf } from './vitalsLooksFit';
import type { VitalTraits } from './vitalTraits';
import { changeClass, changeText, toneProps, VITAL_LABELS, type ShownVital } from './vitalsView';

// The cell of one vital, for the choices no style of the panel draws:
// its name and its number in the size you picked, its meter under them,
// or beside them for a round one, and a chart of its last minute. A
// small line is the row Health first gives your other vitals, and a
// large one its first vital, so those two share their rules in
// panel.css.

export function VitalCell({
  row,
  traits,
  fit,
  ink,
  hit,
  change,
  history,
  glyphs,
  tick,
  caps,
  grows,
}: {
  row: ShownVital;
  traits: VitalTraits;
  fit: CellFit;
  ink: string | undefined;
  hit: HitView | undefined;
  /** How much the vital moved in your last update. */
  change: number | undefined;
  /** Your last Char.Vitals, oldest first. */
  history: readonly VitalSample[];
  glyphs: VitalsGlyphs;
  /** Where the vital stood as the fight began. */
  tick: number | null;
  /** Write the name in the small capitals of Dials and its kin. */
  caps: boolean;
  /** Its chart takes the room a taller pane leaves over. */
  grows: boolean;
}) {
  const figure = rowFigure(row);
  const max = fit.max !== null && figure.max !== null && (
    <>
      {' '}
      <span className="vitals-look-max">{figure.max}</span>
    </>
  );
  const number = <span>{figure.current}</span>;
  const chart = fit.chart !== null && row.pct !== null && (
    <GrowChart
      from={grows ? LEAD_CHART_H : null}
      className={`${fit.chart === 'beside' ? 'vitals-lead-chart' : 'vitals-cell-chart'}${grows ? '' : ' is-fixed'}`}
    >
      <ChartLine points={minuteOf(history, row.key, row.pct)} width={1.75} area />
    </GrowChart>
  );
  const name = (
    <span className={caps && fit.over ? 'vitals-caps' : 'vitals-look-name'}>
      {VITAL_LABELS[row.key]}
    </span>
  );
  const mark = traits.meter !== 'none' && (
    <div className={`vitals-cell-mark is-${traits.meter}`} aria-hidden="true">
      <VitalMark
        meter={traits.meter}
        pct={row.pct}
        hit={hit}
        glyphs={glyphs}
        glyph={fit.glyph ?? 0}
        few={traits.width === 'third'}
        tick={tick}
      />
    </div>
  );
  const text =
    fit.text === 'lead' ? (
      <>
        {!fit.over && (
          <div className="vitals-look-line">
            {name}
            {fit.change && row.tone !== 'hidden' && (
              <span className={`vitals-look-change${changeClass(change)}`}>
                {changeText(change)}
              </span>
            )}
          </div>
        )}
        <div className="vitals-lead-now">
          <span className={`vitals-lead-figure${fit.max === 'under' ? ' is-under' : ''}`}>
            {number}
            {max}
          </span>
          {fit.chart === 'beside' && chart}
        </div>
      </>
    ) : (
      <div className={`vitals-look-line${fit.text === 'stack' ? ' is-stack' : ''}`}>
        {!fit.over && name}
        <span className="vitals-look-value">
          {number}
          {max}
        </span>
      </div>
    );
  const round = isRound(traits.meter);
  const kind = fit.over ? ' is-over' : round ? ' is-beside' : '';
  return (
    <div
      data-vital={row.key}
      {...toneProps(row.tone, ink, `vitals-cell is-${fit.size} is-w-${traits.width}${kind}`)}
    >
      {fit.over && name}
      {round && mark}
      <div className="vitals-cell-text">{text}</div>
      {fit.chart === 'under' && chart}
      {!round && mark}
    </div>
  );
}
