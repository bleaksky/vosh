import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDocument, FakeElement, findAll } from '../../test/fakeDom';
import type { GetStartedFacts } from './steps';

// Get started in the window: the card at launch, how it folds under the
// prompt card, at Esc and at Connect, Close with its toast, and the
// Chat step's switch. The card mounts over a fake Tauri, so the store,
// the escape stack and the preset plan run as the window runs them.

type Handler = (event: { payload: unknown }) => void;
const bus = vi.hoisted(() => ({
  saved: null as unknown,
  enabled: ['none'] as string[],
  shared: false,
  /** Where the last Settings link pointed. */
  link: null as string | null,
  calls: [] as [string, unknown][],
  keydown: null as ((event: unknown) => void) | null,
  /** Your system asks apps to reduce motion. */
  reduce: true,
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: async (_event: string, _cb: Handler) => () => undefined,
  emit: async () => undefined,
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args?: unknown) => {
    if (cmd === 'get_started_get') return bus.saved;
    if (cmd === 'ui_get_config') return { enabled_presets: bus.enabled };
    if (cmd === 'preset_edits_get') return {};
    if (cmd === 'loadouts_get_state')
      return { path_b_active: bus.shared, active: [], loadouts: [] };
    if (cmd === 'triggers_list' || cmd === 'macros_list') return [];
    bus.calls.push([cmd, args]);
    if (cmd === 'presets_enabled_set') return { installed: 0, removed: [] };
    return null;
  },
}));

// The facts the steps read live, held still here.
const facts = vi.hoisted(() => ({
  value: {
    character: null,
    enabledPresets: ['none'],
    panes: ['map', 'affects'],
    tracked: 0,
    promptPlace: null,
  } as GetStartedFacts,
}));
vi.mock('./useGetStartedFacts', () => ({ useGetStartedFacts: () => facts.value }));

const doc = new FakeDocument();
let act: typeof import('react').act;
let createRoot: typeof import('react-dom/client').createRoot;
let GetStarted: typeof import('./GetStarted').GetStarted;
let store: typeof import('./getStartedStore');
let toasts: typeof import('../../stores/toasts');

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: (_key: string, value: string) => {
      bus.link = value;
    },
  });
  vi.stubGlobal('window', {
    document: doc,
    location: { protocol: 'about:' },
    HTMLIFrameElement: class {},
    innerHeight: 800,
    innerWidth: 1280,
    addEventListener(type: string, cb: (event: unknown) => void) {
      if (type === 'keydown') bus.keydown = cb;
    },
    removeEventListener() {},
    matchMedia: () => ({ matches: bus.reduce }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  });
  vi.stubGlobal('navigator', { userAgent: 'node', platform: 'MacIntel' });
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

/** Fresh modules for each mount, so each starts from a store that has
 *  read nothing yet. */
async function load() {
  vi.resetModules();
  ({ act } = await import('react'));
  ({ createRoot } = await import('react-dom/client'));
  ({ GetStarted } = await import('./GetStarted'));
  store = await import('./getStartedStore');
  toasts = await import('../../stores/toasts');
}

beforeEach(() => {
  bus.calls = [];
  bus.enabled = ['none'];
  bus.shared = false;
  bus.reduce = true;
  facts.value = { ...facts.value, enabledPresets: ['none'] };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const clean of cleanups.splice(0)) await clean();
});

/** The handlers React keeps on an element. */
function reactProps(el: FakeElement): Record<string, (e?: unknown) => void> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  if (!key) throw new Error('the element has no React props');
  return (el as unknown as Record<string, Record<string, (e?: unknown) => void>>)[key];
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Mount Get started over what profiles.toml keeps. */
async function mount(
  saved: unknown,
  play = { live: false, character: null as string | null, connect: () => undefined },
) {
  bus.saved = saved;
  await load();
  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  let focused = 0;
  const props: Parameters<typeof GetStarted>[0] = {
    play,
    covered: false,
    host: { terminal: () => null, area: () => null, dock: () => null },
    cell: null,
    show: null,
    onShowMe: () => undefined,
    focusInput: () => {
      focused += 1;
    },
  };
  const render = (change: Partial<typeof props>) =>
    act(async () => {
      Object.assign(props, change);
      root.render(<GetStarted {...props} />);
      await settle();
    });
  await render({});
  await act(settle);
  cleanups.push(async () => {
    await act(async () => root.unmount());
    doc.body.removeChild(container);
    for (const t of toasts.getToasts()) toasts.dismissToast(t.id);
  });
  const card = () => findAll(container, (el) => el.getAttribute('aria-label') === 'Get started')[0];
  const press = (text: string) =>
    act(async () => {
      const button = findAll(
        container,
        (el) =>
          el.nodeName === 'BUTTON' &&
          (el.textContent.startsWith(text) || el.getAttribute('aria-label') === text),
      )[0];
      if (!button) throw new Error(`no ${text}`);
      reactProps(button).onClick({ currentTarget: button, preventDefault() {} });
      await settle();
    });
  return {
    card,
    /** The card stands in the middle of the terminal. */
    middle: () => (card()?.parentNode as FakeElement | null)?.getAttribute('class') === 'gs-center',
    /** The fold's slide ends. */
    slid: () =>
      act(async () => {
        const el = card();
        reactProps(el).onAnimationEnd({ target: el, currentTarget: el });
        await settle();
      }),
    button: (text: string) => {
      const found = findAll(
        container,
        (el) => el.nodeName === 'BUTTON' && el.textContent.startsWith(text),
      )[0];
      if (!found) throw new Error(`no ${text}`);
      return found;
    },
    text: () => card()?.textContent ?? '',
    focused: () => focused,
    render,
    press,
    /** Press Esc on the command line. */
    escape: () =>
      act(async () => {
        bus.keydown?.({
          key: 'Escape',
          isComposing: false,
          target: null,
          preventDefault() {},
          stopPropagation() {},
        });
        await settle();
      }),
    /** Flip the switch named `name`, as a click does. */
    flip: (name: string) =>
      act(async () => {
        const input = findAll(container, (el) => el.getAttribute('aria-label') === name)[0];
        if (!input) throw new Error(`no switch ${name}`);
        const checked = (input as unknown as { checked: boolean }).checked;
        reactProps(input).onChange({ target: { checked: !checked } });
        await settle();
        await settle();
      }),
  };
}

describe('Get started', () => {
  it('welcomes you in the middle at launch, with Connect at the top', async () => {
    const view = await mount({ atLaunch: true, done: [] });
    expect(view.card()?.getAttribute('role')).toBe('region');
    expect(view.middle()).toBe(true);
    const text = view.text();
    expect(text).toMatch(
      /^Welcome to VoshConnect to The Forsaken Lands\. Then log in, or make a character\.ConnectPlay another game…/,
    );
    expect(text).toContain('Do these steps when you are ready. You can also find them in Help.');
    expect(text).toContain('Add color to the game text5 suggested');
    expect(text).toContain('Choose the affects to trackChange your prompt');
    // Connect is at the top, so the list does not hold it again.
    expect(text.match(/Connect to/g)).toHaveLength(1);
    expect(text).not.toContain('After you log in');
    expect(text).toContain('You can open it again in Help or the command palette.');
    expect(view.button('Connect').getAttribute('aria-keyshortcuts')).toMatch(/^(Meta|Control)\+R$/);
  });

  it('opens on the list above the command line while you are connected', async () => {
    const play = { live: true, character: null, connect: () => undefined };
    const view = await mount({ atLaunch: false, done: [] }, play);
    await act(async () => {
      store.openList();
      await settle();
    });
    expect(view.middle()).toBe(false);
    const text = view.text();
    expect(text).toContain('Get started5 steps');
    expect(text).toContain('Vosh starts with all presets off.');
    expect(text).toContain('After you log in');
    // Connect names its key apart, and its keycaps stay out of the name.
    const connect = view.button('Connect to');
    expect(connect.getAttribute('aria-keyshortcuts')).toMatch(/^(Meta|Control)\+R$/);
    const keys = findAll(connect, (el) => el.getAttribute('class') === 'keys gs-keys')[0];
    expect(keys?.getAttribute('aria-hidden')).toBe('true');
  });

  it('counts what you finished', async () => {
    const view = await mount({ atLaunch: true, done: ['connect'] });
    expect(view.text()).toContain('Get started1 of 5 done');
  });

  it('folds when the prompt card opens, so the two never show together', async () => {
    const view = await mount({ atLaunch: true, done: [] });
    await view.render({ covered: true });
    expect(view.card()).toBeUndefined();
    expect(store.getGetStarted().shows).toBe('folded');
  });

  it('folds at Esc and hands the caret back', async () => {
    const view = await mount({ atLaunch: true, done: [] });
    await view.escape();
    expect(store.getGetStarted().shows).toBe('folded');
    expect(view.card()).toBeUndefined();
    expect(view.focused()).toBe(1);
  });

  it('folds the moment Connect dials', async () => {
    const view = await mount({ atLaunch: true, done: [] });
    await view.render({ play: { live: true, character: null, connect: () => undefined } });
    expect(store.getGetStarted().shows).toBe('folded');
  });

  it('slides away at Esc, out of reach, and goes when the slide ends', async () => {
    bus.reduce = false;
    const view = await mount({ atLaunch: true, done: [] });
    await view.escape();
    expect(store.getGetStarted().shows).toBe('folded');
    expect(view.focused()).toBe(1);
    const card = view.card();
    expect(card?.getAttribute('class')).toContain('is-folding');
    expect(card?.getAttribute('aria-hidden')).toBe('true');
    expect((card as unknown as { inert: boolean }).inert).toBe(true);
    await view.escape();
    expect(view.focused()).toBe(1);
    await view.slid();
    expect(view.card()).toBeUndefined();
  });

  it('slides away when Connect dials', async () => {
    bus.reduce = false;
    const view = await mount({ atLaunch: true, done: [] });
    await view.render({ play: { live: true, character: null, connect: () => undefined } });
    expect(view.card()?.getAttribute('class')).toContain('is-folding');
    // It goes from where it stood, as it looked.
    expect(view.middle()).toBe(true);
    expect(view.text()).toContain('Welcome to Vosh');
    await view.slid();
    expect(view.card()).toBeUndefined();
  });

  it('goes at once under the prompt card, with motion too', async () => {
    bus.reduce = false;
    const view = await mount({ atLaunch: true, done: [] });
    await view.render({ covered: true });
    expect(view.card()).toBeUndefined();
    await view.render({ covered: false });
    expect(view.card()).toBeUndefined();
  });

  it('comes back whole when you open it during the slide', async () => {
    bus.reduce = false;
    const view = await mount({ atLaunch: true, done: [] });
    await view.escape();
    await act(async () => {
      store.unfold();
      await settle();
    });
    const card = view.card();
    expect(card?.getAttribute('class')).not.toContain('is-folding');
    expect(card?.getAttribute('aria-hidden')).toBeNull();
    expect((card as unknown as { inert: boolean }).inert).toBe(false);
    await view.escape();
    expect(view.focused()).toBe(2);
    expect(store.getGetStarted().shows).toBe('folded');
  });

  it('ends at Close and says where to open it again', async () => {
    const view = await mount({ atLaunch: true, done: [] });
    await view.press('Close');
    expect(store.getGetStarted().shows).toBe('shut');
    expect(bus.calls).toContainEqual(['get_started_set', { atLaunch: false, done: [] }]);
    expect(toasts.getToasts().at(-1)).toMatchObject({
      message: 'Get started closed',
      meta: 'You can open it again in Help',
    });
  });

  it('opens the Chat step with Tells you send and its sample', async () => {
    const view = await mount({ atLaunch: true, done: [] });
    await view.press('Add the Chat and Group panes');
    const text = view.text();
    expect(text).toContain('BackAdd the Chat and Group panes');
    expect(text).toContain('Puts each tell you send in the chat pane, beside the ones you get.');
    expect(text).toContain('[tell]to Tolliver:');
    expect(text).toContain('Show meNext step');
    await view.flip('Tells you send');
    expect(bus.calls.filter(([cmd]) => cmd === 'presets_enabled_set')).toHaveLength(1);
    expect(bus.calls.find(([cmd]) => cmd === 'presets_enabled_set')?.[1]).toMatchObject({
      changes: [{ id: 'sent_tells', on: true }],
    });
  });

  it('keeps Show me off on the steps after the login until the game names you', async () => {
    const view = await mount({ atLaunch: true, done: ['connect'] });
    const shown: string[] = [];
    await view.render({ onShowMe: (step) => void shown.push(step) });
    await view.press('Choose the affects to track');
    const showMe = () => view.button('Show me');
    expect(showMe().getAttribute('disabled')).not.toBeNull();
    expect(view.text()).toContain('You can click Show me after you log in.');
    await view.render({ play: { live: false, character: 'Orla', connect: () => undefined } });
    expect(showMe().getAttribute('disabled')).toBeNull();
    expect(view.text()).not.toContain('after you log in');
    await view.press('Show me');
    expect(shown).toEqual(['affects']);
  });

  it('reads as a summary once every step is done', async () => {
    facts.value = { ...facts.value, character: 'Orla' };
    const view = await mount({
      atLaunch: false,
      done: ['connect', 'presets', 'panes', 'affects', 'prompt'],
    });
    store.openList();
    await view.render({});
    const text = view.text();
    expect(text).toContain('Get started5 of 5 done');
    expect(text).toContain('You did all the steps. You can change all of this in Settings.');
    expect(text).toContain('Connect to The Forsaken LandsOrla');
    expect(text).not.toContain('After you log in');
    expect(text).toContain('You can open Get started again in Help.Done');
  });

  it('lists the five suggestions with their switches, and saves each flip at once', async () => {
    facts.value = { ...facts.value, enabledPresets: ['room_and_time'] };
    bus.enabled = ['room_and_time'];
    const view = await mount({ atLaunch: true, done: ['connect'] });
    await view.press('Add color to the game text');
    const text = view.text();
    expect(text).toContain('BackAdd color to the game text1 on');
    expect(text).toContain('A switch saves immediately, to this profile.');
    expect(text).toContain('Suggested for The Forsaken LandsTurn on all five');
    const names = ['Room, time, and weather colors', 'Your damage verbs', 'Damage to you'];
    for (const name of names) expect(text).toContain(name);
    expect(text).toContain('Cures and heals');
    expect(text).toContain('Gold, experience, and levels');
    expect(text).not.toContain('Tells you send');
    await view.flip('Damage to you');
    const sets = () => bus.calls.filter(([cmd]) => cmd === 'presets_enabled_set');
    expect(sets()).toHaveLength(1);
    expect(sets()[0][1]).toMatchObject({ changes: [{ id: 'combat_incoming', on: true }] });
    await view.flip('Room, time, and weather colors');
    expect(sets()).toHaveLength(2);
    expect(sets()[1][1]).toMatchObject({ changes: [{ id: 'room_and_time', on: false }] });
  });

  it('turns on every suggestion that is off in one call', async () => {
    facts.value = { ...facts.value, enabledPresets: ['room_and_time'] };
    bus.enabled = ['room_and_time'];
    const view = await mount({ atLaunch: true, done: ['connect'] });
    await view.press('Add color to the game text');
    await view.press('Turn on all five');
    await act(settle);
    const sets = bus.calls.filter(([cmd]) => cmd === 'presets_enabled_set');
    expect(sets).toHaveLength(1);
    expect(sets[0][1]).toMatchObject({
      changes: [
        { id: 'combat_outgoing', on: true },
        { id: 'combat_incoming', on: true },
        { id: 'healing_basics', on: true },
        { id: 'loot_progression', on: true },
      ],
    });
  });

  it('opens Presets on the first suggestion that is off', async () => {
    facts.value = { ...facts.value, enabledPresets: ['room_and_time'] };
    const view = await mount({ atLaunch: true, done: ['connect'] });
    await view.press('Add color to the game text');
    await view.press('Open Presets');
    expect(bus.link).toBe('automation:presets#presets:combat_outgoing');
  });

  it('says a switch saves for every character in loadout mode', async () => {
    bus.shared = true;
    const view = await mount({ atLaunch: true, done: ['connect'] });
    await view.press('Add color to the game text');
    expect(view.text()).toContain('A switch saves immediately, for all your characters.');
  });
});
