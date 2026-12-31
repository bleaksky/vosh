import { act, createElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LostLink } from '../stores/session/lostLinkStore';
import type { Reconnect } from '../stores/session/reconnectStore';
import { FakeDocument, FakeElement, FakeNode, findAll } from '../test/fakeDom';

// The line at the bottom while the link of Tolliver's session (3) is
// down. Each state's words and buttons, the countdown, and what each
// button reaches.

const redial = vi.hoisted(() => ({ now: { kind: 'none' } as Reconnect }));
const link = vi.hoisted(() => ({ now: { lost: false, notice: null, reason: null } as LostLink }));
const closed = vi.hoisted(() => [] as number[]);
const calls = vi.hoisted(() => [] as unknown[]);
const answer = vi.hoisted(() => ({ error: null as string | null }));

vi.mock('../stores/session/reconnectStore', () => ({ useReconnect: () => redial.now }));
vi.mock('../stores/session/lostLinkStore', () => ({
  useLostLink: () => link.now,
  closeLinkNotice: (session: number) => closed.push(session),
}));
vi.mock('../stores/session/sessionsStore', () => ({
  useSelectedRow: () => ({ character: 'Tolliver' }),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (cmd: string, args: unknown) => {
    calls.push([cmd, args]);
    return answer.error ? Promise.reject(answer.error) : Promise.resolve();
  },
}));

const TOLLIVER = 3;
const doc = new FakeDocument();
let createRoot: typeof import('react-dom/client').createRoot;
let unmount: (() => Promise<void>) | null = null;

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { userAgent: 'node', platform: '' });
  vi.stubGlobal('Node', FakeNode);
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('HTMLElement', FakeElement);
  ({ createRoot } = await import('react-dom/client'));
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', {
    document: doc,
    location: { protocol: 'about:' },
    HTMLIFrameElement: class {},
    addEventListener() {},
    removeEventListener() {},
    setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
    clearInterval: (id: ReturnType<typeof setInterval>) => clearInterval(id),
  });
  calls.length = 0;
  closed.length = 0;
  answer.error = null;
});

afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.useRealTimers();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const onConnect = vi.fn();
const onError = vi.fn();

async function mount(notice: LostLink['notice'], state: Reconnect = { kind: 'none' }) {
  redial.now = state;
  link.now = { lost: true, notice, reason: notice && 'connection reset by server' };
  onConnect.mockClear();
  const { LinkLine } = await import('./LinkLine');
  const container = doc.createElement('div');
  const root = createRoot(container as unknown as HTMLElement);
  const status = createElement('p', null, 'the status line');
  await act(async () =>
    root.render(
      createElement(LinkLine, { session: TOLLIVER, onConnect, onError, children: status }),
    ),
  );
  unmount = () => act(async () => root.unmount());
  const buttons = () => findAll(container, (el) => el.nodeName === 'BUTTON');
  const spans = () =>
    findAll(container, (el) =>
      /^shell-linkline-(what|next|try)\b/.test(el.getAttribute('class') ?? ''),
    );
  return {
    all: () => container.textContent,
    says: () => spans().map((el) => el.textContent),
    span: (cls: string) => spans().find((el) => el.getAttribute('class')?.split(' ').includes(cls)),
    dot: () =>
      findAll(container, (el) => /^dot\b/.test(el.getAttribute('class') ?? ''))[0]?.getAttribute(
        'class',
      ),
    buttons: () => buttons().map((b) => b.textContent),
    classOf: (label: string) =>
      buttons()
        .find((b) => b.textContent === label)
        ?.getAttribute('class'),
    press: (label: string) => {
      const button = buttons().find((b) => b.textContent === label) as FakeElement;
      const key = Object.keys(button).find((k) => k.startsWith('__reactProps$')) as string;
      const props = (button as unknown as Record<string, { onClick: () => void }>)[key];
      return act(async () => props.onClick());
    },
    tick: (ms: number) => act(async () => void vi.advanceTimersByTime(ms)),
  };
}

const waiting = (n: number, seconds: number): Reconnect => ({
  kind: 'waiting',
  try: n,
  tries: 8,
  until: Date.now() + seconds * 1000,
});

describe('the line at the bottom while the link is down', () => {
  it('leaves the status line while there is nothing to say', async () => {
    const line = await mount(null, waiting(1, 3));
    expect(line.all()).toBe('the status line');
  });

  it('counts down in the place of the status line while a try waits', async () => {
    const line = await mount('stopped', waiting(1, 3));
    expect(line.all()).not.toContain('the status line');
    expect(line.dot()).toBe('dot is-danger');
    expect(line.says()).toEqual([
      'The connection stopped.',
      'Vosh connects again in 3s',
      'Try 1 of 8',
    ]);
    expect(line.buttons()).toEqual(['Cancel', 'Connect now']);
    // The terminal's reason, for a pointer that rests on the words.
    expect(line.span('shell-linkline-what')?.getAttribute('title')).toBe(
      'connection reset by server',
    );
    // A screen reader hears a try once, and not each second of it.
    expect(line.span('shell-linkline-next')?.getAttribute('aria-live')).toBe('off');
    await line.tick(1000);
    expect(line.says()[1]).toBe('Vosh connects again in 2s');
    await line.tick(5000);
    expect(line.says()[1]).toBe('Vosh connects again in 1s');
  });

  it('keeps only Cancel while a try dials', async () => {
    const line = await mount('stopped', { kind: 'dialing', try: 2, tries: 8 });
    expect(line.dot()).toBe('dot is-off is-success');
    expect(line.says()).toEqual(['The connection stopped.', 'Vosh connects now', 'Try 2 of 8']);
    // Connect now keeps its room, so Cancel stays where it was.
    expect(line.buttons()).toEqual(['Cancel', 'Connect now']);
    expect(line.classOf('Cancel')).toBeNull();
    expect(line.classOf('Connect now')).toBe('is-go is-away');
  });

  it('dials as Connect does once the tries run out', async () => {
    const line = await mount('stopped', { kind: 'stopped', tries: 8 });
    expect(line.says()).toEqual(['The connection stopped.', 'Vosh stopped after 8 tries']);
    expect(line.buttons()).toEqual(['Close', 'Connect now']);
    await line.press('Connect now');
    expect(onConnect).toHaveBeenCalledOnce();
    await line.press('Close');
    expect(closed).toEqual([TOLLIVER]);
    expect(calls).toEqual([]);
  });

  it('says only what happened while Reconnect is off, or a Connect fails', async () => {
    const off = await mount('stopped');
    expect(off.says()).toEqual(['The connection stopped.']);
    expect(off.buttons()).toEqual(['Close', 'Connect now']);
    await unmount?.();
    const failed = await mount('failed');
    expect(failed.dot()).toBe('dot is-danger');
    expect(failed.says()).toEqual(['Vosh could not connect.']);
    expect(failed.buttons()).toEqual(['Close', 'Connect now']);
  });

  it.each([
    ['quit', 'You quit.'],
    ['banned', 'The game banned this account.'],
    ['ended', 'The game ended the session.'],
    ['taken', 'Another session took Tolliver.'],
  ] as const)('says why Vosh does not dial after %s', async (why, says) => {
    const line = await mount(why);
    expect(line.dot()).toBe('dot is-off');
    expect(line.says()).toEqual([says, 'Vosh does not connect again']);
    expect(line.buttons()).toEqual(['Close', 'Connect now']);
  });

  it('cancels and dials now for the session it shows', async () => {
    const line = await mount('stopped', waiting(1, 3));
    await line.press('Cancel');
    await line.press('Connect now');
    expect(calls).toEqual([
      ['session_reconnect_cancel', { session: TOLLIVER }],
      ['session_reconnect_now', { session: TOLLIVER }],
    ]);
    expect(onConnect).not.toHaveBeenCalled();
  });

  it('hands a failed press to the error line of the session', async () => {
    answer.error = 'no redial waits';
    const line = await mount('stopped', waiting(1, 3));
    await line.press('Connect now');
    expect(onError).toHaveBeenCalledWith('no redial waits', TOLLIVER);
  });
});
