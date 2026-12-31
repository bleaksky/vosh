import { useId, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { VITAL_METERS, type VitalMeter, type VitalsGlyphs } from '../../ipc/uiConfigVitals';
import { VitalMark } from '../../panel/VitalMark';
import { arrowPick } from './vitalsStyles';

// The fifteen meters of one vital, each drawn at the same share in the
// color of that vital. None shows the number alone.

const METER_LABELS: Readonly<Record<VitalMeter, string>> = {
  line: 'Line',
  bar: 'Bar',
  ticks: 'Ticks',
  dashes: 'Dashes',
  blocks: 'Blocks',
  pips: 'Pips',
  ladder: 'Ladder',
  band: 'Band',
  candle: 'Candle',
  none: 'None',
  dial: 'Dial',
  ring: 'Ring',
  orb: 'Orb',
  vial: 'Vial',
  slats: 'Slats',
};

/** How full each tile draws, and how tall its round meters are. */
const SHOWN = 87;
const GLYPH = 40;

export function MeterPicker({
  value,
  label,
  number,
  ink,
  flame,
  glyphs,
  onPick,
}: {
  value: VitalMeter;
  /** The vital, for a screen reader. */
  label: string;
  /** The number None draws. */
  number: number;
  /** The color of the vital, or undefined for Default. */
  ink: string | undefined;
  flame: string;
  glyphs: VitalsGlyphs;
  onPick: (meter: VitalMeter) => void;
}) {
  const name = useId();
  const radios = useRef(new Map<VitalMeter, HTMLInputElement>());
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = arrowPick(event.key, value, VITAL_METERS);
    if (next === null) return;
    // Step here rather than leave it to the browser, so the pick follows
    // the same order in every webview.
    event.preventDefault();
    onPick(next);
    radios.current.get(next)?.focus();
  };
  return (
    <div
      className="st-meters panel-host"
      role="radiogroup"
      aria-label={`Meter for ${label}`}
      style={
        {
          '--panel-text-px': '12',
          '--vitals-flame': flame,
          ...(ink === undefined ? {} : { '--vital-ink': ink }),
        } as CSSProperties
      }
      onKeyDown={onKeyDown}
    >
      {VITAL_METERS.map((meter) => (
        <label key={meter} className="st-meter">
          <input
            ref={(el) => {
              if (el) radios.current.set(meter, el);
              else radios.current.delete(meter);
            }}
            type="radio"
            className="st-theme-input"
            name={name}
            value={meter}
            checked={meter === value}
            onChange={() => onPick(meter)}
          />
          <span className="st-meter-tile">
            <span className="st-meter-mark vitals-tone" aria-hidden="true">
              {meter === 'none' ? (
                <span className="st-meter-number">{number}</span>
              ) : (
                <span className={`vitals-cell-mark is-${meter}`}>
                  <VitalMark meter={meter} pct={SHOWN} glyphs={glyphs} glyph={GLYPH} />
                </span>
              )}
            </span>
            <span className="st-meter-name">{METER_LABELS[meter]}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
