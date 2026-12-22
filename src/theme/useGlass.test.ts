import { describe, expect, it } from 'vitest';
import { DEFAULT_GLASS_LOOK } from '../ipc/glassLook';
import glassCss from '../styles/glass.css?raw';
import { glassShares, terminalColumn } from './useGlass';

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
});
