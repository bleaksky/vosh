import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VITALS_OPTIONS,
  VITAL_METERS,
  VITALS_STYLES,
  type VitalsOptions,
} from '../ipc/uiConfigVitals';
import type { CombatOpponent } from '../stores/gmcp/combatStore';
import type { Vitals } from '../stores/gmcp/vitalsStore';
import type { MeasureText } from './vitalsLedgerFit';
import { VitalsLayout, type VitalsLayoutProps } from './VitalsLayout';

const NOW: Vitals = {
  hp: 148,
  maxhp: 704,
  mana: 389,
  maxmana: 934,
  move: 412,
  maxmove: 430,
  hidden: false,
  low: { hp: false, mana: false, move: false },
};
const FOE: CombatOpponent = {
  name: 'a kelp farmer',
  hp_pct: 14,
  condition: null,
  tank: null,
  hidden: false,
};
const measure: MeasureText = (text, px) => text.length * px * 0.55;

const draw = (over: Partial<VitalsOptions>, props: Partial<VitalsLayoutProps> = {}) =>
  renderToStaticMarkup(
    <VitalsLayout
      vitals={NOW}
      combat={null}
      fight={null}
      history={[]}
      options={{ ...DEFAULT_VITALS_OPTIONS, ...over }}
      inks={{ hp: '#45c6a8' }}
      hits={{}}
      flame={undefined}
      width={300}
      size={12}
      measure={measure}
      measureGame={measure}
      {...props}
    />,
  );
const marked = (html: string) => [...html.matchAll(/data-vital="(\w+)"/g)].map((m) => m[1]);

describe('VitalsLayout', () => {
  it('lets the design draw until you change one vital', () => {
    expect(draw({ style: 'health_first' })).not.toContain('panel-vitals-built');
    const own = draw({ style: 'health_first', each: { mana: { meter: 'ticks' } } });
    expect(own).toContain('panel-vitals-built');
    expect(own).toContain('vitals-cell-mark is-ticks');
  });

  it('marks each vital once in every style, with a change and without', () => {
    for (const style of VITALS_STYLES.filter((name) => name !== 'text')) {
      for (const each of [{}, { mana: { meter: 'orb' } } as const]) {
        const keys = marked(draw({ style, each }, { combat: FOE }));
        expect([...new Set(keys)].sort(), style).toEqual(['hp', 'mana', 'move', 'opponent']);
        expect(keys, style).toHaveLength(4);
      }
    }
  });

  it('draws each meter', () => {
    for (const meter of VITAL_METERS) {
      const html = draw({ style: 'health_first', each: { hp: { meter } } });
      expect(html, meter).toContain('148');
      if (meter !== 'line' && meter !== 'none') {
        expect(html, meter).toContain(`vitals-cell-mark is-${meter}`);
      }
    }
  });

  it('says a vital is low by your own limit', () => {
    const each = { mana: { low: 50 } } as const;
    expect(draw({ style: 'gauges' })).not.toMatch(/is-danger|is-low/);
    expect(draw({ style: 'gauges', each })).toMatch(/is-danger|is-low/);
  });

  it('gives one vital a number of its own', () => {
    const html = draw({ style: 'gauges', each: { mana: { values: 'percent' } } });
    expect(html).toContain('148 / 704');
    expect(html).toContain('42%');
    expect(html).not.toContain('389 / 934');
  });

  it('holds its height and says why until your vitals come', () => {
    const html = draw({ style: 'health_first', each: { hp: { meter: 'orb' } } }, { vitals: null });
    expect(html).toContain('Your health, mana and moves show here.');
    expect(html).toContain('class="vitals-built-held" aria-hidden="true"');
  });

  it('draws only your opponent while the pinned prompt has your vitals', () => {
    const html = draw(
      { style: 'health_first', each: { hp: { meter: 'orb' } } },
      { combat: FOE, opponentOnly: true },
    );
    expect(marked(html)).toEqual(['opponent']);
  });
});
