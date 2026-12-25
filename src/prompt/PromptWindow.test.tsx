import { act, createElement } from 'react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDocument, FakeElement } from '../test/fakeDom';
import type { BlocksEditorProps } from './blocks/BlocksEditor';

// The window of your prompt around the editor, which stands in as a
// probe that keeps what the window gives it.

const fake = vi.hoisted(() => ({
  editor: null as BlocksEditorProps | null,
  mounts: 0,
  selected: 1,
  profile: undefined as string | null | undefined,
  sent: [] as string[],
}));

vi.mock('./blocks/BlocksEditor', async () => {
  const { useEffect } = await import('react');
  return {
    BlocksEditor: (props: BlocksEditorProps) => {
      fake.editor = props;
      useEffect(() => void (fake.mounts += 1), []);
      return null;
    },
  };
});
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ close: async () => void fake.sent.push('close') }),
}));
vi.mock('../ipc/prompt', () => ({
  openPromptSteps: async (step: string) => void fake.sent.push(`step ${step}`),
}));
vi.mock('./blocks/desks', () => ({ PROMPT_DESK: { kind: 'prompt' } }));
vi.mock('../ipc/windows', () => ({
  emitPromptWindowDone: async () => void fake.sent.push('done'),
}));
vi.mock('../lib/useWindowClose', () => ({ useWindowClose: () => undefined }));
vi.mock('../lib/useCellWidth', () => ({ useCellWidth: () => 8 }));
vi.mock('../shell/useSessionLook', () => ({
  useSessionLook: () => ({
    fontFamily: 'Menlo',
    themeTerminalColors: false,
    brightBold: true,
    blinkText: false,
    band: null,
  }),
}));
vi.mock('../stores/config/phosphorLookStore', () => ({ startPhosphorLookStore: () => () => {} }));
vi.mock('../stores/session/sessionsStore', () => ({
  useSelected: () => fake.selected,
  useProfileOf: () => fake.profile,
}));
vi.mock('../terminal/terminalRenderer', () => ({ nativeSurfaceEnabled: () => true }));
vi.mock('../ui/WindowControls', () => ({ WindowControls: () => null }));

const doc = new FakeDocument();
let createRoot: typeof import('react-dom/client').createRoot;

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    document: doc,
    innerWidth: 992,
    HTMLIFrameElement: class {},
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal('navigator', { userAgent: 'node', platform: '' });
  ({ createRoot } = await import('react-dom/client'));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  Object.assign(fake, { editor: null, mounts: 0, selected: 1, profile: undefined });
  fake.sent.length = 0;
});

async function open() {
  const { PromptWindow } = await import('./PromptWindow');
  const root = createRoot(new FakeElement('div', doc) as unknown as HTMLElement);
  const draw = () => act(async () => root.render(createElement(PromptWindow)));
  await draw();
  return { draw, close: () => act(async () => root.unmount()) };
}

describe('the window of your prompt', () => {
  it('edits the prompt of the session in front, once it knows the profile', async () => {
    const win = await open();
    expect(fake.editor).toBeNull();
    fake.profile = null;
    await win.draw();
    expect(fake.editor).toMatchObject({ session: 1, cellWidth: 8 });
    fake.selected = 2;
    await win.draw();
    expect(fake.editor?.session).toBe(2);
    expect(fake.mounts).toBe(2);
    await win.close();
  });

  it('closes on Done, and for a step of the card in the main window', async () => {
    fake.profile = 'Staff';
    const win = await open();
    fake.editor?.onDone();
    expect(fake.sent).toEqual(['done', 'close']);
    fake.sent.length = 0;
    fake.editor?.onSteps('codes');
    fake.editor?.onSteps();
    expect(fake.sent).toEqual(['step codes', 'close', 'step first', 'close']);
    await win.close();
  });
});
