import { act, createElement, useState } from 'react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UiConfig, UiFields } from '../../ipc/uiConfig';
import { FakeDocument, FakeElement, findAll } from '../../test/fakeDom';
import type { SettingsPageProps } from '../pageTypes';
import type { VitalsPage as PageType } from './VitalsPage';

// The Vitals page, mounted for real into the stand in for the DOM in
// src/test/fakeDom.ts, so a test can click a vital, move it and change a
// row. Each vital stands 100 px under the one before, wherever it draws.

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve(undefined)) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));
// The theme and the panel layout come from the window's stores, which
// a test holds still: Kanso Zen and a 300 pt panel.
vi.mock('../../theme/useActiveTheme', async () => {
  const { findTheme } = await import('../../theme/themes');
  return { useActiveTheme: () => findTheme('kanso-zen') };
});
vi.mock('../../panel/panelLayoutStore', async (actual) => ({
  ...(await actual<typeof import('../../panel/panelLayoutStore')>()),
  usePanelLayout: () => null,
  panelWidthOf: () => 300,
}));
// Each choice the page saves, in order.
const saves = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('../useSettingsAutoSave', () => ({
  useSettingsAutoSave: (setConfig: (next: (c: UiConfig | null) => UiConfig | null) => void) => ({
    update: (patch: UiFields) => {
      saves.list.push(patch);
      setConfig((c) => c && { ...c, ...patch });
    },
  }),
}));

const doc = new FakeDocument();
type Listener = (e: unknown) => void;
const listeners = new Map<string, Set<Listener>>();
let VitalsPage: typeof PageType;
let createRoot: typeof import('react-dom/client').createRoot;
let normalizeUiConfig: typeof import('../../ipc/uiConfig').normalizeUiConfig;

const classes = (el: FakeElement) => (el.getAttribute('class') ?? '').split(' ');

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    document: doc,
    location: { protocol: 'about:' },
    HTMLIFrameElement: class {},
    addEventListener(type: string, listener: Listener) {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
    },
    removeEventListener: (type: string, listener: Listener) =>
      void listeners.get(type)?.delete(listener),
    matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
  });
  vi.stubGlobal('navigator', { userAgent: 'node', platform: 'Linux x86_64' });
  vi.stubGlobal('getComputedStyle', () => ({
    paddingLeft: '0px',
    paddingRight: '0px',
    getPropertyValue: () => '',
  }));
  class NoObserver {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal('MutationObserver', NoObserver);
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0));
  vi.stubGlobal('CSS', { escape: (s: string) => s, supports: () => false });
  vi.stubGlobal('HTMLInputElement', FakeElement);
  Object.defineProperty(FakeElement.prototype, 'dataset', {
    configurable: true,
    get(this: FakeElement) {
      return { vital: this.getAttribute('data-vital') };
    },
  });
  Object.assign(FakeElement.prototype, {
    querySelector: () => null,
    querySelectorAll(this: FakeElement) {
      return findAll(this, (el) => el.hasAttribute('data-vital'));
    },
    // The preview is 300 by 400. A vital's place follows its turn.
    getBoundingClientRect(this: FakeElement) {
      const vital = this.getAttribute('data-vital');
      if (vital === null) return rect(0, 400);
      const [frame] = findAll(doc.body, (el) => classes(el).includes('st-vitals-frame'));
      const drawn = findAll(frame, (el) => el.hasAttribute('data-vital'));
      return rect(drawn.indexOf(this) * 100, 90);
    },
  });
  ({ createRoot } = await import('react-dom/client'));
  ({ VitalsPage } = await import('./VitalsPage'));
  ({ normalizeUiConfig } = await import('../../ipc/uiConfig'));
});

const rect = (top: number, height: number) => ({
  left: 0,
  right: 300,
  width: 300,
  top,
  height,
  bottom: top + height,
});

afterAll(() => {
  Reflect.deleteProperty(FakeElement.prototype, 'dataset');
  vi.unstubAllGlobals();
});

beforeEach(() => {
  saves.list.length = 0;
});

const config = (patch: Partial<UiConfig> = {}): UiConfig => ({
  ...normalizeUiConfig({
    theme: 'kanso-zen',
    auto_update: false,
    font_family: 'Menlo',
    font_size: 14,
    tracked_affects: [],
    enabled_presets: [],
    vitals_style: 'health_first',
  }),
  ...patch,
});

/** The React props of `el`. */
function props(el: FakeElement): Record<string, (e?: unknown) => void> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$')) ?? '';
  return (el as unknown as Record<string, Record<string, (e?: unknown) => void>>)[key];
}

/** Open the page on `patch`, at the row `anchor` when a link names one. */
async function open(patch: Partial<UiConfig> = {}, anchor?: string) {
  let now = config(patch);
  let send: ((anchor: string) => void) | null = null;
  function Host() {
    const [cfg, setCfg] = useState<UiConfig | null>(now);
    const [at, setAt] = useState({ anchor, navSeq: 0 });
    if (cfg) now = cfg;
    send = (next) => setAt((was) => ({ anchor: next, navSeq: was.navSeq + 1 }));
    const page: SettingsPageProps = {
      config: cfg,
      setConfig: setCfg,
      target:
        at.anchor === undefined ? { group: 'vitals' } : { group: 'vitals', anchor: at.anchor },
      navSeq: at.navSeq,
      onError: () => undefined,
      pathB: false,
      navigate: () => undefined,
      setLeaveGuard: () => undefined,
    };
    return createElement(VitalsPage, page);
  }
  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  await act(async () => root.render(createElement(Host)));
  const all = (match: (el: FakeElement) => boolean) => findAll(container, match);
  const named = (name: string) => {
    const [el] = all(
      (e) =>
        (e.nodeName === 'BUTTON' || e.nodeName === 'INPUT') &&
        (e.getAttribute('aria-label') === name || e.textContent === name),
    );
    if (!el) throw new Error(`found no ${name}`);
    return el;
  };
  return {
    all,
    named,
    text: () => container.textContent,
    labels: () => all((el) => classes(el).includes('st-row-label')).map((el) => el.textContent),
    titles: () => all((el) => classes(el).includes('st-section-title')).map((e) => e.textContent),
    /** The vitals of the preview in order, `*` after the picked one. */
    spots: () =>
      all((el) => classes(el).includes('st-vitals-spot')).map(
        (el) =>
          `${el.getAttribute('aria-label')}${el.getAttribute('aria-pressed') === 'true' ? '*' : ''}`,
      ),
    click: (name: string) => act(async () => props(named(name)).onClick({})),
    fire: (name: string, handler: string, event: unknown) =>
      act(async () => props(named(name))[handler](event)),
    goTo: (next: string) => act(async () => send?.(next)),
    now: () => now,
    async close() {
      await act(async () => root.unmount());
      doc.body.removeChild(container);
    },
  };
}

/** Send every window listener for `type` the event. */
const windowEvent = (type: string, event: unknown) =>
  act(async () => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
  });

const VITAL_ROWS = [
  'Meter',
  'Show the last minute',
  'Size',
  'Width',
  'Number',
  'Color',
  'Warnings',
];
const ALL_ROWS = [
  'Show each hit',
  'Show your vitals in',
  'Hide vitals while your prompt is pinned',
  'Color by how full',
  'Theme colors only',
];

describe('the Vitals page', () => {
  it('starts on your first vital, with its rows and the rows for all your vitals', async () => {
    const page = await open();
    expect(page.titles()).toEqual(['Your vitals', 'Health', 'All vitals']);
    expect(page.spots()).toEqual(['Health*', 'Mana', 'Moves']);
    expect(page.labels()).toEqual(['Show health', ...VITAL_ROWS, ...ALL_ROWS]);
    expect(page.text()).toContain('Click a vital to change it. Drag a vital to move it.');
    await page.close();
  });

  it('shows the rows of the vital you click, and changes that vital alone', async () => {
    const page = await open();
    await page.click('Mana');
    expect(page.spots()).toEqual(['Health', 'Mana*', 'Moves']);
    expect(page.titles()[1]).toBe('Mana');
    const [orb] = page.all((el) => el.nodeName === 'INPUT' && el.value === 'orb');
    await act(async () => props(orb).onChange({}));
    expect(saves.list).toEqual([{ vitals_each: { mana: { meter: 'orb' } } }]);
    // The meter the design uses puts the vital back on the design.
    const [line] = page.all((el) => el.nodeName === 'INPUT' && el.value === 'line');
    await act(async () => props(line).onChange({}));
    expect(page.now().vitals_each).toEqual({});
    await page.close();
  });

  it('shows the characters row for Blocks alone', async () => {
    const page = await open({ vitals_each: { hp: { meter: 'blocks' } } });
    expect(page.labels()).toContain('Characters for Blocks');
    await page.click('Mana');
    expect(page.labels()).not.toContain('Characters for Blocks');
    await page.close();
  });

  it('hides a vital and offers it back under the preview', async () => {
    const page = await open({ vitals_off: ['mana'] });
    expect(page.spots()).toEqual(['Health*', 'Moves']);
    await page.click('Show mana');
    expect(saves.list).toEqual([{ vitals_off: [] }]);
    expect(page.spots()).toEqual(['Health', 'Mana*', 'Moves']);
    await page.close();
  });

  it('keeps the switch of a vital you hide on the page', async () => {
    const page = await open({ vitals_off: ['hp', 'mana', 'move', 'opponent'] });
    expect(page.text()).toContain('You hid all your vitals.');
    expect(page.labels()).toEqual(['Show health', ...ALL_ROWS]);
    await page.close();
  });

  it('brings your opponent with In a fight, and leaves it with the fight', async () => {
    const page = await open();
    await page.click('In a fight');
    expect(page.spots()).toContain('Your opponent');
    await page.click('Your opponent');
    expect(page.labels()).toEqual([
      'Show your opponent',
      'Show your opponent as',
      'Position',
      ...ALL_ROWS,
    ]);
    await page.click('Now');
    expect(page.titles()[1]).toBe('Health');
    await page.close();
  });

  it('opens what holds the row of a link', async () => {
    const page = await open({}, 'opponent-fight');
    expect(page.titles()[1]).toBe('Your opponent');
    await page.goTo('meter');
    expect(page.titles()[1]).toBe('Health');
    await page.goTo('style');
    expect(page.titles()).toEqual(['Start from a design']);
    await page.goTo('vitals-glyphs');
    expect(page.text()).toContain('Select the meter Blocks to use these characters.');
    await page.close();
  });

  it('keeps only the rows the status line uses while it shows your vitals', async () => {
    const page = await open({ vitals_place: 'status', status_style: 'compact' });
    expect(page.labels()).toEqual([
      'Show health',
      'Number',
      'Color',
      'Warnings',
      'Show each hit',
      'Show your vitals in',
      'Status line style',
      'Hide vitals while your prompt is pinned',
      'Color by how full',
      'Theme colors only',
    ]);
    expect(page.text()).toContain('The Compact status line does not show this.');
    await page.close();
  });

  it('holds your text under Text', async () => {
    const page = await open({ vitals_style: 'text' });
    expect(page.titles()).toEqual(['Your vitals', 'All vitals']);
    expect(page.labels()).toEqual([
      'Your vitals text',
      'Show your vitals in',
      'Hide vitals while your prompt is pinned',
    ]);
    await page.close();
  });

  it('puts every change back with Reset to default, and keeps your design', async () => {
    const page = await open({
      vitals_style: 'dials',
      vitals_each: { hp: { meter: 'orb' } },
      vitals_order: ['move', 'hp', 'mana'],
    });
    expect(page.named('Reset to default').hasAttribute('disabled')).toBe(false);
    await page.click('Reset to default');
    expect(page.now()).toMatchObject({
      vitals_style: 'dials',
      vitals_each: {},
      vitals_order: ['hp', 'mana', 'move'],
    });
    expect(page.named('Reset to default').hasAttribute('disabled')).toBe(true);
    await page.close();
  });

  it('shows the designs, saves the one you use, and Cancel saves nothing', async () => {
    const page = await open({ vitals_each: { hp: { meter: 'orb', warn: 50 } } });
    await page.click('Start from a design…');
    expect(page.titles()).toEqual(['Start from a design']);
    await page.click('Cancel');
    expect(saves.list).toEqual([]);
    await page.click('Start from a design…');
    const [dials] = page.all((el) => el.nodeName === 'INPUT' && el.value === 'dials');
    await act(async () => props(dials).onChange({}));
    expect(saves.list).toEqual([]);
    await page.click('Use this design');
    expect(saves.list).toEqual([{ vitals_style: 'dials', vitals_each: { hp: { warn: 50 } } }]);
    expect(page.titles()[0]).toBe('Your vitals');
    await page.close();
  });
});

describe('moving a vital', () => {
  const press = (y: number) => ({ button: 0, clientX: 150, clientY: y });

  it('drops it where you let go, and shows the new order as you drag', async () => {
    const page = await open();
    await page.fire('Moves', 'onPointerDown', press(245));
    await windowEvent('pointermove', press(243));
    expect(page.spots()).toEqual(['Health*', 'Mana', 'Moves']);
    await windowEvent('pointermove', press(40));
    expect(page.spots()).toEqual(['Moves', 'Health*', 'Mana']);
    expect(saves.list).toEqual([]);
    await windowEvent('pointerup', press(40));
    expect(saves.list).toEqual([{ vitals_order: ['move', 'hp', 'mana'] }]);
    // The vital you moved is the one the rows change now.
    expect(page.spots()).toEqual(['Moves*', 'Health', 'Mana']);
    expect(page.text()).toContain('Moves, moved to 1 of 3');
    expect(listeners.get('pointermove')?.size).toBe(0);
    await page.close();
  });

  it('puts it back on Escape', async () => {
    const page = await open();
    await page.fire('Moves', 'onPointerDown', press(245));
    await windowEvent('pointermove', press(40));
    await windowEvent('keydown', {
      key: 'Escape',
      preventDefault() {},
      stopPropagation() {},
      target: null,
    });
    expect(page.spots()).toEqual(['Health*', 'Mana', 'Moves']);
    await windowEvent('pointerup', press(40));
    expect(saves.list).toEqual([]);
    await page.close();
  });

  it('moves it past the vitals that show with Shift and an arrow key', async () => {
    const page = await open({ vitals_off: ['mana'] });
    const key = (name: string, shiftKey: boolean) => ({ key: name, shiftKey, preventDefault() {} });
    await page.fire('Health', 'onKeyDown', key('ArrowDown', false));
    await page.fire('Health', 'onKeyDown', key('ArrowUp', true));
    expect(saves.list).toEqual([]);
    await page.fire('Health', 'onKeyDown', key('ArrowDown', true));
    expect(page.spots()).toEqual(['Moves', 'Health*']);
    expect(page.text()).toContain('Health, moved to 2 of 2');
    await page.close();
  });
});

describe('the color of a vital', () => {
  it('names the color, and rests under Color by how full', async () => {
    const page = await open({ vitals_colors: { hp: 12 } });
    expect(page.named('Color for Health, Bright blue').hasAttribute('disabled')).toBe(false);
    await page.close();
    const full = await open({ vitals_by_fill: true });
    expect(full.named('Color for Health, Default').hasAttribute('disabled')).toBe(true);
    await full.close();
  });

  it('shows a hex field for a color of your own, and not under Theme colors only', async () => {
    const page = await open({ vitals_hex: { hp: '#3b6fd4' } });
    expect(page.named('Hex color for Health').value).toBe('#3b6fd4');
    expect(page.named('Color for Health, Custom')).toBeDefined();
    await page.close();
    const theme = await open({ vitals_hex: { hp: '#3b6fd4' }, vitals_theme_only: true });
    expect(() => theme.named('Hex color for Health')).toThrow();
    expect(theme.text()).toContain('Your own colors come back when you turn this off.');
    await theme.close();
  });
});
