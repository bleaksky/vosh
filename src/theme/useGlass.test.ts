import { describe, expect, it } from 'vitest';
import { DEFAULT_GLASS_LOOK } from '../ipc/glassLook';
import glassCss from '../styles/glass.css?raw';
import { glassShares, shadeAsk, terminalColumn } from './useGlass';

describe('glass shares', () => {
  it('keeps all of each color while nothing shows through', () => {
    expect(glassShares(DEFAULT_GLASS_LOOK)).toEqual({
      term: 1,
      band: 1,
      title: 1,
      panel: 1,
      shade: expect.closeTo(0.552, 5),
    });
  });

  it('lets each part through as the mockup does', () => {
    const at = (glass: typeof DEFAULT_GLASS_LOOK.glass) =>
      glassShares({ ...DEFAULT_GLASS_LOOK, glass, opacity: 70 });
    // A band keeps 15 points more than the ground it sits on.
    expect(at('window')).toMatchObject({ term: 0.7, title: 0.7, panel: 0.7 });
    expect(at('window').band).toBeCloseTo(0.85, 5);
    expect(at('terminal')).toMatchObject({ term: 0.7, title: 1, panel: 1 });
    expect(at('panels')).toMatchObject({ term: 1, band: 1, title: 1, panel: 0.7 });
    expect(glassShares({ ...DEFAULT_GLASS_LOOK, glass: 'window', opacity: 95 }).band).toBe(1);
  });

  it('never lets the shade go past 92 percent', () => {
    expect(glassShares({ ...DEFAULT_GLASS_LOOK, strength: 100 }).shade).toBeCloseTo(0.92, 5);
    expect(glassShares({ ...DEFAULT_GLASS_LOOK, strength: 0 }).shade).toBe(0);
  });
});

describe('the terminal column', () => {
  it('spans the terminal, the command line and the status line', () => {
    const parts = new Map<string, Partial<DOMRect>>();
    const doc = {
      querySelector: (sel: string) => {
        const rect = parts.get(sel);
        if (!rect) return null;
        const full = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, ...rect };
        return { getBoundingClientRect: () => full } as unknown as Element;
      },
    };
    expect(terminalColumn(doc)).toBeNull();
    parts.set('.shell-slot-term', { left: 220, top: 30, right: 900, bottom: 600, width: 680 });
    parts.set('.shell-slot-input', { left: 220, top: 600, right: 900, bottom: 640, width: 680 });
    parts.set('.shell-slot-status', { left: 220, top: 640, right: 900, bottom: 664, width: 680 });
    expect(terminalColumn(doc)).toEqual([220, 30, 680, 634]);
  });
});

describe('the shade drawn where xterm draws the terminal', () => {
  const viewport = { w: 1000, h: 600, dpr: 1.5 };
  const right = { ...DEFAULT_GLASS_LOOK, shade: 'right' as const, strength: 50 };

  it('covers the whole window at its device pixels', () => {
    expect(shadeAsk({ ...right, covers: 'window' }, null, viewport, '#070f12')).toEqual({
      width: 1500,
      height: 900,
      side: 'right',
      alpha: expect.closeTo(0.46, 5),
      ground: { r: 7, g: 15, b: 18 },
    });
  });

  it('covers the terminal column once it is laid out', () => {
    expect(shadeAsk(right, [220, 30, 680, 634], viewport, '#070f12')).toMatchObject({
      width: 1020,
      height: 951,
    });
    expect(shadeAsk(right, null, viewport, '#070f12')).toBeNull();
  });

  it('draws nothing while the shade is off or over a ground that is not hex', () => {
    expect(shadeAsk(DEFAULT_GLASS_LOOK, [0, 0, 10, 10], viewport, '#070f12')).toBeNull();
    expect(shadeAsk(right, [0, 0, 10, 10], viewport, 'rgb(7 15 18)')).toBeNull();
    expect(shadeAsk(right, [0, 0, 10, 10], viewport, '')).toBeNull();
  });

  it('draws a window larger than a 5K display at twice with fewer pixels', () => {
    const big = shadeAsk(
      { ...right, covers: 'window' },
      null,
      { w: 3840, h: 2160, dpr: 2 },
      '#000',
    );
    expect(big!.width * big!.height).toBeLessThanOrEqual(5120 * 2880 + 3840 + 2160);
    expect(big!.width / big!.height).toBeCloseTo(3840 / 2160, 2);
  });
});

describe('glass.css over the prompt editor', () => {
  it('keeps the card, the menus and the words it offers solid', () => {
    const rule = /:root\[data-glass\] \.pb \{([^}]*)\}/.exec(glassCss)?.[1] ?? '';
    for (const name of ['bg', 'inputband', 'raised']) {
      expect(rule).toContain(`--${name}: var(--glass-${name});`);
    }
  });
});

describe('glass.css where xterm draws the terminal', () => {
  const flat = glassCss.replace(/\s+/g, ' ');

  it('clears the grounds xterm paints of its own', () => {
    expect(flat).toContain(
      ':root:is([data-glass], [data-shade]):not([data-underlay]) .terminal-pane .xterm :is(.xterm-viewport, .xterm-screen) { background-color: transparent; }',
    );
  });

  it('keeps the live pane from drawing under the history pane', () => {
    expect(flat).toContain(
      ':root:is([data-glass], [data-shade]):not([data-underlay]) .terminal-area-split .terminal-pane-live { clip-path: inset(var(--split-history-h, 0px) 0 0 0); }',
    );
  });

  it('lets the drawn shade take the place of the gradient', () => {
    expect(flat).toContain(
      ':root[data-shade][data-shade-drawn] .shell { --shade-image: var(--shade-drawn); }',
    );
  });
});
