import type { Vital, VitalOff } from '../../ipc/uiConfigVitals';

// Where each vital draws in the preview of the Vitals page, for the
// button over it and for the place a drag lands on.

/** The edge of a pick inside the preview's own edge, and past what a
 *  vital draws when it shares its row. */
const INSET = 3;
const PAST = 5;

export interface Place {
  vital: VitalOff;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The box round what `el` draws. A row whose parts sit straight in the
 *  grid of its style has no box of its own, so it takes theirs. */
function drawnBox(el: HTMLElement): { left: number; right: number; top: number; bottom: number } {
  const own = el.getBoundingClientRect();
  if (own.width > 0 || el.children.length === 0) return own;
  const parts = [...el.children].map((part) => part.getBoundingClientRect());
  return {
    left: Math.min(...parts.map((r) => r.left)),
    right: Math.max(...parts.map((r) => r.right)),
    top: Math.min(...parts.map((r) => r.top)),
    bottom: Math.max(...parts.map((r) => r.bottom)),
  };
}

/** Where each vital draws inside `frame`, from its data-vital mark. */
export function placesIn(frame: HTMLElement): Place[] {
  const box = frame.getBoundingClientRect();
  const drawn = [...frame.querySelectorAll<HTMLElement>('[data-vital]')].map((el) => ({
    el,
    r: drawnBox(el),
  }));
  return drawn.map(({ el, r }) => {
    const { paddingLeft, paddingRight } = getComputedStyle(el);
    const beside = drawn.some(
      (o) => o.el !== el && o.r.top < r.bottom - 1 && o.r.bottom > r.top + 1,
    );
    // Beside another vital the padding is the gap between them, so the
    // edge goes in it. A vital with a row to itself keeps its padding.
    const pad = (side: string) => {
      const inside = parseFloat(side) || 0;
      return inside > 0 && !beside ? 0 : inside - PAST;
    };
    const left = Math.max(INSET, r.left - box.left + pad(paddingLeft));
    const right = Math.min(box.width - INSET, r.right - box.left - pad(paddingRight));
    const top = Math.max(INSET, r.top - box.top - 1);
    const bottom = Math.min(box.height - INSET, r.bottom - box.top + 1);
    return {
      vital: el.dataset.vital as VitalOff,
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(right - left),
      height: Math.round(bottom - top),
    };
  });
}

/** The vital whose place is nearest to a point. */
export function nearestVital(places: readonly Place[], x: number, y: number): Vital | null {
  let best: Vital | null = null;
  let least = Infinity;
  for (const p of places) {
    if (p.vital === 'opponent') continue;
    const dx = Math.max(p.left - x, 0, x - (p.left + p.width));
    const dy = Math.max(p.top - y, 0, y - (p.top + p.height));
    // A tie, such as a point inside two edges, goes to the nearer middle.
    const middle = Math.hypot(x - p.left - p.width / 2, y - p.top - p.height / 2);
    const far = Math.hypot(dx, dy) * 1000 + middle;
    if (far < least) {
      least = far;
      best = p.vital;
    }
  }
  return best;
}
