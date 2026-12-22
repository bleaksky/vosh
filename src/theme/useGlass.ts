import { useEffect, useMemo, useState } from 'react';
import { nativeSurfaceSetGlass } from '../ipc/nativeSurface';
import { windowGlassBlurSet } from '../ipc/windows';
import type { GlassLook } from '../ipc/glassLook';
import { useGlassLook } from '../stores/config/glassLookStore';
import { nativeSurfaceEnabled } from '../terminal/terminalRenderer';
import { parseHex } from './color';
import type { ShadeAsk } from './shadeImage';
import { drawShadeOffThread } from './shadeOffThread';

// What your desktop shows through and the shade across the main window,
// from Settings, Theme, Glass and shade. The root carries data-glass,
// data-shade and data-shade-covers with the shares each part keeps, which
// styles/glass.css reads. The native renderer on a Mac draws the terminal
// column's ground and its shade itself, and the window blurs what lies
// behind it. Where xterm draws the terminal, a worker draws the shade with
// the native renderer's fade and grain (theme/shadeImage). Nothing here
// runs while both are off.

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

/** The window's size in CSS px and its device pixel ratio. */
interface Viewport {
  w: number;
  h: number;
  dpr: number;
}

function readViewport(): Viewport {
  return { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 };
}

/** Keep the window's size and pixel ratio while `on`. Moving the window
 *  to another display changes the ratio and sends a resize too. */
function useViewport(on: boolean): Viewport {
  const [viewport, setViewport] = useState(readViewport);
  useEffect(() => {
    if (!on) return;
    const update = () => {
      const next = readViewport();
      setViewport((prev) =>
        prev.w === next.w && prev.h === next.h && prev.dpr === next.dpr ? prev : next,
      );
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [on]);
  return viewport;
}

/** The theme's ground as the root holds it, watched while `on`. */
function useRootGround(on: boolean): string {
  const [ground, setGround] = useState('');
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    const read = () => setGround(root.style.getPropertyValue('--bg').trim());
    read();
    const watch = new MutationObserver(read);
    watch.observe(root, { attributes: true, attributeFilter: ['style', 'data-theme'] });
    return () => watch.disconnect();
  }, [on]);
  return ground;
}

/** The most device pixels a drawn shade holds, a 5K display at twice. */
const MOST_PIXELS = 5120 * 2880;

/** What to draw for the shade in a window of `viewport`, over the ground
 *  `ground`, or null for nothing: a shade that is off, a ground that is
 *  not hex, or a box not laid out yet. It covers the terminal column
 *  `column` or the whole window, at the window's device pixels, and a
 *  window past MOST_PIXELS draws it at fewer. */
export function shadeAsk(
  look: GlassLook,
  column: Box | null,
  viewport: Viewport,
  ground: string,
): ShadeAsk | null {
  if (look.shade === 'off') return null;
  const color = parseHex(ground);
  if (!color) return null;
  const box = look.covers === 'terminal' ? column : [0, 0, viewport.w, viewport.h];
  if (!box || box[2] < 1 || box[3] < 1) return null;
  const [, , w, h] = box;
  const dpr = Math.min(viewport.dpr, Math.sqrt(MOST_PIXELS / (w * h)));
  return {
    width: Math.max(1, Math.round(w * dpr)),
    height: Math.max(1, Math.round(h * dpr)),
    side: look.shade,
    alpha: glassShares(look).shade,
    ground: color,
  };
}

/** The drawn shade on the root and what it shows, or null. */
let drawn: { url: string; kind: string } | null = null;

/** The side, strength and ground of a drawing. Its size is not part of
 *  it, since a drawing of another size still shows the right shade. */
function kindOf(ask: ShadeAsk): string {
  return `${ask.side} ${ask.alpha} ${ask.ground.r},${ask.ground.g},${ask.ground.b}`;
}

function showDrawn(url: string, kind: string): void {
  const root = document.documentElement;
  root.style.setProperty('--shade-drawn', `url("${url}")`);
  root.dataset.shadeDrawn = '';
  if (drawn) URL.revokeObjectURL(drawn.url);
  drawn = { url, kind };
}

function dropDrawn(): void {
  if (!drawn) return;
  const root = document.documentElement;
  delete root.dataset.shadeDrawn;
  root.style.removeProperty('--shade-drawn');
  URL.revokeObjectURL(drawn.url);
  drawn = null;
}

/** How long a size holds still before the shade is drawn for it. */
const DRAW_WAIT_MS = 150;

/** Draw the shade where xterm draws the terminal, since the page's
 *  gradient comes out on Windows in a grid of dots. The gradient shows
 *  until the drawing lands. A new side, strength or ground drops the
 *  drawing at once, and a new size keeps it, stretched, until the next
 *  one lands. */
function useDrawnShade(look: GlassLook, column: Box | null): void {
  const on = look.shade !== 'off' && !nativeSurfaceEnabled();
  const viewport = useViewport(on);
  const ground = useRootGround(on);
  const alpha = glassShares(look).shade;
  const covers = look.covers;
  const side = look.shade;
  const ask = useMemo(
    () => (on ? shadeAsk(look, column, viewport, ground) : null),
    // look stands for its side, covers and strength, which alpha carries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [on, side, covers, alpha, column, viewport, ground],
  );

  useEffect(() => {
    if (!ask || drawn?.kind !== kindOf(ask)) dropDrawn();
    if (!ask) return;
    let stale = false;
    const timer = setTimeout(() => {
      void drawShadeOffThread(ask).then(async (png) => {
        if (stale || !png) return;
        const url = URL.createObjectURL(png);
        try {
          // Decode it before it shows, so the shade never blinks out.
          const img = new Image();
          img.src = url;
          await img.decode();
        } catch {
          URL.revokeObjectURL(url);
          return;
        }
        if (stale) URL.revokeObjectURL(url);
        else showDrawn(url, kindOf(ask));
      });
    }, DRAW_WAIT_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [ask]);

  useEffect(() => dropDrawn, []);
}

const SHARE_VARS = ['--glass-term-a', '--glass-band-a', '--glass-title-a', '--glass-panel-a'];
const SHADE_VARS = ['--shade-a', '--shade-pos', '--shade-size'];

/** Mark the root with the glass and the shade, tell the native renderer,
 *  and put the blur behind the window. */
function useGlass(): void {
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

  useDrawnShade(look, column);

  const blur = glassOn ? look.blur : 0;
  useEffect(() => {
    void windowGlassBlurSet(blur).catch(() => {});
  }, [blur]);
}

/** useGlass in a part of its own, so a resize it measures redraws
 *  nothing else of the window. */
export function Glass(): null {
  useGlass();
  return null;
}
