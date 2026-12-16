import { act, createElement, useState, type RefObject } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FakeDocument, FakeElement, FakeNode } from '../test/fakeDom';
import { SCRIPT_WAIT_MS, useTabCompletion } from './useTabCompletion';

// Tab completes the word before the caret and cycles its matches. With
// no word there and no cycle running, it leaves the key, so the focus
// moves on to the panel (Q22). React DOM mounts the hook on a stand in
// DOM (src/test/fakeDom.ts).

vi.mock('../stores/gmcp/roomStore', () => ({ getRoom: () => ({ people: [] }) }));

/** What the scripts of the session give each Tab. Each test sets it. */
const scripts = vi.hoisted(() => ({
  answer: (_word: string, _line: string): Promise<string[]> => Promise.resolve([]),
}));
vi.mock('../ipc/panes', () => ({
  luaComplete: (word: string, line: string) => scripts.answer(word, line),
}));

/** Let the scripts' answer, or the wait for it, land. */
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const doc = new FakeDocument();
let createRoot: typeof import('react-dom/client').createRoot;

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
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('Node', FakeNode);
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('HTMLElement', FakeElement);
  // React DOM checks for a DOM once, when it loads.
  ({ createRoot } = await import('react-dom/client'));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** The command line with its caret at the end of what it holds. */
const field = { selectionStart: 0, setSelectionRange() {} };
const inputRef = { current: field } as unknown as RefObject<HTMLTextAreaElement>;

interface Line {
  value: string;
  setValue: (next: string) => void;
  complete: (step: number) => boolean;
  resetCycle: () => void;
}

function CommandLine({ line }: { line: { now: Line | null } }) {
  const [value, setValue] = useState('');
  const { complete, resetCycle } = useTabCompletion(
    inputRef,
    value,
    setValue,
    ['kill Orla', 'look'],
    1,
  );
  line.now = { value, setValue, complete, resetCycle };
  return null;
}

async function mount() {
  const line: { now: Line | null } = { now: null };
  const root = createRoot(doc.createElement('div') as unknown as HTMLElement);
  await act(async () => root.render(createElement(CommandLine, { line })));
  const now = () => {
    if (!line.now) throw new Error('the command line never rendered');
    return line.now;
  };
  const type = async (text: string) => {
    await act(async () => now().setValue(text));
    field.selectionStart = text.length;
  };
  const tab = async (step = 1, wait = 0) => {
    let took = false;
    await act(async () => {
      took = now().complete(step);
      await settle(wait);
    });
    return took;
  };
  return { now, type, tab, unmount: () => act(async () => root.unmount()) };
}

describe('Tab on the command line', () => {
  it('leaves the key on an empty line, so the focus moves on', async () => {
    const line = await mount();
    await line.type('');
    expect(await line.tab()).toBe(false);
    expect(await line.tab(-1)).toBe(false);
    await line.type('   ');
    expect(await line.tab()).toBe(false);
    await line.unmount();
  });

  it('keeps the key mid-line with no word before the caret', async () => {
    const line = await mount();
    await line.type('kill ');
    expect(await line.tab()).toBe(true);
    expect(line.now().value).toBe('kill ');
    await line.unmount();
  });

  it('takes the key for a word before the caret, matched or not', async () => {
    const line = await mount();
    await line.type('kill Or');
    expect(await line.tab()).toBe(true);
    expect(line.now().value).toBe('kill Orla');
    await line.unmount();

    const other = await mount();
    await other.type('kill Zz');
    expect(await other.tab()).toBe(true);
    expect(other.now().value).toBe('kill Zz');
    await other.unmount();
  });

  it('takes the key while a cycle runs', async () => {
    const line = await mount();
    await line.type('l');
    expect(await line.tab()).toBe(true);
    expect(line.now().value).toBe('look');
    expect(await line.tab()).toBe(true);
    expect(await line.tab(-1)).toBe(true);
    await line.unmount();
  });

  it('offers the words your scripts give first, then the rest', async () => {
    scripts.answer = (word, line) =>
      Promise.resolve(word === 'Or' && line === 'kill Or' ? ['Orb', 'Orla', 'look'] : []);
    const line = await mount();
    await line.type('kill Or');
    expect(await line.tab()).toBe(true);
    expect(line.now().value).toBe('kill Orb');
    // Orla comes once, and look, which does not start with Or, drops.
    expect(await line.tab()).toBe(true);
    expect(line.now().value).toBe('kill Orla');
    expect(await line.tab()).toBe(true);
    expect(line.now().value).toBe('kill Orb');
    await line.unmount();
    scripts.answer = () => Promise.resolve([]);
  });

  it('drops an answer that comes after a key', async () => {
    let give: (words: string[]) => void = () => undefined;
    scripts.answer = () => new Promise((resolve) => (give = resolve));
    const line = await mount();
    await line.type('kill Or');
    expect(await line.tab()).toBe(true);
    await act(async () => {
      line.now().resetCycle();
      give(['Orb']);
      await settle();
    });
    expect(line.now().value).toBe('kill Or');
    await line.unmount();
    scripts.answer = () => Promise.resolve([]);
  });

  it('completes without your scripts when they take too long', async () => {
    scripts.answer = () => new Promise(() => undefined);
    const line = await mount();
    await line.type('kill Or');
    expect(await line.tab(1, SCRIPT_WAIT_MS + 20)).toBe(true);
    expect(line.now().value).toBe('kill Orla');
    await line.unmount();
    scripts.answer = () => Promise.resolve([]);
  });
});
