import { beforeEach, expect, it, vi } from 'vitest';
import { MAP_BEHIND_CHANGED } from '../../ipc/events';
import { DEFAULT_MAP_BEHIND } from '../../ipc/mapBehind';

// The Map pane's menu turns explore mode on in the main window, and the
// Settings window hears it.

const calls = vi.hoisted(() => [] as unknown[][]);
vi.mock('@tauri-apps/api/event', () => ({
  listen: async () => () => undefined,
  emit: async (...args: unknown[]) => void calls.push(args),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (...args: unknown[]) => void calls.push(args),
}));

beforeEach(() => {
  calls.length = 0;
  vi.resetModules();
});

it('saves explore mode alone and tells every window', async () => {
  const { saveExplore } = await import('./mapBehindStore');
  await saveExplore(true);
  expect(calls).toEqual([
    ['ui_set_fields', { fields: [{ field: 'map_explore', value: true }], profile: null }],
    [MAP_BEHIND_CHANGED, { ...DEFAULT_MAP_BEHIND, explore: true }],
  ]);
});
