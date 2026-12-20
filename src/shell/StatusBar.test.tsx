import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_VITALS_OPTIONS } from '../ipc/uiConfigVitals';
import type { CombatOpponent } from '../stores/gmcp/combatStore';
import type { Vitals } from '../stores/gmcp/vitalsStore';
import { vitalRows } from '../panel/vitalsView';
import frameCss from '../styles/frame.css?raw';
import { StatusBar, type BarProps } from './StatusBar';
import { BAR_GIVE_WAY, partsGone, tickShare } from './statusBarFit';

// Tolliver at 186 of 412 and low, against a Blackwatch guard at 63.
const HURT: Vitals = {
  hp: 186,
  maxhp: 412,
  mana: 240,
  maxmana: 300,
  move: 180,
  maxmove: 180,
  low: { hp: true, mana: false, move: false },
  hidden: false,
};
const GUARD: CombatOpponent = {
  name: 'a Blackwatch guard',
  hp_pct: 63,
  condition: null,
  hidden: false,
  tank: null,
};
const ROWS = vitalRows(HURT, ['hp', 'mana', 'move'], DEFAULT_VITALS_OPTIONS);

function props(over: Partial<BarProps> = {}): BarProps {
  return {
    style: 'meters',
    connected: true,
    character: 'Tolliver',
    room: null,
    items: { text: null, rows: ROWS, foe: GUARD, target: null },
    inks: { hp: '#ea8f80', mana: '#8fb6e8', move: '#8fdaa8' },
    tick: { secs: 12, warn: false, interval: 30, count: 'up' },
    time: { text: '20:42', tint: null, daytime: false, hour: 20 },
    moons: null,
    roundTrip: 84,
    ...over,
  };
}

const draw = (over: Partial<BarProps> = {}) => renderToStaticMarkup(<StatusBar {...props(over)} />);

describe('Classic and Inset', () => {
  it('writes each short label and percent in Classic, then the bar and the value under it', () => {
    const html = draw({ style: 'classic' });
    expect(html).toContain('shell-bar is-classic');
    expect(html).toMatch(
      /shell-bar-classic is-low" style="--bar-ink:#ea8f80" title="Health 186 \/ 412"><span class="shell-bar-early-label">HP<\/span><span class="shell-bar-early-pct">45%/,
    );
    expect(html).toContain('<span class="shell-bar-early-value">186 / 412</span>');
    expect(html).toContain('>MN</span><span class="shell-bar-early-pct">80%');
    expect(html).toContain('a Blackwatch guard');
  });

  it('writes the value inside the bar in Inset, and the change after it', () => {
    const html = draw({
      style: 'inset',
      items: { text: null, rows: ROWS, foe: null, target: null, changes: { hp: -12, mana: 4 } },
    });
    expect(html).toContain('shell-bar is-inset');
    expect(html).toContain('<b>186 / 412</b>');
    expect(html).toContain('<span class="shell-bar-change is-down">▼ 12</span>');
    expect(html).toContain('<span class="shell-bar-change is-up">▲ 4</span>');
    expect(html).toContain('<span class="shell-bar-change"></span>');
  });

  it('sets Classic 44 px tall and Inset 32, and lets the labels go before the maxes', () => {
    expect(frameCss).toMatch(
      /\[data-status-style='inset'\],\n\.shell\[data-status-style='meters'\],\n\.shell\[data-status-style='ticks'\],\n\.shell\[data-status-style='dashes'\] \{/,
    );
    expect(frameCss).toMatch(
      /\[data-status-style='classic'\],\n\.shell\[data-status-style='dashboard'\] \{/,
    );
    for (const style of ['classic', 'inset'] as const) {
      const order = BAR_GIVE_WAY[style];
      expect(order.indexOf('labels')).toBeLessThan(order.indexOf('maxes'));
      expect(order.at(-1)).toBe('foeName');
    }
  });
});

describe('Ticks and Dashes', () => {
  it('draws each vital with its label, the panel mark in its color and its value', () => {
    const ticks = draw({ style: 'ticks' });
    expect(ticks).toContain('shell-bar is-ticks');
    expect(ticks).toMatch(
      /shell-bar-marked is-low" style="--bar-ink:#ea8f80" title="Health 186 \/ 412">Health<span class="shell-bar-mark" aria-hidden="true"><span class="vitals-ticks">/,
    );
    expect(ticks).toContain('186 / 412');
    expect(ticks).toContain('a Blackwatch guard');
    const dashes = draw({ style: 'dashes' });
    expect(dashes).toContain('<span class="vitals-dashes">');
    expect(dashes.match(/class="vitals-dash[ "]/g)).toHaveLength(18 * ROWS.length);
  });

  it('lets the labels go before the maxes, and narrows the mark first', () => {
    for (const style of ['ticks', 'dashes'] as const) {
      const order = BAR_GIVE_WAY[style];
      expect(order.indexOf('narrow')).toBeLessThan(order.indexOf('labels'));
      expect(order.indexOf('labels')).toBeLessThan(order.indexOf('maxes'));
      expect(order.at(-1)).toBe('foeName');
    }
  });
});

describe('StatusBar', () => {
  for (const style of ['meters', 'strip', 'dashboard'] as const) {
    describe(style, () => {
      it('reads each vital with its label and value, then your opponent', () => {
        const html = draw({ style });
        for (const text of ['Health', '186 / 412', 'Mana', '240 / 300', 'Moves', '180 / 180']) {
          expect(html).toContain(text);
        }
        expect(html).toContain('a Blackwatch guard');
        expect(html).toMatch(/is-warn">63%/);
        expect(html.indexOf('Health')).toBeLessThan(html.indexOf('a Blackwatch guard'));
      });

      it('turns low Health the danger tone and colors each vital', () => {
        const html = draw({ style });
        expect(html).toMatch(/is-low">186 \/ 412/);
        expect(html).toContain('--bar-ink:#ea8f80');
        expect(html).toContain('--bar-ink:#8fb6e8');
      });

      it('shows the room in place of your vitals while the panel holds them', () => {
        const html = draw({
          style,
          room: { name: '[Room name]', area: '[Area]' },
          items: { text: null, rows: [], foe: null, target: null },
        });
        expect(html).toContain('[Room name]');
        expect(html).toContain('[Area]');
        expect(html).not.toContain('Health');
      });

      it('reads the tick, the time and the round trip', () => {
        const html = draw({ style });
        expect(html).toContain('12s');
        expect(html).toContain('20:42');
        expect(html).toContain('84ms');
      });

      it('says Not connected while you are not', () => {
        expect(draw({ style, connected: false })).toContain('Not connected');
      });

      it('draws your vitals text where it is handed in', () => {
        const html = draw({
          style,
          items: {
            text: <span className="shell-status-text">text</span>,
            rows: [],
            foe: null,
            target: null,
          },
        });
        expect(html).toContain('class="shell-status-text"');
      });
    });
  }

  it('counts down as Next tick and turns the warn tone', () => {
    const html = draw({ tick: { secs: 2, warn: true, interval: 30, count: 'down' } });
    expect(html).toContain('Next tick');
    expect(html).toContain('shell-bar-tick is-warn');
  });

  it('fills each Meters zone as wide as its value', () => {
    const html = draw();
    expect(html).toMatch(/width:45\.\d+%/);
    expect(html).toContain('width:80%');
    expect(html).toContain('width:63%');
    expect(html).toMatch(/width:40%/);
  });

  it('shows the round trip as signal bars on Strip, fewer as it slows', () => {
    const lit = (ms: number) =>
      (draw({ style: 'strip', roundTrip: ms }).match(/class="is-lit"/g) ?? []).length;
    expect(lit(84)).toBe(3);
    expect(lit(420)).toBe(2);
    expect(lit(1500)).toBe(1);
  });
});

describe('the give way order', () => {
  it('lets each style go in its own order, ending with the time or a name', () => {
    expect(BAR_GIVE_WAY.meters[0]).toBe('moons');
    expect(BAR_GIVE_WAY.strip[0]).toBe('name');
    expect([...partsGone('strip', 2)]).toEqual(['name', 'area']);
    expect(partsGone('dashboard', 0).size).toBe(0);
  });

  it('cuts no name while a part is left to go, and lets your opponent name go last', () => {
    for (const style of ['meters', 'strip', 'dashboard'] as const) {
      const order = BAR_GIVE_WAY[style];
      expect(order.slice(-2), style).toEqual(['squeeze', 'foeName']);
      expect(order.indexOf('target'), style).toBeGreaterThan(-1);
      expect(order.indexOf('rttText'), style).toBeLessThan(order.indexOf('squeeze'));
      expect(order.indexOf('maxes'), style).toBeLessThan(order.indexOf('squeeze'));
    }
    // Your target goes whole before the labels that would say what it is.
    expect(BAR_GIVE_WAY.meters.indexOf('target')).toBeLessThan(
      BAR_GIVE_WAY.meters.indexOf('labels'),
    );
  });

  it('fills the tick share up or down against the interval', () => {
    expect(tickShare(15, 30, 'up')).toBe(0.5);
    expect(tickShare(10, 30, 'down')).toBeCloseTo(2 / 3);
    expect(tickShare(-4, 30, 'down_past_zero')).toBe(1);
    expect(tickShare(15, null, 'up')).toBeNull();
  });
});

describe('the status bar in frame.css', () => {
  it('keeps names whole until the bar squeezes', () => {
    const rule = (selector: string) => {
      const at = frameCss.indexOf(`${selector} {`);
      expect(at, selector).toBeGreaterThanOrEqual(0);
      return frameCss.slice(at, frameCss.indexOf('}', at));
    };
    expect(rule('.shell-bar-zone.is-wide')).toContain('flex: 3 0 auto');
    expect(rule('.shell-bar-zone.is-shrink')).toContain('flex: 1 0 auto');
    expect(rule('.shell-bar[data-squeeze] .shell-bar-zone.is-wide')).toContain('flex: 3 1 0');
    expect(rule('.shell-bar-seg.is-shrink')).not.toContain('flex: 0 1 auto');
  });

  it('lines the Dashboard captions up, every value keeping its bar room', () => {
    const at = frameCss.indexOf('.shell-bar-val {');
    expect(frameCss.slice(at, frameCss.indexOf('}', at))).toContain('margin-bottom: 4px');
  });

  it('sets each style its height, scaled by your panel size', () => {
    expect(frameCss).toMatch(
      /\[data-status-style='dashes'\] \{\n {2}--status-line: round\(32px \* var\(--panel-text-px, 12\) \/ 12, 1px\);/,
    );
    expect(frameCss).toMatch(
      /\[data-status-style='dashboard'\] \{\n {2}--status-line: round\(44px/,
    );
  });
});
