import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { normalizeUiConfig, type UiConfig } from '../../ipc/uiConfig';
import { nextVitals } from '../../stores/gmcp/vitalsStore';
import { VITALS_DESIGNS, vitalsStylePick } from '../../panel/vitalsView';
import { findTheme, themeTokens } from '../../theme/themes';
import { panelInks } from './usePanelVitals';
import { VitalsDesigns } from './VitalsDesigns';
import { arrowPick, galleryVitals, movedTo, OFFLINE, SAMPLE_VITALS, tileFit } from './vitalsStyles';

// Start from a design under Settings, Vitals, and the pure half of the
// page: the arrow keys, the sample numbers and the width of a tile.

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));
vi.mock('../../theme/useActiveTheme', async () => {
  const { findTheme: find } = await import('../../theme/themes');
  return { useActiveTheme: () => find('nord') };
});
vi.mock('../../panel/panelLayoutStore', async (actual) => ({
  ...(await actual<typeof import('../../panel/panelLayoutStore')>()),
  usePanelLayout: () => null,
  panelWidthOf: () => 300,
}));

// The page reads which window it is in from the browser's storage.
beforeAll(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined }));
afterAll(() => vi.unstubAllGlobals());

const config = (patch: Partial<UiConfig> = {}): UiConfig => ({
  ...normalizeUiConfig({
    theme: 'nord',
    auto_update: false,
    font_family: 'Menlo',
    font_size: 14,
    tracked_affects: [],
    enabled_presets: [],
  }),
  ...patch,
});

const draw = (patch: Partial<UiConfig> = {}) =>
  renderToStaticMarkup(
    <VitalsDesigns config={config(patch)} onUse={() => undefined} onCancel={() => undefined} />,
  );

/** Each radio's design and whether it is checked, in order. */
const radios = (html: string) =>
  [...html.matchAll(/<input[^>]*type="radio"([^>]*)\/>/g)].map(([all]) => {
    const value = /value="([^"]*)"/.exec(all)?.[1];
    return `${value}${all.includes('checked=""') ? ' checked' : ''}`;
  });

/** Each tile's name and its mark, in order. */
const names = (html: string) =>
  [...html.matchAll(/<span class="st-vitals-name">(.*?)<\/span><\/label>/g)].map((m) =>
    m[1].replace(/<[^>]+>/g, ' ').trim(),
  );

describe('Start from a design', () => {
  it('shows the twelve designs, the three looks first', () => {
    const html = draw();
    expect(names(html)).toEqual([
      'Health first',
      'Full bars',
      'One chart',
      'Rows',
      'Gauges',
      'One line',
      'Ledger',
      'Classic',
      'Inset',
      'Dials',
      'Rings',
      'Text',
    ]);
    expect(html).toContain('data-st-anchor="style"');
    expect(html).toContain('<legend class="visually-hidden">Design</legend>');
  });

  it('checks the design you play', () => {
    expect(radios(draw())).toContain('rows checked');
    expect(radios(draw({ vitals_density: 'line' }))).toContain('line checked');
    expect(radios(draw({ vitals_density: 'line', vitals_style: 'gauges' }))).toContain(
      'gauges checked',
    );
  });

  it('checks none for a style from before the designs, and waits for a pick', () => {
    const html = draw({ vitals_style: 'orbs' });
    expect(radios(html).filter((r) => r.includes('checked'))).toEqual([]);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Use this design</);
  });

  it('marks the design your 0.7 vitals grew into', () => {
    const html = draw({ vitals_style: 'text', vitals_legacy_style: 'text' });
    expect(names(html)[11]).toBe('Text Yours in 0.7');
    expect(draw()).not.toContain('Yours in 0.7');
  });

  it('draws each tile in its design, whatever you changed for one vital', () => {
    const plain = draw({ vitals_style: 'health_first' });
    const changed = draw({ vitals_style: 'health_first', vitals_each: { hp: { meter: 'orb' } } });
    expect(changed).toBe(plain);
  });

  it('draws the samples offline, with no opponent', () => {
    const html = draw();
    expect(html).toContain('612 / 704');
    expect(html).not.toContain('panel-vitals-row-combat');
  });
});

describe('the colors the tiles draw in', () => {
  const nord = findTheme('nord');
  const inks = (patch: Partial<UiConfig>) =>
    panelInks(config(patch), SAMPLE_VITALS, nord.xterm, themeTokens(nord));

  it('are your own hex colors, as the panel draws them', () => {
    expect(inks({ vitals_hex: { hp: '#3b6fd4' } })).toEqual({ hp: '#3b6fd4' });
  });

  it('leave a hex color out under Theme colors only', () => {
    expect(inks({ vitals_hex: { hp: '#3b6fd4' }, vitals_theme_only: true })).toEqual({});
  });

  it('go by how full each vital is under Color by how full', () => {
    const full = inks({ vitals_by_fill: true });
    expect(Object.keys(full).sort()).toEqual(['hp', 'mana', 'move']);
    expect(inks({ vitals_by_fill: true, vitals_hex: { hp: '#3b6fd4' } })).toEqual(full);
  });
});

describe('a pick', () => {
  it('writes Rows and One line to the density and clears the style', () => {
    expect(vitalsStylePick('rows')).toEqual({ vitals_density: 'rows', vitals_style: null });
    expect(vitalsStylePick('line')).toEqual({ vitals_density: 'line', vitals_style: null });
  });

  it('writes every other style alone and leaves the density as it is', () => {
    for (const style of ['ledger', 'gauges', 'pips', 'text'] as const) {
      expect(vitalsStylePick(style)).toEqual({ vitals_style: style });
    }
  });

  it('sets the status line to match while your vitals sit there, in the styles it draws', () => {
    for (const style of ['classic', 'inset', 'ticks', 'dashes'] as const) {
      expect(vitalsStylePick(style, 'status')).toEqual({
        vitals_style: style,
        status_style: style,
      });
      expect(vitalsStylePick(style, 'panel')).toEqual({ vitals_style: style });
    }
    expect(vitalsStylePick('ladders', 'status')).toEqual({ vitals_style: 'ladders' });
  });
});

describe('the arrow keys', () => {
  const pick = (key: string, value: (typeof VITALS_DESIGNS)[number] | null) =>
    arrowPick(key, value, VITALS_DESIGNS);

  it('move the pick forward with Right and Down and back with Left and Up', () => {
    expect(pick('ArrowRight', 'rows')).toBe('gauges');
    expect(pick('ArrowDown', 'gauges')).toBe('line');
    expect(pick('ArrowLeft', 'gauges')).toBe('rows');
    expect(pick('ArrowUp', 'line')).toBe('gauges');
  });

  it('go around the ends, as in any radio group', () => {
    expect(pick('ArrowRight', 'text')).toBe('health_first');
    expect(pick('ArrowLeft', 'health_first')).toBe('text');
  });

  it('start on the first while none is picked', () => {
    expect(pick('ArrowRight', null)).toBe('health_first');
  });

  it('leave every other key alone', () => {
    expect(pick('Tab', 'rows')).toBeNull();
    expect(pick('Enter', 'rows')).toBeNull();
  });
});

describe('the numbers the tiles draw', () => {
  it('are the samples while no session has your vitals', () => {
    expect(galleryVitals(null)).toBe(OFFLINE);
    expect(galleryVitals({ vitals: null, combat: null }).live).toBe(false);
    expect(SAMPLE_VITALS).toMatchObject({
      hp: 612,
      maxhp: 704,
      mana: 801,
      maxmana: 934,
      move: 412,
      maxmove: 430,
      hidden: false,
    });
  });

  it('are your own once the snapshot answers, low and hidden as the panel reads them', () => {
    const low = galleryVitals({
      vitals: {
        hp: '159',
        maxhp: '1020',
        mana: '310',
        maxmana: '800',
        move: '489',
        maxmove: '930',
      },
      combat: null,
    });
    expect(low.live).toBe(true);
    expect(low.vitals).toEqual(
      nextVitals(null, { hp: 159, maxhp: 1020, mana: 310, maxmana: 800, move: 489, maxmove: 930 }),
    );
    expect(low.vitals.low.hp).toBe(true);
    const hidden = galleryVitals({
      vitals: { hp: 0, maxhp: 0, mana: 0, maxmana: 0, move: 0, maxmove: 0, hidden: true },
      combat: null,
    });
    expect(hidden.vitals.hidden).toBe(true);
  });
});

describe('the tile width', () => {
  it('draws at your panel width and scales it to the tile', () => {
    expect(tileFit(300, 294)).toEqual({ width: 300, scale: 0.98 });
    expect(tileFit(300, 264)).toEqual({ width: 300, scale: 0.88 });
    expect(tileFit(300, 320)).toEqual({ width: 300, scale: 1 });
  });

  it('never scales under three quarters, and draws a wide panel at the width that allows', () => {
    expect(tileFit(420, 264)).toEqual({ width: 352, scale: 0.75 });
  });

  it('draws at the panel width before the tile is measured', () => {
    expect(tileFit(300, 0)).toEqual({ width: 300, scale: 1 });
  });
});

describe('a vital you move', () => {
  it('takes the place it is dropped on, and the others close up', () => {
    expect(movedTo(['hp', 'mana', 'move'], 'move', 0)).toEqual(['move', 'hp', 'mana']);
    expect(movedTo(['hp', 'mana', 'move'], 'hp', 1)).toEqual(['mana', 'hp', 'move']);
  });
});
