import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_VITALS_OPTIONS, type VitalsOptions } from '../ipc/uiConfigVitals';
import type { CombatOpponent } from '../stores/gmcp/combatStore';
import type { VitalSample, Vitals } from '../stores/gmcp/vitalsStore';
import { contrast, parseHex } from '../theme/color';
import { findTheme, themeTokens } from '../theme/themes';
import { PaneTextSizeContext } from './paneTextSize';
import { glyphRun, GLYPH_PAIRS } from './vitalsDrawnFit';
import { VitalsBlock } from './VitalsFooter';
import {
  changeText,
  fillColors,
  fillStep,
  inksByFill,
  percentText,
  vitalChanges,
  vitalRows,
} from './vitalsView';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

// The numbers from the first status bar: Orla at half her health, a
// quarter of her mana and every move.
const HALF: Vitals = {
  hp: 4999,
  maxhp: 9999,
  mana: 2500,
  maxmana: 10009,
  move: 9999,
  maxmove: 9999,
  low: { hp: false, mana: false, move: false },
  hidden: false,
};
const GUARD: CombatOpponent = {
  name: 'a Blackwatch guard',
  hp_pct: 63,
  condition: null,
  hidden: false,
  tank: null,
};

function sample(at: number, hp: number, mana: number, move: number): VitalSample {
  return {
    at,
    values: { hp, maxhp: 9999, mana, maxmana: 10009, move, maxmove: 9999 },
  };
}

function draw(
  style: 'classic' | 'inset',
  over: Partial<VitalsOptions> = {},
  history: readonly VitalSample[] = [],
  combat: CombatOpponent | null = null,
  fit: 'full' | 'current' = 'full',
) {
  return renderToStaticMarkup(
    <PaneTextSizeContext.Provider value={12}>
      <VitalsBlock
        vitals={HALF}
        combat={combat}
        history={history}
        fit={{ style, fit }}
        options={{ ...DEFAULT_VITALS_OPTIONS, style, ...over }}
        inks={{ hp: '#ea8f80' }}
      />
    </PaneTextSizeContext.Provider>,
  );
}

describe('Classic', () => {
  it('writes each short label and percent before its bar, and the value under it', () => {
    const html = draw('classic');
    expect(html).toContain('vitals-early is-classic');
    expect(html).toMatch(/title="Health">HP<\/span><span class="vitals-early-pct">50%/);
    expect(html).toMatch(/>MN<\/span><span class="vitals-early-pct">25%/);
    expect(html).toMatch(/>MV<\/span><span class="vitals-early-pct">100%/);
    expect(html).toContain('style="width:49.99');
    expect(html).toContain('<span class="vitals-early-value">4999 / 9999</span>');
    expect(html).toContain('--vital-ink:#ea8f80');
  });

  it('puts your opponent on its own row, on top or at the bottom', () => {
    const top = draw('classic', {}, [], GUARD);
    expect(top.indexOf('a Blackwatch guard')).toBeLessThan(top.indexOf('HP'));
    const bottom = draw('classic', { opponent: 'bottom' }, [], GUARD);
    expect(bottom.indexOf('a Blackwatch guard')).toBeGreaterThan(bottom.indexOf('MV'));
    expect(top).toContain('<span class="vitals-early-value">63%</span>');
  });
});

describe('Inset', () => {
  it('writes the value inside the bar and the change since the last update', () => {
    const html = draw('inset', {}, [sample(1, 5100, 2400, 9999), sample(2, 4999, 2500, 9999)]);
    expect(html).toContain('vitals-early is-inset');
    expect(html).toContain('<span class="vitals-early-inside">4999 / 9999</span>');
    expect(html).toContain('<span class="vitals-early-change is-down">▼ 101</span>');
    expect(html).toContain('<span class="vitals-early-change is-up">▲ 100</span>');
    // Moves held still, so its change is empty.
    expect(html).toContain('<span class="vitals-early-change"></span>');
  });
});

describe('the helpers', () => {
  it('steps Color by how full at 80, 60, 40 and 20 percent', () => {
    expect([100, 80, 79, 60, 59, 40, 39, 20, 19, 0].map(fillStep)).toEqual([
      'green',
      'green',
      'yellow',
      'yellow',
      'orange',
      'orange',
      'red',
      'red',
      'dark',
      'dark',
    ]);
  });

  it('lifts each step to 3:1 on the panel, dark red too, which reads no louder than red', () => {
    for (const id of ['foxberry-night', 'foxberry', 'obsidian-ember']) {
      const theme = findTheme(id);
      const tokens = themeTokens(theme);
      const colors = fillColors(theme.xterm, tokens);
      const panel = parseHex(tokens.panel)!;
      for (const step of ['green', 'yellow', 'orange', 'red', 'dark'] as const) {
        expect(contrast(parseHex(colors[step])!, panel), `${id} ${step}`).toBeGreaterThan(2.95);
      }
      expect(contrast(parseHex(colors.dark)!, panel)).toBeLessThanOrEqual(
        contrast(parseHex(colors.red)!, panel) + 0.01,
      );
    }
  });

  it('colors only the vitals with a fill, and only while it is on', () => {
    const theme = findTheme('foxberry-night');
    const rows = vitalRows(HALF, ['hp', 'mana', 'move'], DEFAULT_VITALS_OPTIONS);
    const picked = { hp: '#123456' };
    expect(inksByFill(picked, rows, false, theme.xterm, themeTokens(theme))).toBe(picked);
    const colors = fillColors(theme.xterm, themeTokens(theme));
    expect(inksByFill(picked, rows, true, theme.xterm, themeTokens(theme))).toEqual({
      hp: colors.orange,
      mana: colors.red,
      move: colors.green,
    });
  });

  it('reads the change from the last two updates', () => {
    expect(vitalChanges([])).toEqual({});
    expect(vitalChanges([sample(1, 10, 10, 10)])).toEqual({});
    expect(vitalChanges([sample(1, 10, 10, 10), sample(2, 4, 12, 10)])).toEqual({
      hp: -6,
      mana: 2,
    });
    expect(changeText(-6)).toBe('▼ 6');
    expect(changeText(2)).toBe('▲ 2');
    expect(changeText(0)).toBe('');
    expect(changeText(undefined)).toBe('');
  });

  it('writes no percent while the game hides a vital', () => {
    expect(percentText({ pct: 49.6, tone: 'quiet' })).toBe('50%');
    expect(percentText({ pct: null, tone: 'hidden' })).toBe('');
  });

  it('lights whole glyph cells, with the cells a hit took between', () => {
    expect(glyphRun(50, null, 10)).toEqual({ lit: 5, gone: 0, unlit: 5 });
    expect(glyphRun(42, 61, 10)).toEqual({ lit: 4, gone: 2, unlit: 4 });
    expect(glyphRun(null, null, 8)).toEqual({ lit: 0, gone: 0, unlit: 8 });
    expect(glyphRun(100, null, 7)).toEqual({ lit: 7, gone: 0, unlit: 0 });
    expect(GLYPH_PAIRS.braille).toEqual(['⣿', '⣀']);
  });
});
