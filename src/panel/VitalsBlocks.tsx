import { useLayoutEffect, useRef, useState } from 'react';
import type { VitalsGlyphs } from '../ipc/uiConfigVitals';
import { DrawnOpponent, DrawnVitals, MarkRows, type DrawnVitalsProps } from './VitalsDrawn';
import {
  blockCells,
  blockRun,
  FULL_BLOCK,
  GLYPH_PAIRS,
  glyphRun,
  type RowMarkFit,
} from './vitalsDrawnFit';
import { hitFill, type HitView } from './vitalsHit';

// Blocks: the bar in the game face at
// your panel size, so it lines up with your prompt, as btop draws its
// meters. Each bar counts the cells that fit between the label and the
// widest value and writes a full block for each whole cell and an
// eighth for the last, over the same cells at a fifth of the tone, so
// the last cell never leaves a gap. The label and value share the face.
// Your opponent's bar runs the footer. With Show each hit on, the cells
// a hit took stay pale between, and go as the drain starts, since a
// cell cannot drain. On a narrow panel each bar drops under its label
// and value (vitalsDrawnFit.ts).
//
// Characters for Blocks in Settings can trade the blocks for a pair of
// glyphs, as the June client drew its bars: a filled glyph for each lit
// cell and an empty one for the rest, whole cells only.

export function VitalsBlocks({
  rows,
  waiting,
  combat,
  place,
  inks,
  hits,
  fit,
  glyphs = 'blocks',
}: DrawnVitalsProps & { fit: RowMarkFit; glyphs?: VitalsGlyphs }) {
  const foe = combat && (
    <DrawnOpponent
      combat={combat}
      rows={rows}
      waiting={waiting}
      place={place}
      under={(health) => <BlockBar pct={health.pct} hit={hits.foe} glyphs={glyphs} />}
    />
  );
  return (
    <DrawnVitals kind="blocks" waiting={waiting} place={place} foe={foe}>
      <MarkRows
        kind="blocks"
        under={fit === 'under'}
        rows={rows}
        inks={inks}
        mark={(row) => <BlockBar pct={row.pct} hit={hits[row.key]} glyphs={glyphs} />}
      />
    </DrawnVitals>
  );
}

export function BlockBar({
  pct,
  hit,
  glyphs,
}: {
  pct: number | null;
  hit: HitView | undefined;
  glyphs: VitalsGlyphs;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const pair = glyphs === 'blocks' ? null : GLYPH_PAIRS[glyphs];
  const cells = useCells(ref, pair ? pair[0] : FULL_BLOCK);
  const { fill, ghost, draining } = hitFill(pct, hit);
  if (pair) {
    const run = glyphRun(fill, ghost !== null && !draining ? ghost : null, cells);
    return (
      <span ref={ref} className="vitals-blocks is-glyphs">
        <span className="vitals-blocks-lit">{pair[0].repeat(run.lit)}</span>
        {run.gone > 0 && <span className="vitals-blocks-gone">{pair[0].repeat(run.gone)}</span>}
        <span className="vitals-blocks-unlit">{pair[1].repeat(run.unlit)}</span>
      </span>
    );
  }
  return (
    <span ref={ref} className="vitals-blocks">
      <span className="vitals-blocks-unlit">{FULL_BLOCK.repeat(cells)}</span>
      {ghost !== null && !draining && (
        <span className="vitals-blocks-gone">{blockRun(ghost, cells)}</span>
      )}
      {fill !== null && <span className="vitals-blocks-lit">{blockRun(fill, cells)}</span>}
    </span>
  );
}

/** How many cells fit the bar `ref` lands on, in the face it draws in,
 *  again as it resizes. None until it is measured. */
function useCells(ref: { current: HTMLSpanElement | null }, glyph: string): number {
  const [cells, setCells] = useState(0);
  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const measure = () => setCells(blockCells(bar.clientWidth, cellWidth(bar, glyph)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [ref, glyph]);
  return cells;
}

let canvas: HTMLCanvasElement | null = null;

/** One `glyph` in the face `bar` draws in, or 0 where nothing can
 *  measure. */
function cellWidth(bar: HTMLElement, glyph: string): number {
  canvas ??= document.createElement('canvas');
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return 0;
  const style = getComputedStyle(bar);
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return ctx.measureText(glyph).width;
}
