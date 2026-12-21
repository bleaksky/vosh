import { act, createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { LuaBlock, LuaPane } from '../../ipc/panes';
import type { PluginRow } from '../../ipc/scripts';
import { findTheme, themeTokens } from '../../theme/themes';
import { chatInks } from '../chat/chatColors';
import { PaneLeafContext } from '../paneActions';
import type { PaneLeaf } from '../paneLayout';
import { FakeDocument, FakeElement } from '../../test/fakeDom';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { LuaButtons, LuaPane as LuaPaneLeaf, LuaPaneView } from './LuaPane';
import { chartPaths } from './chartPaths';
import { pixelGlyphs } from '../../ui/pixelGlyphs';

// The stores behind the header and its menu reach the Tauri bridge when
// they start. The view draws from plain values and never calls it.
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));
// What the session holds for the pane and its plugin, and the leaf
// writes the pane makes, for the tests that mount the whole pane.
const session = vi.hoisted(() => ({
  pane: undefined as LuaPane | undefined,
  rows: null as PluginRow[] | null,
}));
vi.mock('../../stores/session/luaPanesStore', async (actual) => ({
  ...(await actual<typeof import('../../stores/session/luaPanesStore')>()),
  useLuaPane: () => session.pane,
}));
vi.mock('../../stores/session/pluginRowsStore', async (actual) => ({
  ...(await actual<typeof import('../../stores/session/pluginRowsStore')>()),
  usePluginRows: () => session.rows,
}));
const updateLeafProps = vi.hoisted(() => vi.fn());
vi.mock('../paneActions', async (actual) => ({
  ...(await actual<typeof import('../paneActions')>()),
  updateLeafProps,
}));
// The last button drawn, so a test can press it.
const pressed = vi.hoisted(() => ({ onClick: undefined as (() => void) | undefined }));
vi.mock('../../ui/Button', async (actual) => {
  const real = await actual<typeof import('../../ui/Button')>();
  return {
    ...real,
    Button: (props: ComponentProps<typeof real.Button>) => {
      pressed.onClick = props.onClick as () => void;
      return createElement(real.Button, props);
    },
  };
});

const theme = findTheme('kanso-zen');
const palette = theme.xterm;
const ground = themeTokens(theme);

const leaf: PaneLeaf = {
  id: 'leaf-weather',
  pane: 'lua',
  weight: 1,
  props: { plugin: 'weather_pane', id: 'weather', title: 'Weather' },
};

const weather = (blocks: LuaBlock[]): LuaPane => ({
  plugin: 'weather_pane',
  id: 'weather',
  title: 'Weather',
  meta: 'Coastal North',
  blocks,
});

const plugin = (patch: Partial<PluginRow>): PluginRow => ({
  name: 'weather_pane',
  version: '1.0.0',
  author: 'Orla',
  description: '',
  entry: 'main.lua',
  on: true,
  stopped: null,
  loaded_ms: null,
  misnamed: false,
  ...patch,
});

function draw(pane: LuaPane | undefined, row: PluginRow | null | undefined = plugin({})) {
  return renderToStaticMarkup(
    <PaneLeafContext.Provider value={leaf}>
      <LuaPaneView
        plugin="weather_pane"
        title="Weather"
        pane={pane}
        row={row}
        palette={palette}
        ground={ground}
        onClose={close}
      />
    </PaneLeafContext.Provider>,
  );
}
const close = vi.fn();

const body = (html: string) => html.slice(html.indexOf('class="pane-body"'));

describe('LuaPaneView', () => {
  it('draws the title, the meta and a row for each label and value', () => {
    const html = draw(
      weather([
        { kind: 'row', label: 'Sky', value: 'rainy' },
        { kind: 'row', label: 'Temperature', value: '60 F' },
      ]),
    );
    expect(html).toContain('<h2 class="pane-label">Weather</h2>');
    expect(html).toContain('<span class="pane-meta">Coastal North</span>');
    expect(body(html)).toContain(
      '<li class="pane-row"><span class="pane-row-name">Sky</span><span class="pane-row-value">rainy</span></li>',
    );
    expect(body(html)).toContain('<span class="pane-row-value">60 F</span>');
  });

  it('fills a gauge with its value over its max, clamped', () => {
    const pct = (value: number, max: number) => {
      const html = draw(weather([{ kind: 'gauge', label: 'Moves', value, max }]));
      return [
        html.match(/pane-member-fill" style="width:(\d+)%"/)?.[1],
        html.match(/pane-member-pct">(\d+)%</)?.[1],
      ];
    };
    expect(pct(30, 40)).toEqual(['75', '75']);
    expect(pct(50, 40)).toEqual(['100', '100']);
    expect(pct(-5, 40)).toEqual(['0', '0']);
    expect(pct(5, 0)).toEqual(['0', '0']);
  });

  it('paints a gauge in the color and the track its plugin picked', () => {
    const html = draw(
      weather([
        { kind: 'gauge', label: 'Beast', value: 55, max: 110, color: '#3b6fd4', track: '#5b2a86' },
        { kind: 'gauge', label: 'Mana', value: 1, max: 2, color: 1, track: 208 },
        { kind: 'gauge', label: 'Moves', value: 1, max: 2 },
      ]),
    );
    expect(html).toContain(
      '<span class="pane-member-meter" style="background:#5b2a86" aria-hidden="true">' +
        '<span class="pane-member-fill" style="width:50%;background:#3b6fd4"></span>',
    );
    // An index under 16 takes your theme's color, and one past it the
    // fixed color of the 256 palette.
    expect(html).toContain(
      `<span class="pane-member-meter" style="background:#ff8700" aria-hidden="true">` +
        `<span class="pane-member-fill" style="width:50%;background:${palette.red}"></span>`,
    );
    expect(html).toContain(
      '<span class="pane-member-meter" aria-hidden="true">' +
        '<span class="pane-member-fill" style="width:50%"></span>',
    );
  });

  it('shows a gauge value, its own words or nothing, in one column', () => {
    const html = body(
      draw(
        weather([
          { kind: 'gauge', label: 'Beast', value: 25, max: 110 },
          { kind: 'gauge', label: 'Beast', value: 25.26, max: 110, show: 'value' },
          { kind: 'gauge', label: 'Beast', value: 25, max: 110, show: 'text', text: 'novice' },
          { kind: 'gauge', label: 'Beast', value: 25, max: 110, show: 'none' },
        ]),
      ),
    );
    const words = [...html.matchAll(/pane-lua-gauge-words" style="width:(\d+)ch">([^<]*)</g)].map(
      (m) => [m[1], m[2]],
    );
    // The longest words, 25.3 / 110, set the width of all four.
    expect(words).toEqual([
      ['10', '23%'],
      ['10', '25.3 / 110'],
      ['10', 'novice'],
      ['10', ''],
    ]);
    expect(html).not.toContain('pane-member-pct');
    expect(html.match(/class="pane-row pane-lua-gauge-free"/g)).toHaveLength(4);
  });

  it('caps the column at 14 characters and drops it when no gauge shows words', () => {
    const long = body(
      draw(
        weather([
          { kind: 'gauge', label: 'Beast', value: 1, max: 2, show: 'text', text: 'a'.repeat(40) },
        ]),
      ),
    );
    expect(long).toContain('pane-lua-gauge-words" style="width:14ch"');
    const none = body(
      draw(weather([{ kind: 'gauge', label: 'Beast', value: 1, max: 2, show: 'none' }])),
    );
    expect(none).not.toContain('pane-lua-gauge-words');
    expect(none).not.toContain('pane-member-pct');
  });

  it('draws a row on the color its plugin gave it, in words that read on it', () => {
    const html = body(
      draw(
        weather([
          { kind: 'row', label: 'Chest', value: 'Damage', color: '#2e7d32' },
          { kind: 'row', label: 'Kidneys', value: 'Poison', color: '#ffff4d' },
          { kind: 'row', label: 'Sky', value: 'rainy' },
        ]),
      ),
    );
    expect(html).toContain(
      '<li class="pane-row pane-lua-tinted" style="--row-tint:#2e7d32;--row-on:#ffffff">' +
        '<span class="pane-row-name">Chest</span><span class="pane-row-value">Damage</span></li>',
    );
    expect(html).toContain('style="--row-tint:#ffff4d;--row-on:#000000"');
    expect(html).toContain('<li class="pane-row"><span class="pane-row-name">Sky</span>');
  });

  it('draws a bar gauge with its label and words inside, once for each ground', () => {
    const html = body(
      draw(
        weather([
          {
            kind: 'gauge',
            label: 'Beast',
            value: 55,
            max: 110,
            bar: true,
            color: '#3b6fd4',
            track: '#c0c0c0',
            show: 'value',
          },
        ]),
      ),
    );
    expect(html).toContain(
      '<li class="pane-row pane-lua-bar" style="--bar-pct:50%;--bar-fill:#3b6fd4;' +
        '--bar-on-fill:#ffffff;--bar-track:#c0c0c0;--bar-on-track:#000000">',
    );
    const words =
      '<span class="pane-lua-bar-name">Beast</span>' +
      '<span class="pane-lua-bar-words">55 / 110</span></span>';
    expect(html).toContain(`<span class="pane-lua-bar-text">${words}`);
    // The copy clipped to the full part stays out of a screen reader.
    expect(html).toContain(`<span class="pane-lua-bar-text is-over" aria-hidden="true">${words}`);
    expect(html).not.toContain('pane-member-meter');
  });

  it('keeps a plain bar on the pane tones, and its words out of the thin gauges column', () => {
    const html = body(
      draw(
        weather([
          {
            kind: 'gauge',
            label: 'Beast',
            value: 1,
            max: 4,
            bar: true,
            show: 'text',
            text: 'novice',
          },
          { kind: 'gauge', label: 'Elf', value: 1, max: 4, bar: true, show: 'none' },
          { kind: 'gauge', label: 'Moves', value: 1, max: 4 },
        ]),
      ),
    );
    expect(html).toContain('<li class="pane-row pane-lua-bar" style="--bar-pct:25%">');
    expect(html).toContain('<span class="pane-lua-bar-words">novice</span>');
    // A bar with no words draws its name alone.
    expect(html).toContain(
      '<span class="pane-lua-bar-text"><span class="pane-lua-bar-name">Elf</span></span>',
    );
    // The thin gauge keeps the percent column, since no thin gauge shows words.
    expect(html).toContain('<span class="pane-member-pct">25%</span>');
  });

  it('draws a row of buttons, pressed, tinted and resting', () => {
    const html = body(
      draw(
        weather([
          {
            kind: 'buttons',
            buttons: [
              { label: 'Sneak', pressed: true, color: '#3b6fd4', click: 7 },
              { label: 'Hide', pressed: false, color: '#f5e663', click: 8 },
              { label: 'Scan', pressed: false, click: 9 },
              { label: '<b>Rest</b>', pressed: false },
            ],
          },
        ]),
      ),
    );
    expect(html).toContain('<li class="pane-lua-buttons">');
    // Pressed says so, and its words take white on the dark tint.
    expect(html).toContain(
      '<button type="button" class="pane-lua-button is-pressed" ' +
        'style="--button-tint:#3b6fd4;--button-on:#ffffff" aria-pressed="true">Sneak</button>',
    );
    // A light tint takes black words once pressed.
    expect(html).toContain('style="--button-tint:#f5e663;--button-on:#000000">Hide</button>');
    expect(html).toContain('<button type="button" class="pane-lua-button">Scan</button>');
    // A button with nothing to run rests, and its label stays text.
    expect(html).toContain(
      '<button type="button" class="pane-lua-button" disabled="">&lt;b&gt;Rest&lt;/b&gt;</button>',
    );
  });

  it('sends the id of the button you click, and nothing for one that rests', () => {
    const invoke = vi.mocked(tauriInvoke);
    invoke.mockClear();
    const row = LuaButtons({
      buttons: [
        { label: 'Sneak', pressed: false, click: 7 },
        { label: 'Rest', pressed: false },
      ],
      palette,
    });
    const [sneak, rest] = (row.props as { children: { props: { onClick?: () => void } }[] })
      .children;
    sneak.props.onClick?.();
    expect(invoke).toHaveBeenCalledWith('lua_pane_click', { click: 7, session: undefined });
    expect(rest.props.onClick).toBeUndefined();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('keeps markup in a line as text', () => {
    const html = draw(weather([{ kind: 'line', text: '<b>loud</b> & clear' }]));
    expect(html).toContain('&lt;b&gt;loud&lt;/b&gt; &amp; clear');
    expect(html).not.toContain('<b>');
  });

  it('draws {red} in the red ink and the rest in the pane color', () => {
    const red = chatInks(palette, ground).red.color;
    const html = draw(weather([{ kind: 'line', text: 'The sky is {red}burning{reset} now.' }]));
    expect(html).toContain(`<span style="color:${red}">burning</span>`);
    expect(html).toContain('<span>The sky is </span>');
    expect(html).toContain('<span> now.</span>');
  });

  it('draws a rule as a hairline', () => {
    expect(draw(weather([{ kind: 'rule' }]))).toContain(
      '<li class="pane-lua-rule" role="separator"></li>',
    );
  });

  it('says how to fill the pane while its plugin is off', () => {
    expect(body(draw(undefined, plugin({ on: false })))).toContain(
      'This pane fills when weather_pane is on. Turn it on under Scripts in Settings.',
    );
  });

  it('says Vosh stopped the plugin', () => {
    expect(body(draw(undefined, plugin({ stopped: 'time' })))).toContain(
      'Vosh stopped weather_pane. Save it under Scripts in Settings or restart Vosh to fill this pane.',
    );
  });

  it('offers to close the pane of a plugin you removed', () => {
    const html = body(draw(undefined, null));
    expect(html).toContain('You removed weather_pane, so nothing fills this pane.');
    expect(html).toContain('class="btn">Close the pane</button>');
    pressed.onClick?.();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('leaves the body empty while a plugin that is on has not drawn the pane', () => {
    expect(body(draw(undefined))).toBe('class="pane-body"></div>');
    expect(body(draw(undefined, undefined))).toBe('class="pane-body"></div>');
  });
});

describe('LuaPane', () => {
  const doc = new FakeDocument();
  let createRoot: typeof import('react-dom/client').createRoot;
  const unmounts: (() => Promise<void>)[] = [];

  beforeAll(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      document: doc,
      location: { protocol: 'about:' },
      HTMLIFrameElement: class {},
      addEventListener() {},
      removeEventListener() {},
    });
    vi.stubGlobal('navigator', { userAgent: 'node', platform: '' });
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('HTMLElement', FakeElement);
    // The theme hooks watch the page for a theme change, which these
    // tests never make.
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    // React DOM checks for a DOM once, when it loads.
    ({ createRoot } = await import('react-dom/client'));
  });

  afterEach(async () => {
    for (const unmount of unmounts.splice(0)) await unmount();
    session.pane = undefined;
    session.rows = null;
    updateLeafProps.mockClear();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  /** Mount the pane in `saved`, a leaf that keeps the title it saved. */
  async function mount(saved: PaneLeaf) {
    const root = createRoot(doc.createElement('div') as unknown as HTMLElement);
    await act(async () => {
      root.render(
        <PaneLeafContext.Provider value={saved}>
          <LuaPaneLeaf />
        </PaneLeafContext.Provider>,
      );
    });
    unmounts.push(async () => {
      await act(async () => root.unmount());
    });
  }

  it('saves the title its plugin draws now into the leaf', async () => {
    session.pane = { ...weather([]), title: 'Weather at sea' };
    session.rows = [plugin({})];
    await mount(leaf);
    expect(updateLeafProps).toHaveBeenCalledTimes(1);
    expect(updateLeafProps).toHaveBeenCalledWith('leaf-weather', { title: 'Weather at sea' });
  });

  it('saves the title of a pane added by split, which has none yet', async () => {
    session.pane = weather([]);
    await mount({ ...leaf, props: { plugin: 'weather_pane', id: 'weather' } });
    expect(updateLeafProps).toHaveBeenCalledWith('leaf-weather', { title: 'Weather' });
  });

  it('leaves the leaf alone when the title matches or the plugin draws nothing', async () => {
    session.pane = weather([]);
    session.rows = [plugin({})];
    await mount(leaf);
    session.pane = undefined;
    session.rows = [plugin({ on: false })];
    await mount(leaf);
    expect(updateLeafProps).not.toHaveBeenCalled();
  });
});

describe('marks, charts and digits in a Lua pane', () => {
  it('draws a gauge with ticks or dashes in the meter place, with its percent', () => {
    const html = body(
      draw(
        weather([
          { kind: 'gauge', label: 'Hp', value: 3, max: 4, marks: 'ticks' },
          { kind: 'gauge', label: 'Mp', value: 1, max: 4, marks: 'dashes', color: '#3b6fd4' },
        ]),
      ),
    );
    expect(html).toContain('<span class="vitals-ticks">');
    expect(html).toContain('class="pane-lua-marks" style="--marks-ink:#3b6fd4"');
    expect(html.match(/class="vitals-dash[ "]/g)?.length).toBeGreaterThan(0);
    expect(html).toContain('<span class="pane-member-pct">75%</span>');
    expect(html).toContain('<span class="pane-member-pct">25%</span>');
    expect(html).not.toContain('pane-member-meter');
  });

  it('draws a chart as a line over a dithered area', () => {
    const html = body(
      draw(weather([{ kind: 'chart', label: 'Health', values: [100, 50, 75], max: 100 }])),
    );
    expect(html).toContain('<span class="pane-row-name">Health</span>');
    expect(html).toContain('class="vitals-trace-dither"');
    expect(html).toContain('class="pane-lua-chart-line" d="M0 1 L50 20.5 L100 10.75"');
    expect(chartPaths([], 100)).toEqual({ line: '', area: '' });
    expect(chartPaths([20], 40).line).toBe('M0 20.5 L100 20.5');
  });

  it('draws digits in large pixels that read as the number', () => {
    const html = body(draw(weather([{ kind: 'digits', label: 'Tick', value: 42, color: 2 }])));
    expect(html).toContain('role="img" aria-label="42"');
    expect(html.match(/class="pixel-glyph"/g)).toHaveLength(2);
    expect(pixelGlyphs('1')[0].filter(Boolean)).toHaveLength(8);
    expect(pixelGlyphs('8s')).toHaveLength(1);
  });
});
