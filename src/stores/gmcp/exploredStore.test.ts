import { beforeEach, expect, it, vi } from 'vitest';

// Drives the store through a fake Tauri event bus. Each test loads fresh
// store modules.

type Handler = (event: { payload: unknown }) => void;
const handlers = new Map<string, Set<Handler>>();
const explored = vi.fn<() => Promise<unknown>>();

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
    if (cmd !== 'explored_get') throw new Error(`no fake for ${cmd}`);
    return explored();
  },
}));

const EVENT = 'session://explored-rooms';
function hear(change: { rooms: number[] } | { room: number; total: number }): void {
  for (const cb of handlers.get(EVENT) ?? []) cb({ payload: { session: 1, ...change } });
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Start the store with `rooms` as the backend's first answer. */
async function start(rooms: unknown) {
  explored.mockResolvedValueOnce(rooms);
  const store = await import('./exploredStore');
  store.startExploredRooms();
  await settle();
  return () => {
    const now = store.getExploredRooms();
    return now && [...now];
  };
}

beforeEach(() => {
  vi.resetModules();
  handlers.clear();
  explored.mockReset();
});

it('hears nothing until a map asks for the rooms', async () => {
  await import('./exploredStore');
  await settle();
  expect([handlers.size, explored.mock.calls.length]).toEqual([0, 0]);
});

it('adds each new room and follows a change of character', async () => {
  const rooms = await start([3001]);
  expect(rooms()).toEqual([3001]);
  hear({ room: 3005, total: 2 });
  expect(rooms()).toEqual([3001, 3005]);
  hear({ rooms: [8180] });
  expect(rooms()).toEqual([8180]);
  expect(explored).toHaveBeenCalledTimes(1);
});

it('waits while the game has named no character', async () => {
  const rooms = await start(null);
  expect(rooms()).toBeNull();
  hear({ rooms: [3001] });
  expect(rooms()).toEqual([3001]);
});

it('asks for them all again when it missed one', async () => {
  const rooms = await start([3001]);
  explored.mockResolvedValueOnce([3001, 3005, 3010]);
  hear({ room: 3010, total: 3 });
  await settle();
  expect(rooms()).toEqual([3001, 3005, 3010]);
});

it('gets them all when a new room comes before the first answer', async () => {
  let answer: (rooms: number[]) => void = () => {};
  explored.mockReturnValueOnce(new Promise((done) => (answer = done)));
  const store = await import('./exploredStore');
  store.startExploredRooms();
  await settle();
  explored.mockResolvedValueOnce([3001, 3005]);
  hear({ room: 3005, total: 2 });
  await settle();
  answer([3001]);
  await settle();
  expect([...store.getExploredRooms()!]).toEqual([3001, 3005]);
});

it('keeps the rooms when the link drops, as the map does', async () => {
  const rooms = await start([3001]);
  for (const cb of handlers.get('session://state') ?? []) {
    cb({ payload: { session: 1, kind: 'disconnected', reason: null } });
  }
  expect(rooms()).toEqual([3001]);
});
