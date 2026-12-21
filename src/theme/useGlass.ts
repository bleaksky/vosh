import { useEffect, useState } from 'react';
import { nativeSurfaceSetGlass } from '../ipc/nativeSurface';
import { windowGlassBlurSet } from '../ipc/windows';
import type { GlassLook } from '../ipc/glassLook';
import { useGlassLook } from '../stores/config/glassLookStore';
import { nativeSurfaceEnabled } from '../terminal/terminalRenderer';

// What your desktop shows through and the shade across the main window,
// from Settings, Theme, Glass and shade. The root carries data-glass,
// data-shade and data-shade-covers with the shares each part keeps, which
// styles/glass.css reads. The native renderer on a Mac draws the terminal
// column's ground and its shade itself, and the window blurs what lies
// behind it. Nothing here runs while both are off.

/** A box in CSS px from the window's top left: x, y, width, height. */
export type Box = [number, number, number, number];

/** The parts the terminal column is made of. */
const COLUMN = ['.shell-slot-term', '.shell-slot-input', '.shell-slot-status'];

/** The terminal column: the terminal, the command line and the status
 *  line, in CSS px, or null before the shell is laid out. */
export function terminalColumn(doc: Pick<ParentNode, 'querySelector'> = document): Box | null {
  const rects = COLUMN.map((sel) => doc.querySelector(sel)?.getBoundingClientRect()).filter(
    (r): r is DOMRect => r !== undefined && r.width > 0,
  );
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((r) => r.left));
  const top = Math.min(...rects.map((r) => r.top));
  const right = Math.max(...rects.map((r) => r.right));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  return [left, top, right - left, bottom - top];
}

function sameBox(a: Box | null, b: Box | null): boolean {
  return a === b || (a !== null && b !== null && a.every((v, i) => v === b[i]));
}

/** How much of its color each part keeps, 1 for all of it, and how dark
 *  the shade gets, as the mockup works them out. */
export function glassShares(look: GlassLook) {
  const a = look.opacity / 100;
  const term = look.glass === 'window' || look.glass === 'terminal';
  const panel = look.glass === 'window' || look.glass === 'panels';
  return {
    term: term ? a : 1,
    band: term ? Math.min(1, a + 0.15) : 1,
    title: look.glass === 'window' ? a : 1,
    panel: panel ? a : 1,
    shade: Math.min(0.92, 0.92 * (look.strength / 100)),
  };
}

/** Keep the terminal column measured while `on`, null while not. */
function useTerminalColumn(on: boolean): Box | null {
  const [column, setColumn] = useState<Box | null>(null);
  useEffect(() => {
    if (!on) {
      setColumn(null);
      return;
    }
    const measure = () => {
      const next = terminalColumn();
      setColumn((prev) => (sameBox(prev, next) ? prev : next));
    };
    measure();
    const watch = new ResizeObserver(measure);
    for (const sel of ['.shell', ...COLUMN]) {
      const el = document.querySelector(sel);
      if (el) watch.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [on]);
  return column;
}

const SHARE_VARS = ['--glass-term-a', '--glass-band-a', '--glass-title-a', '--glass-panel-a'];
const SHADE_VARS = ['--shade-a', '--shade-pos', '--shade-size'];

/** Mark the root with the glass and the shade, tell the native renderer,
 *  and put the blur behind the window. */
export function useGlass(): void {
  const look = useGlassLook();
  const glassOn = look.glass !== 'off';
  const shadeOn = look.shade !== 'off';
  const column = useTerminalColumn(glassOn || (shadeOn && look.covers === 'terminal'));

  useEffect(() => {
    const root = document.documentElement;
    const shares = glassShares(look);
    if (glassOn) {
      root.dataset.glass = look.glass;
      root.style.setProperty('--glass-term-a', String(shares.term));
      root.style.setProperty('--glass-band-a', String(shares.band));
      root.style.setProperty('--glass-title-a', String(shares.title));
      root.style.setProperty('--glass-panel-a', String(shares.panel));
    } else {
      delete root.dataset.glass;
      for (const name of SHARE_VARS) root.style.removeProperty(name);
    }
    if (shadeOn) {
      root.dataset.shade = look.shade;
      root.dataset.shadeCovers = look.covers;
      const box = look.covers === 'terminal' ? column : null;
      root.style.setProperty('--shade-a', String(shares.shade));
      root.style.setProperty('--shade-pos', box ? `${box[0]}px ${box[1]}px` : '0 0');
      root.style.setProperty('--shade-size', box ? `${box[2]}px ${box[3]}px` : '100vw 100vh');
    } else {
      delete root.dataset.shade;
      delete root.dataset.shadeCovers;
      for (const name of SHADE_VARS) root.style.removeProperty(name);
    }
    if (nativeSurfaceEnabled()) {
      void nativeSurfaceSetGlass({
        ground: shares.term,
        groundRect: glassOn ? column : null,
        band: shares.band,
        shade: look.shade === 'off' ? null : look.shade,
        shadeAlpha: shares.shade,
        shadeRect: shadeOn && look.covers === 'terminal' ? column : null,
      }).catch(() => {});
    }
  }, [look, glassOn, shadeOn, column]);

  const blur = glassOn ? look.blur : 'none';
  useEffect(() => {
    void windowGlassBlurSet(blur).catch(() => {});
  }, [blur]);
}
