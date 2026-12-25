import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Script, ScriptUnit } from '../../ipc/promptScript';
import { sendPendingWrites } from '../../lib/pendingWrites';
import { FakeDocument } from '../../test/fakeDom';
import { PROMPT_DESK, type Desk } from './desks';
import { setInk } from './edits';
import { remove, type } from './tree';
import { takeUnfinished } from './unfinished';
import type { BlocksState } from './useBlocks';

/** A localStorage of its own for a test. */
function memoryStorage() {
  const held = new Map<string, string>();
  return {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
  };
}

// The script the editor holds: it opens what your profile saves, saves
// each change as text, takes back changes, and reads the prompt again
// when it changes somewhere else.

type Args = Record<string, unknown>;
type Handler = (event: { payload: unknown }) => void;
const h = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  sets: [] as Record<string, unknown>[],
  heard: new Map<string, Set<(event: { payload: unknown }) => void>>(),
  toasts: [] as string[],
}));

// A script of names and words alone, which is all these tests need.
const read = (source: string): Script => ({
  l: source
    .split(/(\{\w+\})/)
    .filter(Boolean)
    .map(
      (part): ScriptUnit =>
        /^\{\w+\}$/.test(part)
          ? { t: 'val', e: { k: 'name', n: part.slice(1, -1) }, fns: [], st: {} }
          : { t: 'text', s: part, st: {} },
    ),
});
const write = (script: Script) =>
  script.l
    .map((unit) =>
      unit.t === 'text' ? unit.s : unit.t === 'val' && unit.e.k === 'name' ? `{${unit.e.n}}` : '',
    )
    .join('');

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: Args = {}) => {
    switch (command) {
      case 'prompt_card_open':
      case 'prompt_config_get':
        return h.config;
      case 'prompt_config_set':
        h.config = args.config as Record<string, unknown>;
        h.sets.push(h.config);
        return null;
      case 'prompt_state_get':
        return { catalog: [], forsaken: true, new_build: true };
      case 'prompt_script_read': {
        const source = String(args.source);
        if (args.codes) return { script: read(source.replace(/%(\w+)/g, '{$1}')), text: '' };
        if (source.includes('{!')) return { problem: { msg: 'Close the brace.', at: 0, len: 1 } };
        // Nothing supplies `zz`, so only a loose read takes it.
        if (args.strict && source.includes('{zz}')) {
          return { problem: { msg: 'No zz.', at: source.indexOf('zz'), len: 2 } };
        }
        return { script: read(source), text: source };
      }
      case 'prompt_blocks': {
        const { script } = args.request as { script: Script };
        return { text: write(script), prompt: { ansi: '', rows: 1 }, blocks: [], drawn: [] };
      }
      default:
        return null;
    }
  }),
}));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn((name: string, fn: Handler) => {
    const set = h.heard.get(name) ?? new Set<Handler>();
    h.heard.set(name, set.add(fn));
    return Promise.resolve(() => void set.delete(fn));
  }),
}));
vi.mock('../../stores/toasts', () => ({
  pushToast: (toast: { message: string }) => h.toasts.push(toast.message),
}));

const doc = new FakeDocument();
let createRoot: typeof import('react-dom/client').createRoot;
let useBlocks: typeof import('./useBlocks').useBlocks;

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
  ({ createRoot } = await import('react-dom/client'));
  ({ useBlocks } = await import('./useBlocks'));
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const clean of cleanups.splice(0)) await clean();
  h.sets = [];
  h.toasts = [];
});

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));

async function mount(config: Args, desk: Desk = PROMPT_DESK, cols: number | null = null) {
  h.config = {
    draw: true,
    template: '',
    previous_templates: [],
    show: 'pinned',
    mirror: true,
    capture: { kind: 'aabahran', prompt: '%h', fprompt: '', follow_game: true },
    ...config,
  };
  const seen: { now: BlocksState | null; steps: number } = { now: null, steps: 0 };
  function Harness() {
    seen.now = useBlocks(1, () => (seen.steps += 1), desk, cols);
    return null;
  }
  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  await act(async () => root.render(<Harness />));
  await settle();
  cleanups.push(async () => {
    await act(async () => root.unmount());
    doc.body.removeChild(container);
  });
  const blocks = () => {
    if (!seen.now) throw new Error('not mounted');
    return seen.now;
  };
  return {
    blocks,
    steps: () => seen.steps,
    text: () => {
      const { tree } = blocks();
      return tree && write(tree.script);
    },
    run: async (fn: (blocks: BlocksState) => void) => {
      await act(async () => fn(blocks()));
      await settle();
    },
  };
}

const typeAtEnd = (words: string) => (blocks: BlocksState) => {
  blocks.select({ sel: null, car: { path: [], i: blocks.tree?.script.l.length ?? 0 } });
  blocks.edit((t) => type(t, words), 'type');
};

/** Your profile's prompt changed somewhere else. */
async function changedElsewhere(config: Args) {
  h.config = { ...h.config, ...config };
  await act(async () => {
    for (const [name, fns] of h.heard) {
      if (/prompt.*config|config.*prompt/.test(name)) for (const fn of fns) fn({ payload: null });
    }
  });
  await settle();
}

describe('the script the editor holds', () => {
  it('opens a design in the older codes, and saves nothing until you change it', async () => {
    const m = await mount({ template: '%hp of %maxhp' });
    expect(m.text()).toBe('{hp} of {maxhp}');
    expect(h.sets).toEqual([]);
  });

  it('saves a change as script and keeps the older design beside it', async () => {
    const m = await mount({ template: '%hp' });
    await m.run(typeAtEnd(' hp'));
    expect(h.config).toMatchObject({ script: '{hp} hp', template: '%hp', mirror: false });
  });

  it('keeps an empty script empty', async () => {
    const m = await mount({ template: '%hp', script: '' });
    expect(m.text()).toBe('');
  });

  it('opens the older design when the script does not read, and says so', async () => {
    const m = await mount({ template: '%mana', script: '{!' });
    expect(m.text()).toBe('{mana}');
    expect(h.toasts).toEqual(['Vosh cannot read your prompt script. Close the brace.']);
    // Its text waits in the Script view, to put right.
    expect(m.blocks().text).toBe('{!');
    expect(h.sets).toEqual([]);
  });

  it('takes typing back in one step, and brings it again', async () => {
    const m = await mount({ script: '{hp}' });
    await m.run(typeAtEnd('a'));
    await m.run((b) => b.edit((t) => type(t, 'b'), 'type'));
    expect(h.config.script).toBe('{hp}ab');
    await m.run((b) => b.undo());
    expect(h.config.script).toBe('{hp}');
    expect([m.blocks().canUndo, m.blocks().canRedo]).toEqual([false, true]);
    await m.run((b) => b.redo());
    expect(h.config.script).toBe('{hp}ab');
  });

  it('shows a change made elsewhere, and leaves what it saved itself alone', async () => {
    const m = await mount({ script: '{hp}{mana}' });
    await m.run((b) => {
      b.select({ sel: { path: [], a: 0, b: 1 }, car: null });
      b.edit(remove);
    });
    const { tree } = m.blocks();
    await changedElsewhere({});
    expect(m.blocks().tree).toBe(tree);
    await changedElsewhere({ script: '{move}' });
    expect(m.text()).toBe('{move}');
    expect(m.blocks().canUndo).toBe(false);
  });

  it('keeps the text as you typed it, with the prompt it reads as', async () => {
    const m = await mount({ script: '{hp}' });
    expect(m.blocks().text).toBe('{hp}');
    await m.run((b) => b.write('{hp} {mana}'));
    expect(m.blocks().text).toBe('{hp} {mana}');
    expect(m.text()).toBe('{hp} {mana}');
    expect(h.config).toMatchObject({ script: '{hp} {mana}', mirror: false });
  });

  it('keeps your prompt while the text does not read, and says why', async () => {
    const m = await mount({ script: '{hp}' });
    await m.run((b) => b.write('{hp}{!'));
    expect(m.blocks().text).toBe('{hp}{!');
    expect(m.blocks().problem?.msg).toBe('Close the brace.');
    expect(m.text()).toBe('{hp}');
    expect(h.sets).toEqual([]);
    await m.run((b) => b.write('{hp}{mana}'));
    expect(m.blocks().problem).toBeNull();
    expect(h.config.script).toBe('{hp}{mana}');
  });

  it('saves a name nothing supplies, and points at it', async () => {
    const m = await mount({ script: '{hp}' });
    await m.run((b) => b.write('{hp}{zz}'));
    expect(m.blocks().problem).toMatchObject({ msg: 'No zz.', at: 5 });
    expect(h.config.script).toBe('{hp}{zz}');
  });

  it('takes back what you typed in one step, back to text it can read', async () => {
    const m = await mount({ script: '{hp}' });
    await m.run((b) => b.write('{hp}{'));
    await m.run((b) => b.write('{hp}{!'));
    await m.run((b) => b.undo());
    expect(m.blocks().text).toBe('{hp}');
    expect(m.blocks().problem).toBeNull();
    await m.run((b) => b.redo());
    expect(m.blocks().text).toBe('{hp}{!');
    expect(m.blocks().problem?.msg).toBe('Close the brace.');
  });

  it('writes the text again after a change in the blocks', async () => {
    const m = await mount({ script: '{hp}' });
    await m.run((b) => b.write('{hp}{!'));
    await m.run(typeAtEnd(' hp'));
    expect(m.blocks().text).toBe('{hp} hp');
    expect(m.blocks().problem).toBeNull();
    await m.run((b) => b.undo());
    expect(m.blocks().text).toBe('{hp}{!');
  });

  it('brings text that did not read back as it opens again', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const first = await mount({ script: '{hp}' });
    await first.run((b) => b.write('{hp}{!'));
    await cleanups.pop()?.();
    const again = await mount({ script: '{hp}' });
    expect(again.blocks().text).toBe('{hp}{!');
    expect(again.blocks().problem?.msg).toBe('Close the brace.');
    await cleanups.pop()?.();
    // Not over a script that changed while the editor was closed.
    const other = await mount({ script: '{move}' });
    expect(other.blocks().text).toBe('{move}');
  });

  it('saves the last change, and keeps text that does not read, before its window closes', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const m = await mount({ script: '{hp}' });
    let sent = false;
    await m.run((b) => {
      b.edit((t) => type(t, 'x'));
      void sendPendingWrites().then((all) => (sent = all));
    });
    await vi.waitFor(() => expect(sent).toBe(true));
    expect(h.config.script).toBe('{hp}x');
    await m.run((b) => b.write('x{!'));
    await sendPendingWrites();
    expect(takeUnfinished('1')).toEqual({ saved: '{hp}x', draft: 'x{!' });
    expect(takeUnfinished('1')).toBeUndefined();
  });

  it('starts from another design, which it draws, and takes that back', async () => {
    const m = await mount({ script: '{hp}', draw: false });
    await m.run((b) => b.start({ script: read('{mana} mine'), typed: '{mana} mine' }));
    expect(h.config).toMatchObject({ script: '{mana} mine', draw: true, mirror: false });
    await m.run((b) => b.undo());
    expect(h.config.script).toBe('{hp}');
    await m.run((b) => b.start({ script: read(''), typed: '' }));
    expect(h.config.script).toBe('');
  });

  it('opens the settings again on Undo only for another block', async () => {
    const m = await mount({ template: '%hp%mana' });
    const at = (i: number) => ({ sel: { path: [], a: i, b: i + 1 }, car: null });
    await m.run((b) => b.select(at(0)));
    await m.run((b) => b.edit((t) => setInk(t, 'fg', 'red')));
    const { pick } = m.blocks();
    await m.run((b) => b.undo());
    await m.run((b) => b.redo());
    expect(m.blocks().pick).toBe(pick);
    await m.run((b) => b.select(at(1)));
    await m.run((b) => b.edit((t) => setInk(t, 'fg', 'red')));
    await m.run((b) => b.select(at(0)));
    const before = m.blocks().pick;
    await m.run((b) => b.undo());
    expect(m.blocks().pick).toBe(before + 1);
  });

  it('follows the game until you change the prompt, and again once you undo', async () => {
    const m = await mount({ script: '{hp}' });
    await m.run((b) => b.start({ script: read('<{hp}>'), follows: '<%hp>' }));
    expect(h.config).toMatchObject({ template: '<%hp>', mirror: true });
    expect(h.config).not.toHaveProperty('script');
    await m.run(typeAtEnd('x'));
    expect(h.config).toMatchObject({ script: '<{hp}>x', mirror: false });
    await m.run((b) => b.undo());
    expect(h.config).toMatchObject({ template: '<%hp>', mirror: true });
    expect(h.config).not.toHaveProperty('script');
  });

  it('changes where the prompt shows and leaves the design alone', async () => {
    const m = await mount({ template: '%hp' });
    await m.run((b) => void b.change({ show: 'lifted' }));
    expect(h.config).toMatchObject({ template: '%hp', show: 'lifted', mirror: true });
    expect(h.config).not.toHaveProperty('script');
    expect(m.blocks().canUndo).toBe(false);
  });

  it('hands over to the older card when there is no prompt to read yet', async () => {
    const m = await mount({ capture: { kind: 'none' } });
    expect(m.steps()).toBe(1);
    expect(m.blocks().tree).toBeNull();
  });
});
