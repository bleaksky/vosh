import { useLayoutEffect, useRef, useState } from 'react';
import type { ScriptPaint } from '../../ipc/promptScript';
import type { StyleFlag } from './edits';
import { Swatches } from './Swatches';
import { useEscape } from '../../lib/escapeStack';
import { cx } from '../../ui';

// The styles past bold, italic, underline and strike, behind More.

type LineKind = 'double' | 'curly' | 'dotted' | 'dashed';

const FLAGS: readonly (readonly [StyleFlag, string])[] = [
  ['dim', 'Dim'],
  ['reverse', 'Reverse'],
  ['blink', 'Blink'],
];

const LINES: readonly (readonly [LineKind, string])[] = [
  ['double', 'Double underline'],
  ['curly', 'Curly underline'],
  ['dotted', 'Dotted underline'],
  ['dashed', 'Dashed underline'],
];

const CSS_LINE = { double: 'double', curly: 'wavy', dotted: 'dotted', dashed: 'dashed' } as const;

interface StylesMenuProps {
  st: ScriptPaint;
  onFlag: (flag: StyleFlag) => void;
  onLine: (kind: LineKind) => void;
  onLineInk: (ink: string, more: boolean) => void;
}

export function StylesMenu({ st, onFlag, onLine, onLineInk }: StylesMenuProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  useEscape(open, close);

  // Under the button, or over it with no room there, and gone once you
  // click or scroll anywhere else.
  useLayoutEffect(() => {
    const el = menu.current;
    const from = button.current?.getBoundingClientRect();
    if (!open || !el || !from) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const under = from.bottom + 6;
    const fits = under + h + 6 <= window.innerHeight || from.top - h - 6 <= 8;
    el.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, from.right - w))}px`;
    el.style.top = `${fits ? under : from.top - h - 6}px`;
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

  const some = st.dim || st.reverse || st.blink || st.underline?.kind;
  const item = (
    role: string,
    on: boolean,
    label: string,
    look: React.CSSProperties,
    act: () => void,
  ) => (
    <button
      key={label}
      type="button"
      className="pb-item"
      role={role}
      aria-checked={on}
      onClick={act}
    >
      <i className="pb-tick">{on ? '✓' : ''}</i>
      <span style={look}>{label}</span>
    </button>
  );
  return (
    <>
      <button
        ref={button}
        type="button"
        className={cx('pb-btn', some && 'is-on')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        More
      </button>
      {open && (
        <div ref={menu} className="pb-menu" role="menu" aria-label="More styles">
          {FLAGS.map(([flag, label]) =>
            item('menuitemcheckbox', !!st[flag], label, flagLook(flag), () => onFlag(flag)),
          )}
          <hr />
          {LINES.map(([kind, label]) =>
            item(
              'menuitemradio',
              st.underline?.kind === kind,
              label,
              { textDecoration: `underline ${CSS_LINE[kind]}` },
              () => onLine(kind),
            ),
          )}
          {st.underline && (
            <>
              <hr />
              <p>Underline color</p>
              <Swatches side="line" ink={st.underline.ink ?? ''} onInk={onLineInk} />
            </>
          )}
        </div>
      )}
    </>
  );
}

function flagLook(flag: StyleFlag): React.CSSProperties {
  if (flag === 'dim') return { opacity: 0.55 };
  if (flag === 'reverse') return { background: 'var(--pb-fg)', color: 'var(--xterm-bg)' };
  return {};
}
