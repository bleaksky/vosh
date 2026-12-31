import { Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_CHANNELS, chatChannelColor, type ChatColors } from './chat/chatColors';
import type { PaneLayout, PaneLeaf, PaneType } from './paneLayout';
import { resetChatColors, setChatColor } from '../ipc/uiConfig';
import { openSettingsTab } from '../lib/settingsLink';
import { findTheme } from '../theme/themes';
import { MenuItem, MenuSeparator } from '../ui/MenuSurface';
import { ChannelColorItems, ChannelColorRows, PaneMenu } from './PaneMenu';

// The stores behind the menu reach the Tauri bridge when they start.
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));
vi.mock('../ipc/uiConfig', async (actual) => ({
  ...(await actual<typeof import('../ipc/uiConfig')>()),
  resetChatColors: vi.fn(() => Promise.resolve()),
  setChatColor: vi.fn(() => Promise.resolve()),
}));
vi.mock('../ipc/profiles', async (actual) => ({
  ...(await actual<typeof import('../ipc/profiles')>()),
  profilesList: vi.fn(() => new Promise(() => undefined)),
}));
// The menu draws its rows in place, with no page to portal into, and
// reads the stores' values without the running app. The rows of the
// last menu drawn stay at hand, so a test can pick one.
const drawn = vi.hoisted(() => ({ rows: null as unknown }));
vi.mock('../ui/MenuSurface', async (actual) => ({
  ...(await actual<typeof import('../ui/MenuSurface')>()),
  MenuSurface: ({ label, children }: { label: string; children: ReactNode }) => {
    drawn.rows = children;
    return <menu aria-label={label}>{children}</menu>;
  },
}));
// The display the menu reads, the default unless a test picks a style.
const shown = vi.hoisted(() => ({ style: null as string | null }));
vi.mock('../stores/config/affectsDisplayStore', async () => {
  const { DEFAULT_AFFECTS_DISPLAY } = await import('../ipc/affects');
  return {
    useAffectsDisplay: () =>
      shown.style ? { ...DEFAULT_AFFECTS_DISPLAY, style: shown.style } : DEFAULT_AFFECTS_DISPLAY,
  };
});
vi.mock('../stores/config/chatColorsStore', () => ({ useChatColors: () => new Map() }));
vi.mock('../stores/config/statsStyleStore', () => ({ useStatsStyle: () => 'rows' }));
vi.mock('../stores/config/groupStyleStore', () => ({ useGroupStyle: () => 'meters' }));
const vitals = vi.hoisted(() => ({ style: null as string | null }));
vi.mock('../stores/config/vitalsOptionsStore', async (actual) => {
  const { DEFAULT_VITALS_OPTIONS } = await import('../ipc/uiConfigVitals');
  return {
    ...(await actual<typeof import('../stores/config/vitalsOptionsStore')>()),
    useVitalsOptions: () => ({ ...DEFAULT_VITALS_OPTIONS, style: vitals.style }),
  };
});
vi.mock('../lib/settingsLink', async (actual) => ({
  ...(await actual<typeof import('../lib/settingsLink')>()),
  openSettingsTab: vi.fn(),
}));
// The layout the menu splits, none unless a test lays one out.
const laid = vi.hoisted(() => ({ layout: null as PaneLayout | null }));
vi.mock('./panelLayoutStore', async (actual) => ({
  ...(await actual<typeof import('./panelLayoutStore')>()),
  getPanelLayout: () => laid.layout,
}));
// The Lua panes the session in front holds, Weather and Worth, and
// whether their plugins run, neither unless a test turns them on.
const lua = vi.hoisted(() => ({ on: false }));
vi.mock('../stores/session/luaPanesStore', () => ({
  getLuaPanes: () =>
    new Map(
      ['worth', 'weather'].map((id) => [
        id,
        {
          plugin: `${id}_pane`,
          id,
          title: id[0].toUpperCase() + id.slice(1),
          meta: '',
          blocks: [],
        },
      ]),
    ),
}));
vi.mock('../stores/session/pluginRowsStore', () => ({
  getPluginRows: () =>
    ['weather_pane', 'worth_pane'].map((name) => ({ name, on: lua.on, stopped: null })),
}));
vi.mock('../theme/useActiveTheme', async () => {
  const { findTheme: find } = await import('../theme/themes');
  return { useActiveTheme: () => find('kanso-zen') };
});

const palette = findTheme('kanso-zen').xterm;

interface ItemProps {
  children: ReactNode;
  onSelect?: () => void;
  disabled?: boolean;
  trailing?: ReactNode;
  submenu?: { open: boolean; controls: string; onOpen: (focus: boolean) => void };
  onHover?: () => void;
  onFocus?: () => void;
}
type Item = ReactElement<ItemProps>;

/** The menu rows and separators in `node`, in order, as the menu lays
 *  them out. A row is its element, a separator is the string `---`. */
function rows(node: ReactNode): (Item | '---')[] {
  const out: (Item | '---')[] = [];
  const walk = (n: ReactNode) => {
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (!isValidElement(n)) return;
    if (n.type === MenuItem) out.push(n as Item);
    else if (n.type === MenuSeparator) out.push('---');
    else if (n.type === Fragment) walk((n.props as { children?: ReactNode }).children);
  };
  walk(node);
  return out;
}

const items = (node: ReactNode): Item[] => rows(node).filter((r): r is Item => r !== '---');

/** A row's text, without its swatch. */
function label(item: Item): string {
  const kids = item.props.children;
  return (Array.isArray(kids) ? kids : [kids]).filter((k) => typeof k === 'string').join('');
}

/** The color of a row's swatch, or null for none. */
function swatch(item: Item): string | null {
  const kids = item.props.children;
  const dot = (Array.isArray(kids) ? kids : [kids]).find(isValidElement) as
    | ReactElement<{ color: string }>
    | undefined;
  return dot?.props.color ?? null;
}

function channelRows(colors: ChatColors, open: string | null = null) {
  const calls = {
    open: vi.fn<(channel: string, focus: boolean) => void>(),
    leave: vi.fn<(channel: string | null) => void>(),
    done: vi.fn(),
  };
  const node = ChannelColorRows({
    colors,
    palette,
    open,
    listId: (channel) => `colors-${channel}`,
    rowRef: () => undefined,
    onOpen: calls.open,
    onLeave: calls.leave,
    done: calls.done,
  });
  return { list: rows(node), all: items(node), ...calls };
}

beforeEach(() => {
  vi.mocked(resetChatColors).mockClear();
  vi.mocked(setChatColor).mockClear();
  shown.style = null;
  laid.layout = null;
  lua.on = false;
});

describe('PaneMenu', () => {
  const anchor = {
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0 }),
    closest: () => null,
  } as unknown as HTMLButtonElement;
  const menu = (pane: PaneType) => {
    const leaf: PaneLeaf = { id: `leaf-${pane}`, pane, weight: 1, props: {} };
    return renderToStaticMarkup(<PaneMenu leaf={leaf} anchor={anchor} onClose={() => {}} />);
  };

  /** Each menu row's text, `(off)` after a disabled one. */
  const menuRows = (html: string) =>
    [...html.matchAll(/<button[^>]*role="menuitem"([^>]*)>(.*?)<\/button>/g)].map(
      ([, attrs, inner]) =>
        `${inner.replace(/<[^>]*>/g, '')}${attrs.includes('aria-disabled="true"') ? ' (off)' : ''}`,
    );

  it('offers Style, Marker, Change when affects warn and Edit tracked affects in the Affects menu', () => {
    const rows = menuRows(menu('affects'));
    const at = rows.indexOf('Marker');
    expect(rows[at - 1]).toBe('Style');
    expect(rows[at + 1]).toBe('Change when affects warn…');
    expect(rows[at + 2]).toBe('Edit tracked affects…');
    for (const pane of ['map', 'chat', 'group'] as const) {
      expect(menu(pane), pane).not.toContain('Change when affects warn');
    }
  });

  it('offers Style alone in the Stats and Group menus, and Style nowhere but there and Affects', () => {
    for (const pane of ['stats', 'group'] as const) {
      const rows = menuRows(menu(pane));
      expect(rows, pane).toContain('Style');
      expect(rows, pane).not.toContain('Marker');
      expect(rows, pane).not.toContain('Change when affects warn…');
    }
    for (const pane of ['map', 'chat'] as const) {
      expect(menuRows(menu(pane)), pane).not.toContain('Style');
    }
  });

  it('offers what a right click on your vitals does in the Vitals menu', () => {
    const at = (html: string) => {
      const rows = menuRows(html);
      return rows.slice(rows.indexOf('Design'), rows.indexOf('Design') + 5);
    };
    expect(at(menu('vitals'))).toEqual([
      'Design',
      'Number',
      'Opponent',
      'Edit vitals…',
      'Vitals settings…',
    ]);
    // Your vitals text writes its own values.
    vitals.style = 'text';
    expect(at(menu('vitals')).slice(0, 3)).toEqual(['Design', 'Number (off)', 'Opponent (off)']);
    vitals.style = null;
  });

  it('quiets Marker for both chip styles', () => {
    for (const [style, off] of [
      ['timers', false],
      ['countdown', false],
      ['chips', true],
      ['chips_drain', true],
    ] as const) {
      shown.style = style;
      const rows = menuRows(menu('affects'));
      expect(rows, style).toContain(off ? 'Marker (off)' : 'Marker');
      // The hours apply to every style.
      expect(rows, style).toContain('Change when affects warn…');
    }
  });

  it('offers Channel colors in the Chat pane menu alone', () => {
    expect(menu('chat')).toContain('Channel colors');
    for (const pane of ['map', 'affects', 'group'] as const) {
      expect(menu(pane), pane).not.toContain('Channel colors');
    }
  });

  it('offers Unfold the pane on a folded pane', () => {
    const leaf: PaneLeaf = { id: 'leaf-map', pane: 'map', weight: 1, props: {}, folded: true };
    const html = renderToStaticMarkup(<PaneMenu leaf={leaf} anchor={anchor} onClose={() => {}} />);
    expect(menuRows(html)[0]).toBe('Unfold the pane');
  });

  it('offers to edit the plugin of a Lua pane before Close the pane', () => {
    const leaf: PaneLeaf = {
      id: 'leaf-weather',
      pane: 'lua',
      weight: 1,
      props: { plugin: 'weather_pane', id: 'weather', title: 'Weather' },
    };
    renderToStaticMarkup(<PaneMenu leaf={leaf} anchor={anchor} onClose={() => {}} />);
    const node = drawn.rows as ReactNode;
    const list = rows(node).map((row) => (row === '---' ? row : label(row)));
    expect(list).toEqual([
      'Fold the pane',
      'Arrange panes',
      '---',
      'Glow',
      'Scan lines',
      '---',
      'Edit weather_pane in Scripts…',
      '---',
      'Close the pane',
    ]);
    const edit = items(node).find((row) => label(row).startsWith('Edit'));
    // Closing hands the caret back to the command line.
    vi.stubGlobal('window', { dispatchEvent: () => true });
    edit?.props.onSelect?.();
    vi.unstubAllGlobals();
    expect(openSettingsTab).toHaveBeenCalledWith('scripts:weather_pane');
    for (const pane of ['map', 'affects', 'group', 'chat'] as const) {
      expect(menu(pane), pane).not.toContain('in Scripts');
    }
  });

  it('opens on Fold the pane and Arrange panes and ends on Close the pane, with nothing else that moves a pane', () => {
    for (const pane of ['map', 'affects', 'group', 'stats', 'chat'] as const) {
      const rows = menuRows(menu(pane));
      expect(rows.slice(0, 2), pane).toEqual(['Fold the pane', 'Arrange panes']);
      expect(rows.at(-1), pane).toBe('Close the pane');
      expect(
        rows.filter((row) => /^(Split|Show here|Move to)/.test(row)),
        pane,
      ).toEqual([]);
    }
  });
});

describe('ChannelColorRows', () => {
  it('lists each channel with a dot in its color, then Reset all', () => {
    const { list, all } = channelRows(new Map([['tell', 'brightMagenta']]));
    expect(all.map(label)).toEqual([...CHAT_CHANNELS, 'Reset all']);
    expect(list.at(-2)).toBe('---');
    expect(swatch(all[1])).toBe(palette.brightMagenta);
    expect(swatch(all[0])).toBe(chatChannelColor('say', palette));
  });

  it('keeps Reset all quiet until you recolor a channel', () => {
    expect(channelRows(new Map()).all.at(-1)?.props.disabled).toBe(true);
    expect(channelRows(new Map([['say', 'red']])).all.at(-1)?.props.disabled).toBe(false);
  });

  it('clears every pick from Reset all and closes the menu', () => {
    const { all, done } = channelRows(new Map([['say', 'red']]));
    all.at(-1)?.props.onSelect?.();
    expect(resetChatColors).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(setChatColor).not.toHaveBeenCalled();
  });

  it('opens a channel from its row and closes the others', () => {
    const { all, open, leave } = channelRows(new Map(), 'yell');
    const yell = all[CHAT_CHANNELS.indexOf('yell')];
    expect(yell.props.submenu?.open).toBe(true);
    expect(yell.props.submenu?.controls).toBe('colors-yell');
    expect(all.filter((r) => r.props.submenu?.open)).toHaveLength(1);
    all[0].props.submenu?.onOpen(true);
    expect(open).toHaveBeenCalledWith('say', true);
    all[0].props.onFocus?.();
    expect(leave).toHaveBeenLastCalledWith('say');
    all.at(-1)?.props.onHover?.();
    expect(leave).toHaveBeenLastCalledWith(null);
  });
});

describe('ChannelColorItems', () => {
  const list = (colors: ChatColors) => {
    const done = vi.fn();
    const node = ChannelColorItems({ channel: 'tell', colors, palette, done });
    return { list: rows(node), all: items(node), done };
  };

  it('offers Default, set apart, then the theme colors, with a check on the pick', () => {
    const { list: shown, all } = list(new Map([['tell', 'red']]));
    expect(shown[1]).toBe('---');
    expect(all).toHaveLength(17);
    expect(label(all[0])).toBe('Default');
    expect(label(all[2])).toBe('Red');
    expect(swatch(all[2])).toBe(palette.red);
    expect(all.filter((r) => r.props.trailing).map(label)).toEqual(['Red']);
  });

  it('saves the pick for that channel and closes the menu', () => {
    const { all, done } = list(new Map());
    all[2].props.onSelect?.();
    expect(setChatColor).toHaveBeenLastCalledWith('tell', 'red');
    all[0].props.onSelect?.();
    expect(setChatColor).toHaveBeenLastCalledWith('tell', null);
    expect(done).toHaveBeenCalledTimes(2);
  });
});
