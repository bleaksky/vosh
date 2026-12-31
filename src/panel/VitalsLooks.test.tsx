import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_VITALS_OPTIONS, type VitalsOptions } from '../ipc/uiConfigVitals';
import type { CombatOpponent } from '../stores/gmcp/combatStore';
import type { VitalSample, Vitals } from '../stores/gmcp/vitalsStore';
import { PaneTextSizeContext } from './paneTextSize';
import type { LookFit } from './vitalsFit';
import { VitalsBlock, type VitalsBlockProps } from './VitalsFooter';
import type { HitViews } from './vitalsHit';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

const REST: Vitals = {
  hp: 612,
  maxhp: 704,
  mana: 801,
  maxmana: 934,
  move: 412,
  maxmove: 430,
  low: { hp: false, mana: false, move: false },
  hidden: false,
};
const LOW: Vitals = { ...REST, hp: 148 };
const FARMER: CombatOpponent = {
  name: 'a kelp farmer',
  hp_pct: 14,
  condition: null,
  hidden: false,
  tank: null,
};
const sample = (at: number, hp: number): VitalSample => ({
  at,
  values: { hp, maxhp: 704, mana: 801, maxmana: 934, move: 412, maxmove: 430 },
});

const HEALTH_FIRST: LookFit = { style: 'health_first', fit: { max: true, pair: true } };
const FULL_BARS: LookFit = { style: 'full_bars', fit: 'full' };
const ONE_CHART: LookFit = { style: 'one_chart', fit: 'beside' };
const LOOKS = [HEALTH_FIRST, FULL_BARS, ONE_CHART];

function draw(
  fit: LookFit,
  over: Partial<VitalsOptions> = {},
  props: Partial<VitalsBlockProps> = {},
): string {
  return renderToStaticMarkup(
    <PaneTextSizeContext.Provider value={12}>
      <VitalsBlock
        vitals={REST}
        combat={null}
        fit={fit}
        options={{ ...DEFAULT_VITALS_OPTIONS, style: fit.style, ...over }}
        inks={{ hp: '#45c6a8' }}
        {...props}
      />
    </PaneTextSizeContext.Provider>,
  );
}
const words = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

describe('the looks of the Vitals pane', () => {
  it('writes every vital with its max', () => {
    expect(words(draw(HEALTH_FIRST))).toBe('Health 612 / 704 Mana 801 / 934 Moves 412 / 430');
    expect(words(draw(FULL_BARS))).toBe('Health 612 / 704 Mana 801 / 934 Moves 412 / 430');
    expect(words(draw(ONE_CHART))).toBe('Health 612 / 704 Mana 801 / 934 Moves 412 / 430');
  });

  it('turns low health red, and leaves mana under a half alone', () => {
    for (const fit of LOOKS) {
      const html = draw(fit, {}, { vitals: { ...LOW, mana: 389 } });
      expect(html, fit.style).toContain('is-low');
      expect(html, fit.style).not.toContain('is-warn');
      expect(draw(fit), fit.style).not.toContain('is-low');
    }
  });

  it('writes your last change over the large figure', () => {
    const up = draw(HEALTH_FIRST, {}, { history: [sample(0, 574), sample(1000, 612)] });
    expect(up).toContain('vitals-look-change is-up">▲ 38<');
    const down = draw(HEALTH_FIRST, {}, { history: [sample(0, 244), sample(1000, 148)] });
    expect(down).toContain('vitals-look-change is-down">▼ 96<');
  });

  it('makes the first of your vitals the large one and drops what you turned off', () => {
    const html = draw(HEALTH_FIRST, { order: ['mana', 'hp', 'move'], off: ['move'] });
    expect(words(html)).toBe('Mana 801 / 934 Health 612 / 704');
    // One vital left has the row to itself.
    expect(html).not.toContain('is-pair');
  });

  it('puts your opponent on top or at the bottom, over a line or in a bar', () => {
    for (const fit of LOOKS) {
      const top = words(draw(fit, {}, { combat: FARMER }));
      expect(top, fit.style).toMatch(/^a kelp farmer 14%/);
      const bottom = words(draw(fit, { opponent: 'bottom' }, { combat: FARMER }));
      expect(bottom, fit.style).toMatch(/a kelp farmer 14%$/);
      expect(words(draw(fit, { off: ['opponent'] }, { combat: FARMER }))).not.toContain('farmer');
    }
  });

  it('draws your opponent alone while your pinned prompt hides your vitals', () => {
    for (const fit of LOOKS) {
      const html = draw(fit, {}, { combat: FARMER, opponentOnly: true });
      expect(words(html), fit.style).toBe('a kelp farmer 14%');
      expect(html, fit.style).toContain('aria-label="Opponent"');
      expect(draw(fit, {}, { opponentOnly: true }), fit.style).toBe('');
    }
  });

  it('reads ? and draws no line while the game hides your vitals', () => {
    for (const fit of LOOKS) {
      const html = draw(fit, {}, { vitals: { ...REST, hidden: true } });
      expect(words(html), fit.style).toBe('Health ? / ? Mana ? / ? Moves ? / ?');
      expect(html, fit.style).not.toContain('vitals-look-fill');
      expect(html, fit.style).not.toContain('vitals-chart-line');
      expect(html, fit.style).not.toContain('is-low');
    }
  });

  it('holds its height and says so while it waits for your vitals', () => {
    for (const fit of LOOKS) {
      const html = draw(fit, {}, { vitals: null });
      expect(words(html), fit.style).toBe('Vitals appear when you log in.');
      expect(html, fit.style).toMatch(/--vitals-min-height:1\d\dpx/);
    }
  });

  it('follows Values', () => {
    expect(words(draw(HEALTH_FIRST, { values: 'percent' }))).toBe('Health 87% Mana 86% Moves 96%');
    expect(words(draw(FULL_BARS, { values: 'current' }))).toBe('Health 612 Mana 801 Moves 412');
  });

  it('leaves the part a hit took pale beside the fill', () => {
    const hits: HitViews = { hp: { fill: 60, ghost: 80, draining: false, peak: null } };
    for (const fit of LOOKS) {
      const html = draw(fit, { hit: true }, { hits });
      expect(html, fit.style).toContain('vitals-look-gone vitals-ghost');
      expect(html, fit.style).toContain('left:60%;width:20%');
    }
  });

  it('says how tall each chart starts, so a taller pane can add to it', () => {
    expect(draw(HEALTH_FIRST)).toContain('data-grows-from="36"');
    expect(draw(ONE_CHART)).toContain('data-grows-from="82"');
    expect(draw(FULL_BARS)).not.toContain('data-grows-from');
  });
});
