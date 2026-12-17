import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FakeDocument, FakeElement, findAll } from '../../test/fakeDom';

// Copy to other profiles… on the Aliases list: the dialog over the
// profiles Rust names, the choice that shows once you check a profile
// that has one already, what the page sends, and the line after. Loadout
// mode leaves the button out and says how to keep an alias to one
// character. This mounts the editor over a fake store
// and drives it through the handlers React keeps on each element.

const DS = [
  { name: 'ds', expansion: "cast 'detect scry' tolliver", enabled: true, group: 'Tolliver' },
  { name: 'gg', expansion: 'get gold', enabled: true },
];

const calls: { cmd: string; args: Record<string, unknown> }[] = [];

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(() => Promise.resolve(() => undefined)),
  emit: vi.fn(() => Promise.resolve()),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn((cmd: string, args: Record<string, unknown> = {}) => {
    calls.push({ cmd, args });
    if (cmd === 'aliases_export') return Promise.resolve(JSON.stringify(DS));
    if (cmd === 'groups_list') return Promise.resolve([{ name: 'Tolliver', enabled: true }]);
    if (cmd === 'automation_copy_targets') {
      return Promise.resolve([
        { name: 'default', taken: [] },
        { name: 'Invoker', taken: [0] },
      ]);
    }
    if (cmd === 'automation_copy') {
      const profiles = args.profiles as string[];
      return Promise.resolve(profiles.map(() => 1));
    }
    return Promise.resolve(null);
  }),
}));

const doc = new FakeDocument();
let createRoot: typeof import('react-dom/client').createRoot;
let AliasesEditor: typeof import('./AliasesEditor').AliasesEditor;

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    document: doc,
    location: { protocol: 'about:' },
    HTMLIFrameElement: class {},
    addEventListener() {},
    removeEventListener() {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  });
  vi.stubGlobal('navigator', { userAgent: 'node', platform: '' });
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  });
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  // The dialog hands focus back to what had it, which it checks is an
  // element.
  vi.stubGlobal('HTMLElement', FakeElement);
  Object.assign(FakeElement.prototype, { querySelector: () => null });
  ({ createRoot } = await import('react-dom/client'));
  ({ AliasesEditor } = await import('./AliasesEditor'));
});

type Handler = (e?: unknown) => void;

function on(el: FakeElement): Record<string, Handler> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  if (!key) throw new Error('the element has no React props');
  return (el as unknown as Record<string, Record<string, Handler>>)[key];
}

const hasClass = (el: FakeElement, name: string) =>
  (el.getAttribute('class') ?? '').split(' ').includes(name);

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const clean of cleanups.splice(0)) await clean();
  calls.length = 0;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount(shared?: boolean) {
  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  let top: string | null = null;
  await act(async () => {
    root.render(
      <AliasesEditor
        json={false}
        onJson={() => {}}
        onDirty={() => {}}
        onError={(message) => {
          top = message;
        }}
        {...(shared === undefined ? {} : { shared })}
      />,
    );
    await settle();
  });
  await act(settle);
  cleanups.push(async () => {
    await act(async () => root.unmount());
    doc.body.removeChild(container);
  });
  // The dialog sits in a layer on the body, outside the editor.
  const button = (text: string) =>
    findAll(doc.body, (el) => el.nodeName === 'BUTTON' && el.textContent === text)[0];
  const click = (el: FakeElement | undefined, what: string) =>
    act(async () => {
      if (!el) throw new Error(`no ${what}`);
      on(el).onClick({ currentTarget: el, preventDefault() {} });
      await settle();
      await settle();
    });
  const nameOf = (row: FakeElement) =>
    findAll(row, (el) => hasClass(el, 'st-auto-row-name'))[0]?.textContent ?? '';
  const profileRow = (name: string) =>
    findAll(
      doc.body,
      (el) =>
        el.getAttribute('role') === 'checkbox' &&
        findAll(el, (n) => hasClass(n, 'ov-pick-name'))[0]?.textContent === name,
    )[0];
  return {
    pick: (name: string) =>
      click(
        findAll(container, (el) => el.hasAttribute('data-uid') && nameOf(el) === name)[0],
        `row ${name}`,
      ),
    click: (text: string) => click(button(text), `button ${text}`),
    has: (text: string) => button(text) !== undefined,
    checkProfile: (name: string) => click(profileRow(name), `profile ${name}`),
    /** Each profile row as its name and the note under it. */
    profiles: () =>
      findAll(doc.body, (el) => el.getAttribute('role') === 'checkbox').map((el) =>
        findAll(el, (n) => hasClass(n, 'ov-pick-name') || hasClass(n, 'ov-pick-detail'))
          .map((n) => n.textContent)
          .join(', '),
      ),
    hints: () =>
      findAll(container, (el) => hasClass(el, 'st-auto-batch-hint')).map((el) => el.textContent),
    status: () =>
      findAll(container, (el) => el.getAttribute('role') === 'status').map((el) => el.textContent),
    top: () => top,
  };
}

describe('Copy to other profiles…', () => {
  it('sends the alias as Save writes it and says where it went', async () => {
    const view = await mount();
    await view.pick('ds');
    await view.click('Copy to other profiles…');

    const asked = calls.find((c) => c.cmd === 'automation_copy_targets');
    expect(asked?.args.kind).toBe('aliases');
    expect(JSON.parse(String(asked?.args.json))).toEqual([DS[0]]);
    expect(view.profiles()).toEqual(['Default', 'Invoker, Has one with this name']);

    // The choice shows once you check a profile that has one.
    await view.checkProfile('Default');
    expect(view.has('Use the copy')).toBe(false);
    await view.checkProfile('Invoker');
    expect(view.has('Use the copy')).toBe(true);
    await view.click('Use the copy');
    await view.click('Copy to 2');

    const copy = calls.find((c) => c.cmd === 'automation_copy');
    expect(copy?.args).toMatchObject({
      kind: 'aliases',
      profiles: ['default', 'Invoker'],
      replace: true,
    });
    expect(view.status()).toContain('Copied to Default and Invoker.');
    expect(view.top()).toBeNull();
  });

  it('leaves the button out where every character shares the list, and says why', async () => {
    const view = await mount(true);
    await view.pick('gg');
    expect(view.has('Copy to other profiles…')).toBe(false);
    expect(view.has('Delete alias')).toBe(true);
    expect(view.hints()).toContain(
      "Every character shares this alias. To keep it to one character, put it in a group only that character's loadout turns on.",
    );
  });
});
