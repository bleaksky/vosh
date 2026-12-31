import { describe, expect, it } from 'vitest';
import { VITAL_METERS, VITAL_SIZES, VITAL_WIDTHS } from '../ipc/uiConfigVitals';
import { cellFit, cellWidth, GLYPH_GAP, isRound } from './vitalCellFit';
import type { MeasureText } from './vitalsLedgerFit';
import type { VitalTraits } from './vitalTraits';
import type { ShownVital } from './vitalsView';

const row = (current: number, max: number): ShownVital => ({
  key: 'hp',
  current,
  max,
  value: `${current} / ${max}`,
  widest: `${max} / ${max}`,
  pct: (current / max) * 100,
  tone: 'quiet',
  values: 'current-max',
});
// Every character about half its size wide, as the panel face draws.
const measure: MeasureText = (text, px) => text.length * px * 0.55;
const traits = (over: Partial<VitalTraits>): VitalTraits => ({
  meter: 'line',
  minute: false,
  size: 'small',
  width: 'full',
  ...over,
});
const fit = (over: Partial<VitalTraits>, width: number, size = 12, vital = row(612, 704)) =>
  cellFit(vital, traits(over), width, size, measure);

describe('cellFit', () => {
  it('writes a small vital on one line, and under its name where that is short', () => {
    expect(fit({}, 270)).toMatchObject({ text: 'line', max: 'beside', glyph: null });
    expect(fit({}, 90)).toMatchObject({ text: 'stack', max: 'beside' });
    expect(fit({}, 40)).toMatchObject({ text: 'stack', max: null });
  });

  it('gives up the chart beside a large number before the number', () => {
    const large = { size: 'large', minute: true } as const;
    expect(fit(large, 270)).toMatchObject({ chart: 'beside', max: 'beside', change: true });
    expect(fit(large, 150)).toMatchObject({ chart: 'beside', max: null });
    expect(fit(large, 116)).toMatchObject({ chart: 'under', text: 'lead' });
    expect(fit(large, 60, 16)).toMatchObject({ size: 'medium' });
    expect(fit(large, 40, 16)).toMatchObject({ size: 'small' });
  });

  it('stands a round meter beside the number, or over it in a third', () => {
    expect(fit({ meter: 'orb', size: 'large' }, 270)).toMatchObject({ glyph: 56, over: false });
    expect(fit({ meter: 'orb', width: 'third' }, 83)).toMatchObject({ glyph: 44, over: true });
  });

  it('never asks for more room than it has', () => {
    for (const meter of VITAL_METERS) {
      for (const size of VITAL_SIZES) {
        for (const width of VITAL_WIDTHS) {
          for (const px of [12, 16]) {
            for (const room of [83, 120, 190, 270]) {
              const got = fit({ meter, size, width }, room, px, row(1200, 1400));
              const mark = got.glyph === null || got.over ? 0 : got.glyph + GLYPH_GAP;
              const figure = got.size === 'large' ? 30 : got.size === 'medium' ? 19 : 12;
              expect(mark + measure('1400', (figure * px) / 12, 500)).toBeLessThanOrEqual(room);
              expect(got.glyph === null).toBe(!isRound(meter));
              if (got.glyph !== null) expect(got.glyph).toBeLessThanOrEqual(room);
            }
          }
        }
      }
    }
  });

  it('fits a hit as it fits a full vital, so a fight moves nothing', () => {
    for (const size of VITAL_SIZES) {
      expect(fit({ size, minute: true }, 160, 12, row(9, 704))).toEqual(
        fit({ size, minute: true }, 160),
      );
    }
  });
});

describe('cellWidth', () => {
  it('fills the panel between its pads', () => {
    expect(cellWidth(300, 6, false, true)).toBe(270);
    expect(cellWidth(300, 3, true, true)).toBe(120);
    expect(cellWidth(300, 3, true, false)).toBe(132);
    // Three thirds and their two gaps.
    expect(cellWidth(300, 2, false, true) * 3 + 20).toBeCloseTo(270);
  });
});
