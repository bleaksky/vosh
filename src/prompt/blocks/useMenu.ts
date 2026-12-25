import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useEscape } from '../../lib/escapeStack';

const ITEMS = '[role^="menuitem"]';

/** A menu under its button, or over it with no room there. It goes once
 *  you click or scroll anywhere else, and the arrow keys move in it. */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  }, []);
  useEscape(open, close);

  // What the menu holds changes its size, so it finds its place on each
  // render.
  useLayoutEffect(() => {
    const el = menu.current;
    const from = button.current?.getBoundingClientRect();
    if (!open || !el || !from) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const under = from.bottom + 6;
    const lowest = Math.max(8, window.innerHeight - h - 6);
    const over = from.top - h - 6;
    el.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, from.right - w))}px`;
    el.style.top = `${under <= lowest || over <= 8 ? Math.min(under, lowest) : over}px`;
  });
  useLayoutEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const at = e.target;
      if (!(at instanceof Node)) return;
      if (menu.current?.contains(at) || button.current?.contains(at)) return;
      setOpen(false);
    };
    const kinds = ['pointerdown', 'wheel', 'touchmove'] as const;
    for (const kind of kinds) window.addEventListener(kind, away, { capture: true, passive: true });
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, away, true);
    };
  }, [open]);

  /** The arrow keys, on the button and in the menu. */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!open || !step) return;
    e.preventDefault();
    e.stopPropagation();
    const items = [...(menu.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    const at = items.findIndex((item) => item === document.activeElement);
    const next = at < 0 ? (step > 0 ? 0 : -1) : (at + step) % items.length;
    items.at(next)?.focus();
  };

  return { open, setOpen, close, button, menu, onKeyDown };
}
