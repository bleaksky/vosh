import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VITALS_OPTIONS,
  VITAL_METERS,
  type Vital,
  type VitalsOptions,
} from '../ipc/uiConfigVitals';
import {
  designTraits,
  limitsOf,
  vitalsPlan,
  vitalTraits,
  withoutTraits,
  withOwn,
  type PlanRow,
} from './vitalTraits';

const ALL: Vital[] = ['hp', 'mana', 'move'];
const options = (over: Partial<VitalsOptions>): VitalsOptions => ({
  ...DEFAULT_VITALS_OPTIONS,
  each: {},
  ...over,
});
/** A plan as short words, one for each part. */
const words = (plan: PlanRow[] | null) =>
  plan?.map((row) =>
    row.map((part) =>
      part.kind === 'cell'
        ? `${part.key} cell ${part.span}`
        : `${part.keys.join('+')} ${part.style} ${part.span}`,
    ),
  ) ?? null;

describe('designTraits', () => {
  it('leads Health first with a large vital, and pairs the others', () => {
    const first = options({ style: 'health_first' });
    expect(designTraits(first, 0, 3)).toEqual({
      meter: 'line',
      minute: true,
      size: 'large',
      width: 'full',
    });
    expect(designTraits(first, 1, 3).width).toBe('half');
    // One vital beside the first has the row to itself.
    expect(designTraits(first, 1, 2).width).toBe('full');
  });

  it('gives Rows the meter you picked', () => {
    expect(designTraits(options({ style: 'rows', meter: 'bar' }), 0, 3).meter).toBe('bar');
  });
});

describe('vitalTraits', () => {
  it('puts what you changed over the design', () => {
    const own = options({ style: 'dials', each: { mana: { meter: 'orb', size: 'large' } } });
    expect(vitalTraits(own, 'mana', 1, 3)).toEqual({
      meter: 'orb',
      minute: false,
      size: 'large',
      width: 'third',
    });
    expect(vitalTraits(own, 'hp', 0, 3).meter).toBe('dial');
  });
});

describe('vitalsPlan', () => {
  it('leaves every design alone until a vital differs', () => {
    expect(vitalsPlan(options({ style: 'health_first' }), ALL)).toBeNull();
    // A choice the design already makes changes nothing, nor do a number
    // and a limit.
    const same = options({
      style: 'health_first',
      each: { hp: { meter: 'line', size: 'large' }, mana: { values: 'percent', low: 50 } },
    });
    expect(vitalsPlan(same, ALL)).toBeNull();
    expect(vitalsPlan(options({ style: 'text', each: { hp: { meter: 'orb' } } }), ALL)).toBeNull();
  });

  it('draws the board you picked', () => {
    const board = options({
      style: 'health_first',
      each: {
        hp: { meter: 'orb', minute: false },
        mana: { meter: 'ticks' },
        move: { meter: 'dashes' },
      },
    });
    expect(words(vitalsPlan(board, ALL))).toEqual([['hp cell 6'], ['mana cell 3', 'move cell 3']]);
  });

  it('keeps the vitals you did not change in their design', () => {
    const gauges = options({ style: 'gauges', each: { mana: { meter: 'orb' } } });
    expect(words(vitalsPlan(gauges, ALL))).toEqual([
      ['hp gauges 6'],
      ['mana cell 6'],
      ['move gauges 6'],
    ]);
    const rings = options({ style: 'rings', each: { mana: { meter: 'candle' } } });
    expect(words(vitalsPlan(rings, ALL))).toEqual([['hp+move rings 6'], ['mana candles 6']]);
    const dials = options({ style: 'dials', each: { hp: { meter: 'orb' } } });
    expect(words(vitalsPlan(dials, ALL))).toEqual([['hp orbs 2', 'mana+move dials 4']]);
  });

  it('gives the style of a meter you pick for every vital', () => {
    const every = (style: VitalsOptions['style'], meter: (typeof VITAL_METERS)[number]) =>
      words(
        vitalsPlan(
          options({ style, each: { hp: { meter }, mana: { meter }, move: { meter } } }),
          ALL,
        ),
      );
    expect(every('gauges', 'pips')).toEqual([['hp+mana+move pips 6']]);
    expect(every('gauges', 'band')).toEqual([['hp+mana+move bands 6']]);
    expect(every('gauges', 'candle')).toEqual([['hp+mana+move candles 6']]);
    expect(every('gauges', 'ladder')).toEqual([['hp+mana+move ladders 6']]);
    expect(every('gauges', 'blocks')).toEqual([['hp+mana+move blocks 6']]);
    expect(every('dials', 'vial')).toEqual([['hp+mana+move vials 6']]);
    expect(every('dials', 'orb')).toEqual([['hp+mana+move orbs 6']]);
    expect(every('dials', 'slats')).toEqual([['hp+mana+move slats 6']]);
    const chart = { meter: 'none', minute: true } as const;
    const traces = options({ style: 'rows', each: { hp: chart, mana: chart, move: chart } });
    expect(words(vitalsPlan(traces, ALL))).toEqual([['hp+mana+move traces 6']]);
  });

  it('starts a new row where a vital does not fit the last', () => {
    const wide = options({ style: 'one_chart', each: { mana: { width: 'full' } } });
    expect(words(vitalsPlan(wide, ALL))).toEqual([['hp cell 2'], ['mana cell 6'], ['move cell 2']]);
  });

  it('places every vital once, whatever you pick', () => {
    for (const meter of VITAL_METERS) {
      for (const width of ['full', 'half', 'third'] as const) {
        for (const style of ['health_first', 'rows', 'line', 'rings', 'slats'] as const) {
          const plan = vitalsPlan(options({ style, each: { mana: { meter, width } } }), ALL);
          const keys = (plan ?? [])
            .flat()
            .flatMap((part) => (part.kind === 'cell' ? [part.key] : part.keys));
          if (plan) expect([...keys].sort()).toEqual([...ALL].sort());
          for (const row of plan ?? []) {
            expect(row.reduce((sum, part) => sum + part.span, 0)).toBeLessThanOrEqual(6);
          }
        }
      }
    }
  });
});

describe('limitsOf', () => {
  it('keeps the red a style always had', () => {
    expect(limitsOf(options({ style: 'gauges' }), 'hp')).toEqual({
      warn: 0,
      low: 20,
      holds: true,
    });
    expect(limitsOf(options({ style: 'gauges', warn_thirds: true }), 'mana')).toEqual({
      warn: 67,
      low: 34,
      holds: false,
    });
  });

  it('warns you early about your health in the three looks', () => {
    const look = options({ style: 'health_first' });
    expect(limitsOf(look, 'hp')).toEqual({ warn: 67, low: 34, holds: false });
    expect(limitsOf(look, 'mana')).toEqual({ warn: 0, low: 34, holds: false });
  });

  it('takes yours over the design', () => {
    const own = options({ style: 'gauges', each: { hp: { low: 0 } } });
    expect(limitsOf(own, 'hp')).toEqual({ warn: 0, low: 0, holds: false });
  });
});

describe('what you changed', () => {
  it('goes back to the design for a choice set to undefined', () => {
    const each = withOwn({}, 'hp', { meter: 'orb', low: 40 });
    expect(each).toEqual({ hp: { meter: 'orb', low: 40 } });
    expect(withOwn(each, 'hp', { meter: undefined })).toEqual({ hp: { low: 40 } });
    expect(withOwn(each, 'hp', { meter: undefined, low: undefined })).toEqual({});
  });

  it('keeps your number and your limits under a new design', () => {
    expect(
      withoutTraits({
        hp: { meter: 'orb', size: 'large', values: 'percent', warn: 50 },
        mana: { width: 'half', minute: true },
      }),
    ).toEqual({ hp: { values: 'percent', warn: 50 } });
  });
});
