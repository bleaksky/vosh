// Where the pointer is among the blocks. Each block says its place in
// data-unit, each line of a list the list in data-list, and the head of a
// group its arm in data-arm.

import type { Path, Place } from './tree';

export function pathKey(path: Path): string {
  return path.map(([unit, arm]) => `${unit}.${arm}`).join(',');
}

export function pathOf(key: string): Path {
  if (!key) return [];
  return key.split(',').map((step): [number, number] => {
    const [unit, arm] = step.split('.');
    return [Number(unit), Number(arm)];
  });
}

export function unitKey(path: Path, i: number): string {
  return `${pathKey(path)}|${i}`;
}

export function unitOf(key: string): { path: Path; i: number } {
  const [path, i] = key.split('|');
  return { path: pathOf(path), i: Number(i) };
}

/** How far a point is from a box. A line away counts more than a word
 *  away, so the nearest block is on the line you point at. */
export function farness(x: number, y: number, r: DOMRectReadOnly): number {
  const dy = y < r.top ? r.top - y : Math.max(0, y - r.bottom);
  const dx = x < r.left ? r.left - x : Math.max(0, x - r.right);
  return dy * 6 + dx;
}

function nearest(x: number, y: number, from: Iterable<HTMLElement>): HTMLElement | null {
  let best: HTMLElement | null = null;
  let least = Number.POSITIVE_INFINITY;
  for (const el of from) {
    const far = farness(x, y, el.getBoundingClientRect());
    if (far < least) {
      least = far;
      best = el;
    }
  }
  return best;
}

/** The place before or after a block, by the half of it you point at. A
 *  new line keeps what you drop before it, on its own line. */
function beside(el: HTMLElement, x: number): Place {
  const { path, i } = unitOf(el.dataset.unit ?? '');
  const box = el.getBoundingClientRect();
  const after = el.dataset.kind !== 'nl' && x > box.left + box.width / 2;
  return { path, i: after ? i + 1 : i };
}

/** The place between two blocks of `canvas` nearest to the pointer. */
export function placeAt(canvas: HTMLElement, x: number, y: number): Place {
  const under = document
    .elementsFromPoint(x, y)
    .filter((el): el is HTMLElement => el instanceof HTMLElement && canvas.contains(el));
  for (const el of under) {
    // The head of a group is the start of what is under it.
    if (el.dataset.arm !== undefined) {
      const { path, i } = unitOf(el.dataset.head ?? '');
      return { path: [...path, [i, Number(el.dataset.arm)]], i: 0 };
    }
    if (el.dataset.unit !== undefined && el.dataset.kind !== 'if') return beside(el, x);
    if (el.dataset.list !== undefined) {
      const units = [...el.children].filter(
        (child): child is HTMLElement =>
          child instanceof HTMLElement && child.dataset.unit !== undefined,
      );
      const near = nearest(x, y, units);
      return near ? beside(near, x) : { path: pathOf(el.dataset.list), i: 0 };
    }
  }
  const all = canvas.querySelectorAll<HTMLElement>('[data-unit]:not([data-kind="if"])');
  const near = nearest(x, y, all);
  return near ? beside(near, x) : { path: [], i: 0 };
}

/** The block under the pointer, a group by its head. */
export function unitUnder(target: Element): { path: Path; i: number } | null {
  const el = target.closest<HTMLElement>('[data-head], [data-unit]');
  if (!el) return null;
  if (el.dataset.head !== undefined) return unitOf(el.dataset.head);
  return el.dataset.kind === 'if' ? null : unitOf(el.dataset.unit ?? '');
}
