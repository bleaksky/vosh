import { useEffect, type RefObject } from 'react';

/** Light the block you point at and its part in the preview, whichever
 *  of the two is under the pointer. The mark goes on the elements
 *  themselves, so to point at one draws nothing else again. */
export function useNear(root: RefObject<HTMLElement>, off: boolean): void {
  useEffect(() => {
    const el = root.current;
    if (!el || off) return;
    const clear = () => {
      for (const near of el.querySelectorAll('[data-near]')) near.removeAttribute('data-near');
    };
    const over = (e: PointerEvent) => {
      clear();
      const at = e.target instanceof Element ? e.target.closest('[data-piece], [data-unit]') : null;
      const key = at?.getAttribute('data-piece') ?? at?.getAttribute('data-unit');
      if (!key) return;
      const same = `[data-piece="${key}"], [data-unit="${key}"]`;
      for (const near of el.querySelectorAll(same)) near.setAttribute('data-near', '');
    };
    el.addEventListener('pointerover', over);
    el.addEventListener('pointerleave', clear);
    return () => {
      clear();
      el.removeEventListener('pointerover', over);
      el.removeEventListener('pointerleave', clear);
    };
  }, [root, off]);
}
