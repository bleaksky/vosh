import { describe, expect, it } from 'vitest';
import { normalizeUiConfig, type UiConfig } from '../../ipc/uiConfig';
import { vitalsOptionsOf, type VitalsEach } from '../../ipc/uiConfigVitals';
import { VOSH_VITALS_TEXT } from '../../ipc/vitals';
import {
  canReset,
  changeVital,
  colored,
  resetFields,
  startFrom,
  switched,
  vitalNow,
  withVitals,
} from './vitalsEdit';

// What each choice on the Vitals page saves.

const config = (patch: Partial<UiConfig> = {}): UiConfig => ({
  ...normalizeUiConfig({
    theme: 'nord',
    auto_update: false,
    font_family: 'Menlo',
    font_size: 14,
    tracked_affects: [],
    enabled_presets: [],
    vitals_style: 'health_first',
  }),
  ...patch,
});

describe('one vital', () => {
  it('draws as its design says until you change it', () => {
    const now = vitalNow(config(), 'hp');
    expect(now).toMatchObject({ meter: 'line', size: 'large', width: 'full', minute: true });
    expect(now).toMatchObject({ values: 'current-max', warn: 67, low: 34 });
    expect(vitalNow(config(), 'mana')).toMatchObject({ size: 'small', width: 'half', warn: 0 });
  });

  it('keeps a change for that vital alone', () => {
    const fields = changeVital(config(), 'mana', { meter: 'orb' });
    expect(fields).toEqual({ vitals_each: { mana: { meter: 'orb' } } });
    const next = config({ vitals_each: fields.vitals_each as VitalsEach });
    expect(vitalNow(next, 'mana').meter).toBe('orb');
    expect(vitalNow(next, 'hp').meter).toBe('line');
  });

  it('drops a change that puts the vital back on its design', () => {
    const each: VitalsEach = { mana: { meter: 'orb', size: 'large' } };
    const back = changeVital(config({ vitals_each: each }), 'mana', { meter: 'line' });
    expect(back).toEqual({ vitals_each: { mana: { size: 'large' } } });
    const last = changeVital(config(back), 'mana', { size: 'small' });
    expect(last).toEqual({ vitals_each: {} });
  });

  it('keeps a limit of 0, which turns the warning off', () => {
    const fields = changeVital(config(), 'hp', { warn: 0 });
    expect(fields).toEqual({ vitals_each: { hp: { warn: 0 } } });
    expect(vitalNow(config(fields), 'hp')).toMatchObject({ warn: 0, low: 34 });
  });

  it('reads a vital you hid at the place it would come back to', () => {
    const hidden = config({ vitals_off: ['mana'] });
    expect(vitalNow(hidden, 'mana')).toEqual(vitalNow(config(), 'mana'));
  });
});

describe('a design', () => {
  it('replaces what you changed, and keeps your numbers and limits', () => {
    const each: VitalsEach = {
      hp: { meter: 'orb', minute: false, warn: 50 },
      mana: { size: 'large', width: 'third' },
      move: { values: 'percent' },
    };
    expect(startFrom(config({ vitals_each: each }), 'dials')).toEqual({
      vitals_style: 'dials',
      vitals_each: { hp: { warn: 50 }, move: { values: 'percent' } },
    });
  });

  it('writes Rows and One line to the density', () => {
    expect(startFrom(config(), 'line')).toEqual({
      vitals_density: 'line',
      vitals_style: null,
      vitals_each: {},
    });
  });

  it('sets the status line to match while your vitals show there', () => {
    const status = config({ vitals_place: 'status' });
    expect(startFrom(status, 'inset').status_style).toBe('inset');
    expect(startFrom(status, 'dials').status_style).toBeUndefined();
    expect(startFrom(config(), 'inset').status_style).toBeUndefined();
  });
});

describe('the other choices', () => {
  it('turn a vital on and off once', () => {
    expect(switched([], 'mana', false)).toEqual(['mana']);
    expect(switched(['mana'], 'mana', false)).toEqual(['mana']);
    expect(switched(['mana', 'opponent'], 'mana', true)).toEqual(['opponent']);
  });

  it('hold a theme color or a hex color for a vital, never both', () => {
    const held = { vitals_colors: { hp: 2, mana: 4 }, vitals_hex: { move: '#ff8800' } };
    expect(colored(held, 'hp', '#3b6fd4')).toEqual({
      vitals_colors: { mana: 4 },
      vitals_hex: { move: '#ff8800', hp: '#3b6fd4' },
    });
    expect(colored(held, 'move', 5)).toEqual({
      vitals_colors: { hp: 2, mana: 4, move: 5 },
      vitals_hex: {},
    });
    expect(colored(held, 'mana', null)).toEqual({
      vitals_colors: { hp: 2 },
      vitals_hex: { move: '#ff8800' },
    });
  });
});

describe('Reset to default', () => {
  // What a new install starts with.
  const stock = (patch: Partial<UiConfig> = {}) =>
    config({ vitals_colors: { hp: 2, mana: 4 }, ...patch });

  it('waits until something differs, and leaves your design and place out', () => {
    expect(canReset(stock())).toBe(false);
    expect(canReset(stock({ vitals_colors: { mana: 4, hp: 2 } }))).toBe(false);
    expect(canReset(stock({ vitals_style: 'dials', vitals_place: 'status' }))).toBe(false);
    const changes: Partial<UiConfig>[] = [
      { vitals_colors: {} },
      { vitals_colors: { hp: 2, mana: 12 } },
      { vitals_colors: { hp: 2, mana: 4, move: 3 } },
      { vitals_order: ['move', 'hp', 'mana'] },
      { vitals_off: ['opponent'] },
      { vitals_hit: true },
      { vitals_hex: { hp: '#3b6fd4' } },
      { vitals_theme_only: true },
      { vitals_by_fill: true },
      { vitals_glyphs: 'line' },
      { vitals_each: { hp: { warn: 50 } } },
    ];
    for (const change of changes) expect(canReset(stock(change))).toBe(true);
  });

  it('puts every change back', () => {
    const changed = config({
      vitals_each: { hp: { meter: 'orb' } },
      vitals_off: ['mana'],
      vitals_hit: true,
    });
    const next = { ...changed, ...resetFields(changed) } as UiConfig;
    expect(canReset(next)).toBe(false);
    expect(next.vitals_each).toEqual({});
    expect(next.vitals_colors).toEqual({ hp: 2, mana: 4 });
  });

  it('puts back the text it started from under Text', () => {
    const text = (patch: Partial<UiConfig> = {}) => config({ vitals_style: 'text', ...patch });
    expect(canReset(text({ vitals_colors: { mana: 12 } }))).toBe(false);
    expect(canReset(text({ vitals_text: VOSH_VITALS_TEXT }))).toBe(false);
    expect(canReset(text({ vitals_text: '%hp %mana %move' }))).toBe(true);
    // With a 0.7 template that was on, that template is the default, and
    // Vosh's text is one you picked.
    const legacy = '%hp/%maxhp %mana/%maxmn %move/%maxmv';
    expect(canReset(text({ vitals_legacy_text: legacy }))).toBe(false);
    expect(canReset(text({ vitals_legacy_text: legacy, vitals_text: VOSH_VITALS_TEXT }))).toBe(
      true,
    );
    expect(resetFields(text())).toEqual({ vitals_text: '', vitals_script: null });
  });
});

describe('what the main window saves while Settings is open', () => {
  it('reaches the page: a design, your changes for one vital and where they show', () => {
    const mine = config({ vitals_each: { hp: { meter: 'orb' } } });
    const theirs = config({
      vitals_style: 'dials',
      vitals_place: 'status',
      vitals_hide_when_pinned: false,
      vitals_fight: 'chart',
      vitals_values: 'percent',
    });
    expect(withVitals(mine, vitalsOptionsOf(theirs))).toEqual(theirs);
  });

  it('leaves the page as it is when it holds all of it', () => {
    const mine = config({ vitals_each: { hp: { meter: 'orb' } } });
    expect(withVitals(mine, vitalsOptionsOf(mine))).toBe(mine);
  });
});
