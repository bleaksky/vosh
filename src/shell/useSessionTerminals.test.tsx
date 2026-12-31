import { act, createElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissToast, getToasts } from '../stores/toasts';
import { FakeDocument, FakeElement, FakeNode } from '../test/fakeDom';

// What the window writes and shows as a link comes and goes. Tolliver
// plays session 1, the selected one, and Orla plays session 2 behind it.

type Handler = (event: { payload: unknown }) => void;
const handlers = vi.hoisted(() => new Map<string, Handler>());

vi.mock('@tauri-apps/api/event', () => ({
  listen: (event: string, cb: Handler) => {
    handlers.set(event, cb);
    return Promise.resolve(() => handlers.delete(event));
  },
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: () => Promise.resolve() }));
vi.mock('../stores/session/sessionsStore', () => ({
  getSelected: () => 1,
  othersOnProfile: () => [],
  getSessions: () => [
    { id: 1, character: 'Tolliver' },
    { id: 2, character: 'Orla' },
  ],
}));
vi.mock('../stores/session/connectionStore', () => ({ noteConnectionError: () => {} }));
const written = vi.hoisted(() => [] as [string, number][]);
vi.mock('../ipc/terminal', () => ({
  terminalLocalWrite: (text: string, _after: unknown, session: number) => {
    written.push([text, session]);
    return Promise.resolve();
  },
}));
vi.mock('../terminal/terminalRenderer', () => ({ nativeSurfaceEnabled: () => false }));
vi.mock('./launchNotices', () => ({ showLaunchNotices: () => Promise.resolve() }));

const doc = new FakeDocument();
let createRoot: typeof import('react-dom/client').createRoot;
let unmount: (() => Promise<void>) | null = null;

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    document: doc,
    location: { protocol: 'about:' },
    HTMLIFrameElement: class {},
    addEventListener() {},
    removeEventListener() {},
    setTimeout: () => 1,
    clearTimeout: () => {},
  });
  vi.stubGlobal('navigator', { userAgent: 'node', platform: '' });
  vi.stubGlobal('Node', FakeNode);
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('HTMLElement', FakeElement);
  ({ createRoot } = await import('react-dom/client'));
});

beforeEach(async () => {
  written.length = 0;
  const { useSessionTerminals } = await import('./useSessionTerminals');
  function Probe() {
    useSessionTerminals(1, [1, 2]);
    return null;
  }
  const root = createRoot(doc.createElement('div') as unknown as HTMLElement);
  await act(async () => root.render(createElement(Probe)));
  await act(async () => {});
  unmount = () => act(async () => root.unmount());
});

afterEach(async () => {
  await unmount?.();
  for (const toast of getToasts()) dismissToast(toast.id);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const fire = (event: string, payload: object) =>
  act(async () => handlers.get(event)?.({ payload }));
const drop = (session: number) =>
  fire('session://state', { session, kind: 'disconnected', reason: 'connection reset by server' });
const redial = (session: number, payload: object) =>
  fire('session://reconnect', { session, ...payload });
const shown = () => getToasts().map(({ message, meta }) => [message, meta]);

describe('a drop', () => {
  it('shows no toast, since the line at the bottom says it', async () => {
    await drop(1);
    await redial(1, { kind: 'waiting', try: 1, tries: 8, seconds: 3 });
    await redial(1, { kind: 'declined', why: 'quit' });
    expect(shown()).toEqual([]);
  });

  it('gives its reason in the terminal of its session', async () => {
    await drop(1);
    await drop(2);
    expect(written).toEqual([
      ['\x1b[31m[connection reset by server]\x1b[0m\r\n', 1],
      ['\x1b[31m[connection reset by server]\x1b[0m\r\n', 2],
    ]);
  });
});

describe('a connect', () => {
  it('shows a toast for the selected session only', async () => {
    const connected = (session: number) =>
      fire('session://state', {
        session,
        kind: 'connected',
        host: 'play.theforsakenlands.com',
        port: 1848,
        tls: false,
      });
    await connected(2);
    expect(shown()).toEqual([]);
    await connected(1);
    expect(shown()).toEqual([['Connected', 'play.theforsakenlands.com:1848']]);
  });
});
