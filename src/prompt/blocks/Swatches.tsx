import { useEffect, useRef } from 'react';
import { cx } from '../../ui';

// The colors a block can take: your terminal's text or no background, by
// how full a value is, the nine named ones, and one of your own.

const NAMES = [
  'red',
  'orange',
  'gold',
  'green',
  'cyan',
  'blue',
  'purple',
  'gray',
  'white',
] as const;

interface SwatchesProps {
  /** What the colors are for: the text, the background or an underline. */
  side: 'fg' | 'bg' | 'line';
  /** The color now, empty for none, or null while the blocks differ. */
  ink: string | null;
  /** The value has a percent, so its text can say how full it is. */
  full?: boolean;
  /** `more` is true while you drag in the color picker. */
  onInk: (ink: string, more: boolean) => void;
}

export function Swatches({ side, ink, full = false, onInk }: SwatchesProps) {
  const own = ink?.startsWith('#') ? ink : null;
  const swatch = (value: string, label: string, background: string, mark?: string) => (
    <button
      key={value}
      type="button"
      className={cx('pb-swatch', mark && 'is-none')}
      title={label}
      aria-label={label}
      aria-pressed={ink === value}
      style={{ background }}
      onClick={() => onInk(value, false)}
    >
      {mark}
    </button>
  );
  return (
    <div className="pb-swatches">
      {side === 'fg'
        ? swatch('', 'Your terminal text', 'var(--xterm-bg)', 'A')
        : swatch('', 'None', 'var(--xterm-bg)', '∅')}
      {full && side === 'fg' && (
        <>
          {swatch(
            'by-fullness',
            'By how full, five steps',
            'linear-gradient(90deg, var(--pb-c-red) 33%, var(--pb-c-gold) 33% 66%, var(--pb-c-green) 66%)',
          )}
          {swatch(
            'by-tenths',
            'By how full, ten steps',
            'linear-gradient(90deg, #f00, #ff0, #0f0)',
          )}
        </>
      )}
      {NAMES.map((name) => swatch(name, name, `var(--pb-c-${name})`))}
      <label
        className={cx('pb-swatch', own && 'is-on')}
        title="Your own color"
        style={{
          background: own ?? 'conic-gradient(#e55, #ec5, #5c5, #5cc, #55e, #e5e, #e55)',
        }}
      >
        <OwnColor color={own ?? '#d7875f'} onInk={onInk} />
      </label>
    </div>
  );
}

function OwnColor({ color, onInk }: { color: string; onInk: SwatchesProps['onInk'] }) {
  const field = useRef<HTMLInputElement | null>(null);
  // The picker's own events: input while you drag in it, change as you
  // let go or close it. React sends both as one.
  const heard = useRef(onInk);
  heard.current = onInk;
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const input = () => heard.current(el.value, true);
    el.addEventListener('input', input);
    return () => el.removeEventListener('input', input);
  }, []);
  return (
    <input ref={field} type="color" aria-label="Your own color" value={color} onChange={() => {}} />
  );
}
