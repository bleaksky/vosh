import type { ReactNode } from 'react';
import { HitGhost } from './HitGhost';
import { hitFill, type HitView } from './vitalsHit';
import { linePath, type ChartPoint } from './vitalsLooksFit';

// The marks Health first, Full bars, One chart and the cell of one vital
// share: the line under a vital, the fill of a bar, and a chart.

/** A chart that grows with the pane from `from` px, stretched to its
 *  box, or keeps its height with none. */
export function GrowChart({
  from,
  className,
  children,
}: {
  from: number | null;
  className: string;
  children: ReactNode;
}) {
  return (
    <svg
      className={className}
      data-grows-from={from ?? undefined}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function ChartLine({
  points,
  width,
  area = false,
}: {
  points: readonly ChartPoint[];
  width: number;
  area?: boolean;
}) {
  const d = linePath(points);
  return (
    <>
      {area && <path className="vitals-chart-area" d={`${d}V100H0Z`} />}
      <path className="vitals-chart-line" d={d} strokeWidth={width} />
    </>
  );
}

/** The line under a vital, with the part Show each hit leaves pale. */
export function LookMeter({
  pct,
  hit,
  bar = false,
}: {
  pct: number | null;
  hit: HitView | undefined;
  /** The thick bar in place of the line. */
  bar?: boolean;
}) {
  return (
    <div className={bar ? 'vitals-look-meter is-bar' : 'vitals-look-meter'} aria-hidden="true">
      <LookFill pct={pct} hit={hit} />
    </div>
  );
}

export function LookFill({ pct, hit }: { pct: number | null; hit: HitView | undefined }) {
  const { fill, ghost, draining } = hitFill(pct, hit);
  if (fill === null) return null;
  return (
    <>
      {ghost !== null && (
        <HitGhost className="vitals-look-gone" fill={fill} ghost={ghost} draining={draining} />
      )}
      <span className="vitals-look-fill" style={{ width: `${fill}%` }} />
    </>
  );
}
