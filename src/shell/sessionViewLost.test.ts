import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { aabahranPacket } from '../test/aabahranGmcp';

// What a sidebar row and its card read of Tolliver's session (1) while
// its link is down, through a fake Tauri event bus. The panes dim your
// last values and a row cannot, so it reads none of them.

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
  invoke: async (cmd: string) => (cmd === 'sessions_list' ? [] : undefined),
}));

function fire(event: string, payload: unknown): void {
  for (const cb of handlers.get(event) ?? []) cb({ payload });
}

const TOLLIVER = 1;
const WORLD = { host: 'play.theforsakenlands.com', port: 1848, tls: false };
const link = (fields: object) => fire('session://state', { session: TOLLIVER, ...fields });
const vitals = () =>
  fire('session://gmcp/Char-Vitals', {
    session: TOLLIVER,
    data: aabahranPacket('char-vitals.gmcp').data,
  });

beforeEach(() => {
  vi.resetModules();
  handlers.clear();
});

it('gives a row no health from before the link stopped', async () => {
  const { startLostLinkStore } = await import('../stores/session/lostLinkStore');
  const { startVitalsStore } = await import('../stores/gmcp/vitalsStore');
  const { useSessionView } = await import('./sessionLine');
  startLostLinkStore();
  startVitalsStore();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const Probe = () =>
    createElement('p', null, useSessionView(TOLLIVER).vitals ? 'health' : 'no health');
  const reads = () => renderToStaticMarkup(createElement(Probe));

  link({ kind: 'connected', ...WORLD });
  vitals();
  expect(reads()).toBe('<p>health</p>');
  link({ kind: 'disconnected', reason: 'connection reset by server' });
  expect(reads()).toBe('<p>no health</p>');
  // The next link waits for your login, so the values are still old.
  link({ kind: 'connected', ...WORLD });
  expect(reads()).toBe('<p>no health</p>');
  vitals();
  expect(reads()).toBe('<p>health</p>');
});
