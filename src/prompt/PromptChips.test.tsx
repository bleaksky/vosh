import { act, useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PromptFieldState, PromptState } from '../ipc/prompt';
import type { PromptPiece } from '../ipc/promptDesign';
import type { BandEnv } from '../terminal/bandCells';
import { FakeDocument, FakeElement, findAll } from '../test/fakeDom';
import { unitsOf, type ChipSelection, type Plan } from './chipEdit';
import { NOWHERE, type Pointing } from './promptPieces';
import type { ChipModel } from './useChipEditor';

// The prompt card's editor: values draw as chips that read their names,
// a group as a tag before it and End after it, typing goes to the text
// at the caret, and % opens the values that match what follows it. This
// renders into the fake DOM and drives the handlers React keeps on each
// element, since this DOM sends no events.

const doc = new FakeDocument();
// What the editor listens for on the window, as a drag follows the
// pointer there.
const listening: { type: string; fn: (e?: unknown) => void; capture: boolean }[] = [];
let createRoot: typeof import('react-dom/client').createRoot;
let PromptChips: typeof import('./PromptChips').PromptChips;
let useChipEditor: typeof import('./useChipEditor').useChipEditor;

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    document: doc,
    location: { protocol: 'about:' },
    HTMLIFrameElement: class {},
    addEventListener(type: string, fn: Handler, capture?: boolean) {
      listening.push({ type, fn, capture: capture === true });
    },
    removeEventListener(type: string, fn: Handler) {
      const at = listening.findIndex((l) => l.type === type && l.fn === fn);
      if (at >= 0) listening.splice(at, 1);
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  });
  vi.stubGlobal('navigator', { userAgent: 'node', platform: '' });
  vi.stubGlobal('HTMLElement', FakeElement);
  Object.assign(FakeElement.prototype, {
    getBoundingClientRect: () => ({ left: 10, top: 20, right: 250, bottom: 48, width: 240 }),
    querySelector: () => null,
    querySelectorAll: () => [],
    select() {},
  });
  ({ createRoot } = await import('react-dom/client'));
  ({ PromptChips } = await import('./PromptChips'));
  ({ useChipEditor } = await import('./useChipEditor'));
});

type Handler = (e?: unknown) => void;

function on(el: FakeElement): Record<string, Handler> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  if (!key) throw new Error('the element has no React props');
  return (el as unknown as Record<string, Record<string, Handler>>)[key];
}

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const clean of cleanups.splice(0)) await clean();
});

const env: BandEnv = {
  fg: '#d8dee9',
  bg: '#2e3440',
  palette: Array.from({ length: 16 }, () => '#888888'),
} as unknown as BandEnv;

function piece(index: number, kind: PromptPiece['kind'], more: Partial<PromptPiece>): PromptPiece {
  return {
    piece: index,
    kind,
    text: '',
    field: null,
    label: '',
    format: null,
    width: null,
    glyphs: null,
    when: 'always',
    when_field: null,
    when_fixed: false,
    group: null,
    own: null,
    pair: null,
    inner: [],
    drawn: '',
    ink: { kind: 'default' },
    ground: { kind: 'default' },
    color: { kind: 'default' },
    background: { kind: 'default' },
    bold: false,
    dim: false,
    italic: false,
    underline: false,
    underline_style: null,
    underline_color: { kind: 'default' },
    inverse: false,
    strike: false,
    blink: false,
    literal: null,
    meta: null,
    forms: [],
    by_value: false,
    shows: kind !== 'if' && kind !== 'end' && kind !== 'nl',
    ...more,
  } as PromptPiece;
}

const PIECES: PromptPiece[] = [
  piece(0, 'text', { text: 'H ', literal: 'H ' }),
  piece(1, 'value', { text: '%{hp}', field: 'hp', label: 'Health', drawn: '1020' }),
  piece(2, 'if', { text: '%{if:tank}', label: 'Tank', when: 'has', pair: 4 }),
  piece(3, 'value', { text: '%{tank}', field: 'tank', label: 'Tank', drawn: 'Brask' }),
  piece(4, 'end', { text: '%{end}', pair: 2 }),
];

function field(name: string, label: string): PromptFieldState {
  return {
    name,
    label,
    aliases: [],
    kind: 'number',
    group: 'time_and_sky',
    package: null,
    new_build: false,
    codes: [],
    search: [],
    param: false,
    listed: true,
    state: 'value',
    source: 'gmcp',
    value: '3',
    max: null,
    sent: true,
    in_prompt: false,
  } as unknown as PromptFieldState;
}

const STATE = {
  catalog: [field('tick', 'Tick'), field('time', 'Time of day')],
  packages: [],
  setting: null,
} as unknown as PromptState;

async function mount() {
  const made: Plan[] = [];
  const host = doc.createElement('div');
  const root = createRoot(host as unknown as Element);
  function Harness() {
    const [sel, setSel] = useState<ChipSelection | null>(null);
    const units = unitsOf(PIECES);
    return (
      <PromptChips
        pieces={PIECES}
        units={units}
        sel={sel}
        env={env}
        state={STATE}
        onSelect={setSel}
        run={(make: (m: ChipModel) => Plan | null) => {
          const plan = make({ pieces: PIECES, units, sel: sel ?? { anchor: 2, focus: 2 } });
          if (plan) made.push(plan);
        }}
        onUndo={() => {}}
      />
    );
  }
  await act(async () => root.render(<Harness />));
  cleanups.push(async () => act(async () => root.unmount()));
  const keys = () => findAll(host, (el) => el.nodeName === 'TEXTAREA')[0];
  const type = async (text: string) => {
    const ta = keys();
    ta.value = text;
    await act(async () =>
      on(ta).onInput({ currentTarget: ta, nativeEvent: { isComposing: false } }),
    );
  };
  const press = async (key: string) => {
    const ta = keys();
    await act(async () =>
      on(ta).onKeyDown({
        key,
        nativeEvent: { isComposing: false },
        preventDefault() {},
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
      }),
    );
  };
  const field = findAll(host, (el) => el.getAttribute('role') === 'textbox')[0];
  return { host, made, keys, type, press, field };
}

describe('the prompt editor', () => {
  it('draws values as chips, a group as a tag and End, and your words as text', async () => {
    const { host } = await mount();
    const text = host.textContent;
    expect(text).toContain('Health');
    expect(text).toContain('Only with Tank');
    expect(text).toContain('End');
    const classes = (el: FakeElement) => (el.getAttribute('class') ?? '').split(/\s+/);
    const chips = findAll(host, (el) => classes(el).includes('pc-ed-chip'));
    expect(chips.map((c) => c.textContent)).toEqual(['Health', 'Tank']);
    const chars = findAll(host, (el) => classes(el).includes('pc-ed-ch'));
    expect(chars.map((c) => c.textContent).join('')).toBe('H ');
  });

  it('sends what you type to the text at the caret', async () => {
    const { made, type } = await mount();
    await type('x');
    expect(made[0].ops).toEqual([{ op: 'set_text', piece: 0, text: 'H x' }]);
  });

  it('lists the values that match what follows % and adds the one you pick', async () => {
    const { host, made, type, press } = await mount();
    await type('%');
    await type('ti');
    const rows = findAll(host, (el) => el.getAttribute('role') === 'option');
    expect(rows.map((r) => r.textContent)).toEqual(['Tick3', 'Time of day3']);
    await press('Enter');
    expect(made).toHaveLength(1);
    expect(made[0].ops[0]).toMatchObject({
      op: 'batch',
      ops: [{ op: 'insert_field', field: 'tick' }],
    });
  });

  it('opens the list of values to the left near the right edge, inside the card', async () => {
    const proto = FakeElement.prototype as unknown as Record<string, unknown>;
    const rect = proto.getBoundingClientRect;
    const cls = (el: FakeElement) => el.getAttribute('class') ?? '';
    proto.getBoundingClientRect = function (this: FakeElement) {
      return cls(this).includes('pc-chips-query')
        ? { left: 470, top: 20, right: 480, bottom: 46, width: 10 }
        : { left: 0, top: 0, right: 528, bottom: 120, width: 528 };
    };
    Object.defineProperty(proto, 'offsetWidth', {
      configurable: true,
      get(this: FakeElement) {
        return cls(this).includes('pc-chips-menu') ? 300 : 0;
      },
    });
    Object.defineProperty(proto, 'parentElement', {
      configurable: true,
      get(this: FakeElement) {
        return this.parentNode;
      },
    });
    try {
      const { host, type, keys } = await mount();
      // The caret, and with it what you type after %, shows while the
      // field has the focus.
      await act(async () => on(keys()).onFocus());
      await type('%');
      const menu = findAll(host, (el) => el.getAttribute('role') === 'listbox')[0];
      expect(menu.style.left).toBe('228px');
      expect(menu.style.top).toBe('50px');
    } finally {
      proto.getBoundingClientRect = rect;
      delete proto.offsetWidth;
      delete proto.parentElement;
    }
  });

  it('keeps the selection inside a design that gets shorter under it', async () => {
    const host = doc.createElement('div');
    const root = createRoot(host as unknown as Element);
    let shrink = () => {};
    let select: (sel: ChipSelection) => void = () => {};
    const seen: (ChipSelection | null)[] = [];
    function Card() {
      const [pieces, setPieces] = useState<PromptPiece[]>(PIECES);
      const [pointing, setPointing] = useState<Pointing>(NOWHERE);
      const chips = useChipEditor(pieces, pointing, setPointing, () => Promise.resolve(null));
      shrink = () => setPieces(PIECES.slice(0, 2));
      select = chips.select;
      seen.push(chips.sel);
      return (
        <PromptChips
          pieces={pieces}
          units={chips.units}
          sel={chips.sel}
          env={env}
          state={STATE}
          onSelect={chips.select}
          run={chips.run}
          onUndo={() => {}}
        />
      );
    }
    await act(async () => root.render(<Card />));
    cleanups.push(async () => act(async () => root.unmount()));
    const n = unitsOf(PIECES).length;
    await act(async () => select({ anchor: n - 2, focus: n }));
    expect(seen[seen.length - 1]).toEqual({ anchor: n - 2, focus: n });
    // The design loses its group with no new selection, as when an edit
    // brings no parts back and the card describes the design again.
    await act(async () => shrink());
    const short = unitsOf(PIECES.slice(0, 2)).length;
    expect(seen[seen.length - 1]).toEqual({ anchor: short, focus: short });
  });

  it('keeps % as text when a space follows it', async () => {
    const { made, type } = await mount();
    await type('%');
    await type(' ');
    expect(made[0].ops).toEqual([{ op: 'set_text', piece: 0, text: 'H % ' }]);
  });

  it('ends a drag when the button comes up, though the card stops the mouseup', async () => {
    const { field } = await mount();
    const down = {
      button: 0,
      detail: 1,
      shiftKey: false,
      clientX: 12,
      clientY: 22,
      target: field,
      preventDefault() {},
    };
    await act(async () => on(field).onMouseDown(down));
    const up = listening.find((l) => l.type === 'mouseup');
    expect(up?.capture).toBe(true);
    const move = listening.find((l) => l.type === 'mousemove');
    await act(async () => move?.fn({ buttons: 0, clientX: 40, clientY: 40 }));
    expect(listening.filter((l) => l.type === 'mousemove' || l.type === 'mouseup')).toEqual([]);
  });
});
