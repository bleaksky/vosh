import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PromptCardRequest } from '../ipc/prompt';
import { FakeDocument, FakeElement } from '../test/fakeDom';
import type { useCardRequests } from './useCardRequests';

// Which of the two opens for your prompt: the window of its own, once
// Vosh reads it, or the card over the terminal, for the steps before that
// and for your vitals text.

const h = vi.hoisted(() => ({
  windows: [] as (string | undefined)[],
  raised: 0,
  ask: null as ((request: PromptCardRequest) => void) | null,
}));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ setFocus: async () => void (h.raised += 1) }),
}));
vi.mock('../ipc/prompt', async (actual) => ({
  ...(await actual<typeof import('../ipc/prompt')>()),
  promptCodeReaderSet: async () => undefined,
  subscribePromptCardOpen: async (cb: (request: PromptCardRequest) => void) => {
    h.ask = cb;
    return () => {};
  },
}));
vi.mock('../ipc/promptDesign', () => ({ promptPreviewSet: async () => undefined }));
vi.mock('../prompt/promptWindowLink', () => ({
  openPromptWindow: (view?: string) => void h.windows.push(view),
}));
vi.mock('../stores/config/writingCardStore', () => ({
  useWritingCardPrefs: () => ({ pinned: false, loaded: true }),
}));
vi.mock('../stores/gmcp/charStatusStore', () => ({ useCharStatus: () => ({ level: 10 }) }));
vi.mock('../writing/pinnedPane', () => ({ keepWritingPane: () => undefined }));

const doc = new FakeDocument();
let createRoot: typeof import('react-dom/client').createRoot;
let hook: typeof useCardRequests;
let card: ReturnType<typeof useCardRequests>;
let unmount: (() => Promise<void>) | null = null;

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    document: doc,
    addEventListener() {},
    removeEventListener() {},
    HTMLIFrameElement: class {},
  });
  ({ createRoot } = await import('react-dom/client'));
  hook = (await import('./useCardRequests')).useCardRequests;
});

beforeEach(() => {
  h.windows.length = 0;
  h.raised = 0;
});

afterEach(async () => {
  await unmount?.();
  unmount = null;
});

async function mount(readsPrompt: boolean) {
  function Probe() {
    card = hook({
      termRef: { current: null },
      terminalAreaRef: { current: null },
      focusInput: () => {},
      shownPanes: [],
      panelLoaded: true,
      readsPrompt,
    });
    return null;
  }
  const root = createRoot(new FakeElement('div', doc) as unknown as HTMLElement);
  await act(async () => root.render(createElement(Probe)));
  unmount = () => act(async () => root.unmount());
}

const ask = (request: PromptCardRequest) => act(async () => h.ask?.(request));

describe('what opens for your prompt', () => {
  it('is its window once Vosh reads it, with the script for Edit as text', async () => {
    await mount(true);
    await act(async () => void card.openPromptCard('design'));
    await act(async () => void card.openPromptCard('text'));
    expect(h.windows).toEqual([undefined, 'script']);
    expect(card.promptCard).toBeNull();
    // Customize in Settings opens it with this window left where it is.
    await ask({ view: null });
    expect(h.windows).toHaveLength(3);
    expect(h.raised).toBe(0);
  });

  it('is the card before that, which hands over once it rests', async () => {
    await mount(false);
    await act(async () => void card.openPromptCard('design'));
    expect(card.promptCard?.view).toBe('design');
    expect(h.windows).toEqual([]);
    await act(async () => card.cardRests());
    expect(card.promptCard).toBeNull();
    expect(h.windows).toEqual([undefined]);
  });

  it('is the card for a step the window asks for, and for your vitals text', async () => {
    await mount(true);
    await ask({ view: null, steps: 'codes' });
    expect(card.promptCard?.view).toBe('codes');
    // The first step your prompt needs, with no way back into the window.
    await ask({ view: null, steps: 'first' });
    expect(card.promptCard?.view).toBe('design');
    await ask({ view: null, vitals: true });
    expect(card.cardBinding.kind).toBe('vitals');
    expect(h.windows).toEqual([]);
    expect(h.raised).toBe(3);
  });
});
