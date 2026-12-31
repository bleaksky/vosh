import { describe, expect, it } from 'vitest';
import type { VitalSample } from '../stores/gmcp/vitalsStore';
import type { MeasureText } from './vitalsLedgerFit';
import {
  fullBarsFit,
  fullBarsHeight,
  healthFirstFit,
  healthFirstHeight,
  healthsOf,
  linePath,
  minuteOf,
  oneChartFit,
  oneChartHeight,
} from './vitalsLooksFit';
import type { ShownVital } from './vitalsView';

const row = (key: ShownVital['key'], current: number, max: number): ShownVital => ({
  key,
  current,
  max,
  value: `${current} / ${max}`,
  widest: `${max} / ${max}`,
  pct: (current / max) * 100,
  tone: 'quiet',
  values: 'current-max',
});
const ROWS = [row('hp', 612, 704), row('mana', 801, 934), row('move', 412, 430)];
// Every character about half its size wide, as the panel face draws.
const measure: MeasureText = (text, px) => text.length * px * 0.55;

const hp = (at: number, value: number): VitalSample => ({
  at,
  values: { hp: value, maxhp: 100, mana: 50, maxmana: 100, move: 0, maxmove: 0 },
});

describe('how the looks fit', () => {
  it('keeps the max and two to a row at the stock width', () => {
    expect(healthFirstFit(300, 12, ROWS, measure)).toEqual({
      max: true,
      pair: true,
    });
    expect(fullBarsFit(300, 12, ROWS, measure)).toBe('full');
    expect(oneChartFit(300, 12, ROWS, measure)).toBe('beside');
  });

  it('gives up the max, the pair and the line as the panel gets tight', () => {
    const big = ROWS.map((r) => row(r.key, 10_009, 10_009));
    expect(healthFirstFit(240, 16, big, measure)).toEqual({
      max: false,
      pair: false,
    });
    expect(fullBarsFit(180, 16, big, measure)).toBe('current');
    expect(oneChartFit(300, 16, ROWS, measure)).toBe('under');
    // A form with no max has nothing to drop.
    const percents = ROWS.map((r): ShownVital => ({ ...r, values: 'percent' }));
    expect(oneChartFit(300, 16, percents, measure)).toBe('beside');
  });

  it('measures each vital at its max, so a hit moves nothing', () => {
    const hurt = [{ ...ROWS[0], current: 9, value: '9 / 704' }, ROWS[1], ROWS[2]];
    for (const width of [200, 240, 300, 420]) {
      expect(healthFirstFit(width, 14, hurt, measure)).toEqual(
        healthFirstFit(width, 14, ROWS, measure),
      );
    }
  });

  it('holds the height it draws at while it waits', () => {
    // Measured in the page at 12 px, over the 8 px the header takes back.
    expect(healthFirstHeight(12, 3)).toBe(132);
    expect(fullBarsHeight(12, 3)).toBe(111);
    expect(oneChartHeight(12)).toBe(157);
    expect(healthFirstHeight(12, 0)).toBe(0);
  });
});

describe('minuteOf', () => {
  it('draws a flat line with no history and with one update', () => {
    const flat = [
      [0, 0.87],
      [1, 0.87],
    ];
    expect(minuteOf([], 'hp', 87)).toEqual(flat);
    expect(minuteOf([hp(1000, 87)], 'hp', 87)).toEqual(flat);
  });

  it('holds and steps over a long wait, and slopes between rounds', () => {
    expect(minuteOf([hp(0, 50), hp(30_000, 60), hp(33_000, 40)], 'hp', 40)).toEqual([
      [0, 0.5],
      [30 / 33, 0.5],
      [30 / 33, 0.6],
      [1, 0.4],
    ]);
  });

  it('starts a minute before your last update, at what you had then', () => {
    const points = minuteOf([hp(0, 90), hp(50_000, 80), hp(100_000, 70)], 'hp', 70);
    expect(points[0]).toEqual([0, 0.9]);
    expect(points.at(-1)).toEqual([1, 0.7]);
    expect(points[1][0]).toBeCloseTo(1 / 6);
  });

  it('draws a vital with no max along the foot', () => {
    expect(minuteOf([hp(0, 1), hp(1000, 1)], 'move', 0).map(([, y]) => y)).toEqual([0, 0]);
  });
});

describe('the lines', () => {
  it('spreads the healths of your opponent over the chart', () => {
    expect(healthsOf([100, 50, 0])).toEqual([
      [0, 1],
      [0.5, 0.5],
      [1, 0],
    ]);
    expect(healthsOf([14])).toEqual([
      [0, 0.14],
      [1, 0.14],
    ]);
    expect(healthsOf([])).toEqual([]);
  });

  it('writes a path from the top left of a box 100 by 100', () => {
    expect(
      linePath([
        [0, 1],
        [0.5, 0.25],
        [1, 0],
      ]),
    ).toBe('M0 0L50 75L100 100');
  });
});
