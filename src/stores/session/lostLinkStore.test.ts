import { beforeEach, describe, expect, it, vi } from 'vitest';

// Drives the store behind the line at the bottom through a fake Tauri
// event bus, with Tolliver's session (1) selected and Orla's (2) behind
// it. Each test loads fresh store modules.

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
const ORLA = 2;
const WORLD = { host: 'play.theforsakenlands.com', port: 1848, tls: false };

const connecting = (session = TOLLIVER) =>
  fire('session://state', { session, kind: 'connecting', ...WORLD });
const connected = (session = TOLLIVER) =>
  fire('session://state', { session, kind: 'connected', ...WORLD });
const down = (reason: string | null, session = TOLLIVER) =>
  fire('session://state', { session, kind: 'disconnected', reason });
const redial = (payload: object, session = TOLLIVER) =>
  fire('session://reconnect', { session, ...payload });
const status = (name: string, session = TOLLIVER) =>
  fire('session://gmcp/Char-Status', { session, data: { name } });

const NOTHING = { lost: false, notice: null, reason: null };
const RESET = 'connection reset by server';
const STOPPED = { lost: true, notice: 'stopped', reason: RESET };

async function load() {
  const store = await import('./lostLinkStore');
  store.startLostLinkStore();
  await new Promise((resolve) => setTimeout(resolve, 0));
  return store;
}

beforeEach(() => {
  vi.resetModules();
  handlers.clear();
});

describe('what the window says of a link that stopped', () => {
  it('says so through every try of a redial, until the game answers', async () => {
    const { lostLinkOf } = await load();
    connecting();
    connected();
    status('Tolliver');
    expect(lostLinkOf(TOLLIVER)).toEqual(NOTHING);
    down(RESET);
    expect(lostLinkOf(TOLLIVER)).toEqual(STOPPED);
    redial({ kind: 'waiting', try: 1, tries: 8, seconds: 3 });
    redial({ kind: 'dialing', try: 1, tries: 8 });
    connecting();
    down(null);
    redial({ kind: 'failed', try: 1, tries: 8, reason: 'the game refused the connection' });
    redial({ kind: 'waiting', try: 2, tries: 8, seconds: 6 });
    expect(lostLinkOf(TOLLIVER)).toEqual(STOPPED);
    redial({ kind: 'dialing', try: 2, tries: 8 });
    connecting();
    connected();
    redial({ kind: 'reached', try: 2 });
    // The values are still the old ones while the game waits for you.
    expect(lostLinkOf(TOLLIVER)).toEqual({ lost: true, notice: null, reason: null });
    status('Tolliver');
    expect(lostLinkOf(TOLLIVER)).toEqual(NOTHING);
    expect(lostLinkOf(ORLA)).toEqual(NOTHING);
  });

  it('gives the status line back at Cancel, and keeps the values old', async () => {
    const { lostLinkOf } = await load();
    connected();
    status('Tolliver');
    down(RESET);
    redial({ kind: 'waiting', try: 1, tries: 8, seconds: 3 });
    redial({ kind: 'cancelled' });
    expect(lostLinkOf(TOLLIVER)).toEqual({ lost: true, notice: null, reason: null });
  });

  it('says nothing after your Disconnect', async () => {
    const { lostLinkOf } = await load();
    connected();
    status('Tolliver');
    down(null);
    expect(lostLinkOf(TOLLIVER)).toEqual(NOTHING);
  });

  it('says why Vosh does not dial, with nothing old to show', async () => {
    const { lostLinkOf } = await load();
    for (const why of ['quit', 'banned', 'taken', 'ended']) {
      connected();
      status('Tolliver');
      down('server closed connection');
      redial({ kind: 'declined', why });
      expect(lostLinkOf(TOLLIVER)).toEqual({
        lost: false,
        notice: why,
        reason: 'server closed connection',
      });
    }
  });

  it('keeps the line with Reconnect off until you close it or connect', async () => {
    const { lostLinkOf, closeLinkNotice } = await load();
    connected();
    status('Tolliver');
    down(RESET);
    redial({ kind: 'declined', why: 'off' });
    expect(lostLinkOf(TOLLIVER)).toEqual(STOPPED);
    closeLinkNotice(TOLLIVER);
    expect(lostLinkOf(TOLLIVER)).toEqual({ lost: true, notice: null, reason: null });

    connecting();
    connected();
    status('Tolliver');
    down(RESET);
    redial({ kind: 'stopped', tries: 8 });
    expect(lostLinkOf(TOLLIVER)).toEqual(STOPPED);
    connecting();
    expect(lostLinkOf(TOLLIVER)).toEqual({ lost: true, notice: null, reason: null });
  });

  it('tells a Connect that never reached the game from a link that stopped', async () => {
    const { lostLinkOf } = await load();
    const refused = 'io error: Connection refused (os error 61)';
    connecting();
    down(refused);
    expect(lostLinkOf(TOLLIVER)).toEqual({ lost: false, notice: 'failed', reason: refused });
    // After a drop, what the panes show stays as old as it was.
    connecting();
    connected();
    status('Tolliver');
    down(RESET);
    connecting();
    down(refused);
    expect(lostLinkOf(TOLLIVER)).toEqual({ lost: true, notice: 'failed', reason: refused });
  });

  it('has nothing old at the next connect to a world that sends no packages', async () => {
    const { lostLinkOf } = await load();
    connected();
    down(RESET);
    expect(lostLinkOf(TOLLIVER).lost).toBe(true);
    connected();
    expect(lostLinkOf(TOLLIVER)).toEqual(NOTHING);
  });
});
