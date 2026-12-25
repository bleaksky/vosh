import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Piece } from './edits';
import { placeAt, unitUnder } from './places';
import { between, listAt, samePath, samePlace, type Place, type Range, type Tree } from './tree';

/** What you drag: blocks of the prompt, or a value from the list with
 *  what it draws there. */
export type Dragged = { blocks: Range } | { piece: Piece; sample: ReactNode };

interface BlockDrag {
  tree: Tree | null;
  canvas: RefObject<HTMLElement>;
  select: (next: Pick<Tree, 'sel' | 'car'>) => void;
  /** Send keys to the blocks. */
  focus: () => void;
  /** Blocks dropped at a place. */
  onMove: (from: Range, to: Place) => void;
  /** A value from the list dropped at a place. */
  onDrop: (piece: Piece, to: Place) => void;
}

interface Press {
  x: number;
  y: number;
  going: boolean;
  /** What a drag from here takes with it, or null for a drag over empty
   *  space, which selects. */
  dragged: Dragged | null;
  /** The block under the press, which a click selects. */
  unit: Range | null;
  place: Place | null;
}

/** How far the pointer goes before a press is a drag. */
const DRAG_PX = 5;
/** How far past its edge the prompt still takes a drop. */
const REACH = { x: 20, y: 24 };
/** How near its edge a drag scrolls the prompt, and by how much. */
const EDGE_PX = 24;
const EDGE_STEP = 12;

/** Clicks and drags on the blocks and on the list of values. */
export function useBlockDrag({ tree, canvas, select, focus, onMove, onDrop }: BlockDrag) {
  const press = useRef<Press | null>(null);
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [drop, setDrop] = useState<Place | null>(null);
  const to = useRef<Place | null>(null);
  const ghost = useRef<HTMLDivElement | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  // The click after a drag from the list, which must not add the value.
  const dropped = useRef(false);

  const putGhost = (el: HTMLDivElement | null) => {
    ghost.current = el;
    if (!el) return;
    el.style.left = `${pointer.current.x + 10}px`;
    el.style.top = `${pointer.current.y - 34}px`;
  };

  const handlers = useRef({ tree, select, onMove, onDrop });
  handlers.current = { tree, select, onMove, onDrop };

  const stop = useRef<() => void>(() => {});
  const start = useCallback(
    (next: Press) => {
      stop.current();
      press.current = next;
      const over = (x: number, y: number): Place | null => {
        const box = canvas.current;
        if (!box) return null;
        const r = box.getBoundingClientRect();
        const on =
          x > r.left - REACH.x &&
          x < r.right + REACH.x &&
          y > r.top - REACH.y &&
          y < r.bottom + REACH.y;
        if (!on) return null;
        if (y < r.top + EDGE_PX) box.scrollTop -= EDGE_STEP;
        else if (y > r.bottom - EDGE_PX) box.scrollTop += EDGE_STEP;
        return placeAt(box, x, y);
      };
      const move = (e: PointerEvent) => {
        const now = press.current;
        if (!now) return;
        if (!now.going && Math.hypot(e.clientX - now.x, e.clientY - now.y) < DRAG_PX) return;
        const first = !now.going;
        now.going = true;
        pointer.current = { x: e.clientX, y: e.clientY };
        if (now.dragged) {
          if (first) setDragged(now.dragged);
          putGhost(ghost.current);
          const place = over(e.clientX, e.clientY);
          if (first || !samePlace(place, to.current)) {
            to.current = place;
            setDrop(place);
          }
        } else if (canvas.current && now.place) {
          const sel = between(now.place, placeAt(canvas.current, e.clientX, e.clientY));
          handlers.current.select({ sel, car: sel ? null : now.place });
        }
      };
      const end = (e: PointerEvent, cancelled: boolean) => {
        const now = press.current;
        const place = to.current;
        stop.current();
        if (!now || cancelled) return;
        const { select: pick, onMove: moved, onDrop: added } = handlers.current;
        if (now.going) {
          if (!now.dragged) return;
          if ('piece' in now.dragged) {
            dropped.current = true;
            window.setTimeout(() => (dropped.current = false));
            if (place) added(now.dragged.piece, place);
          } else if (place) {
            moved(now.dragged.blocks, place);
          }
          return;
        }
        if (now.dragged && 'piece' in now.dragged) return;
        if (now.unit) pick({ sel: now.unit, car: null });
        else if (e.target instanceof Element) pick({ sel: null, car: now.place });
      };
      const up = (e: PointerEvent) => end(e, false);
      const cancel = (e: PointerEvent) => end(e, true);
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      stop.current = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        press.current = null;
        to.current = null;
        setDragged(null);
        setDrop(null);
        stop.current = () => {};
      };
    },
    [canvas],
  );
  useEffect(() => () => stop.current(), []);

  const onCanvasDown = (e: ReactPointerEvent<HTMLElement>) => {
    const box = canvas.current;
    const { tree: now, select: pick } = handlers.current;
    if (e.button !== 0 || !box || !now || !(e.target instanceof Element)) return;
    // A button in the canvas keeps its press.
    if (e.target.closest('button')) return;
    e.preventDefault();
    focus();
    const place = placeAt(box, e.clientX, e.clientY);
    const { sel, car } = now;
    const from = car ?? (sel && { path: sel.path, i: sel.a });
    if (e.shiftKey && from) {
      const range = between(from, place);
      if (range) pick({ sel: range, car: null });
      return;
    }
    const under = unitUnder(e.target);
    const unit = under && { path: under.path, a: under.i, b: under.i + 1 };
    const held =
      unit && sel && samePath(sel.path, unit.path) && unit.a >= sel.a && unit.a < sel.b
        ? sel
        : unit;
    start({
      x: e.clientX,
      y: e.clientY,
      going: false,
      dragged: held && listAt(now.script, held.path) ? { blocks: held } : null,
      unit,
      place,
    });
  };

  const onValueDown = (piece: Piece, sample: ReactNode, e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    start({
      x: e.clientX,
      y: e.clientY,
      going: false,
      dragged: { piece, sample },
      unit: null,
      place: null,
    });
  };

  return {
    /** What you drag now, for the ghost beside the pointer. */
    dragged,
    /** Where it lands if you let go. */
    drop,
    putGhost,
    onCanvasDown,
    onValueDown,
    /** True for the click that ends a drag from the list. */
    justDropped: () => dropped.current,
  };
}
