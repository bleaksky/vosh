import type { VitalMeter, VitalsGlyphs } from '../ipc/uiConfigVitals';
import { RING_RADII, LADDER } from './vitalsDrawnFit';
import { hitFill, type HitView } from './vitalsHit';
import { SLAT_GAP, SLAT_HEIGHT, SLATS } from './vitalsSlatsFit';
import { BandGraph } from './VitalsBands';
import { BlockBar } from './VitalsBlocks';
import { Candle } from './VitalsCandles';
import { Dial } from './VitalsDials';
import { Ladder } from './VitalsLadders';
import { LookMeter } from './VitalsLookMarks';
import { Orb } from './VitalsOrbs';
import { PipRow } from './VitalsPips';
import { SlatStack } from './VitalsSlats';
import { DashBar, TickBar } from './VitalsTicks';
import { Vial } from './VitalsVials';

// The meter of one vital, for its cell and for the Meter tiles in
// Settings. Each is the mark of the style of that name.

export function VitalMark({
  meter,
  pct,
  hit,
  glyphs,
  glyph,
  few = false,
  tick = null,
}: {
  meter: VitalMeter;
  pct: number | null;
  hit?: HitView | undefined;
  /** The characters of Blocks. */
  glyphs: VitalsGlyphs;
  /** The height of a round meter. */
  glyph: number;
  /** Five discs in place of ten, for a narrow cell. */
  few?: boolean;
  /** Where the vital stood as the fight began, which Band marks. */
  tick?: number | null;
}) {
  switch (meter) {
    case 'none':
      return null;
    case 'line':
    case 'bar':
      return <LookMeter pct={pct} hit={hit} bar={meter === 'bar'} />;
    case 'ticks':
      return <TickBar pct={pct} hit={hit} />;
    case 'dashes':
      return <DashBar pct={pct} hit={hit} />;
    case 'blocks':
      return <BlockBar pct={pct} hit={hit} glyphs={glyphs} />;
    case 'pips':
      return <PipRow pct={pct} hit={hit} count={few ? 5 : 10} />;
    case 'ladder':
      return <Ladder pct={pct} peak={hit?.peak ?? null} count={LADDER} />;
    case 'band':
      return <BandGraph pct={pct} hit={hit} tick={tick} />;
    case 'candle':
      return <Candle pct={pct} hit={hit} />;
    case 'dial':
      return <Dial size={glyph} pct={pct} hit={hit} />;
    case 'ring':
      return <Ring size={glyph} pct={pct} hit={hit} />;
    case 'orb':
      return <Orb size={glyph} pct={pct} hit={hit} />;
    case 'vial':
      return <Vial height={glyph} pct={pct} hit={hit} />;
    case 'slats':
      return <SlatStack count={slatsIn(glyph)} pct={pct} hit={hit} />;
  }
}

/** The slats that stand `height` px tall. */
function slatsIn(height: number): number {
  return Math.min(SLATS, Math.floor((height + SLAT_GAP) / (SLAT_HEIGHT + SLAT_GAP)));
}

/** One ring of Rings, `size` px across. */
function Ring({ size, pct, hit }: { size: number; pct: number | null; hit: HitView | undefined }) {
  const { fill, ghost, draining } = hitFill(pct, hit);
  const at = { cx: 28, cy: 28, r: RING_RADII[0] };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 56 56"
      className="vitals-one-ring"
      aria-hidden="true"
    >
      <circle className="vitals-ring-track" {...at} />
      {fill !== null && ghost !== null && (
        <circle
          className={`vitals-ring-gone vitals-ghost${draining ? ' is-draining' : ''}`}
          {...at}
          pathLength={100}
          transform="rotate(-90 28 28)"
          style={{ strokeDasharray: `0 ${fill} ${draining ? 0 : ghost - fill} 200` }}
        />
      )}
      {fill !== null && fill > 0 && (
        <circle
          className="vitals-ring-arc"
          {...at}
          pathLength={100}
          transform="rotate(-90 28 28)"
          style={{ strokeDasharray: `${fill} 200` }}
        />
      )}
    </svg>
  );
}
