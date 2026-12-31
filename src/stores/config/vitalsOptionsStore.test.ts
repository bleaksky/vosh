import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VITALS_OPTIONS, type VitalsOptions } from '../../ipc/uiConfigVitals';
import { VITALS_OPTIONS_CHANGED } from '../../ipc/events';

// Drives the vitals options store through a fake Tauri event bus. The
// panel, the status line and the vitals menu draw from it, so a choice
// it misses waits on screen until another one changes. Each test loads
// a fresh store module, since it keeps its state at module scope.

type Handler = (event: { payload: unknown }) => void;
const handlers = new Map<string, Set<Handler>>();

vi.mock('@tauri-apps/api/event', () => ({
  listen: async (event: string, cb: Handler) => {
    let set = handlers.get(event);
    if (!set) handlers.set(event, (set = new Set()));
    set.add(cb);
    return () => set.delete(cb);
  },
  emit: async () => undefined,
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string) => {
    if (cmd === 'ui_get_config') return { tracked_affects: [] };
    throw new Error(`no fake for ${cmd}`);
  },
}));

function fire(payload: unknown): void {
  for (const cb of handlers.get(VITALS_OPTIONS_CHANGED) ?? []) cb({ payload });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function load() {
  const store = await import('./vitalsOptionsStore');
  store.startVitalsOptionsStore();
  await settle();
  return store;
}

/** Another value for each choice, one at a time. A new choice does not
 *  compile until it has one here. */
const OTHER: VitalsOptions = {
  style: 'gauges',
  place: 'status',
  order: ['move', 'mana', 'hp'],
  off: ['mana'],
  opponent: 'bottom',
  fight: 'chart',
  colors: { hp: '#ff8800' },
  values: 'percent',
  meter: 'bar',
  warn_thirds: true,
  hide_when_pinned: false,
  hit: true,
  by_fill: true,
  glyphs: 'braille',
  each: { mana: { meter: 'orb' } },
};

beforeEach(() => {
  vi.resetModules();
  handlers.clear();
});

describe('vitalsOptionsStore', () => {
  it.each(Object.keys(OTHER) as (keyof VitalsOptions)[])(
    'takes a change to %s alone',
    async (field) => {
      const { getVitalsOptions } = await load();
      expect(getVitalsOptions()[field]).not.toEqual(OTHER[field]);
      const next = { ...DEFAULT_VITALS_OPTIONS, [field]: OTHER[field] };
      fire(next);
      expect(getVitalsOptions()).toEqual(next);
    },
  );

  it('keeps its snapshot when the same choices come again', async () => {
    const { getVitalsOptions } = await load();
    fire(OTHER);
    const shown = getVitalsOptions();
    fire(structuredClone(OTHER));
    expect(getVitalsOptions()).toBe(shown);
  });
});
