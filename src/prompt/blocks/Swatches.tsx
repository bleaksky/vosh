import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { scrollWithin } from '../../lib/scrollWithin';
import type { BandEnv } from '../../terminal/bandCells';
import { cx } from '../../ui';
import { readHexColorText } from '../../ui/colorText';
import { ColorWheel } from './ColorWheel';
import { useEditorWords } from './editorKind';
import { inkHex, newRun, sayInk, type InkSide } from './inks';

// The colors a block can take: your terminal's text or no background,
// the nine named ones, any color from the wheel or as hex, and by how
// full a value is.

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

const STEPS = [
  [
    'by-fullness',
    '5 steps',
    'linear-gradient(90deg, var(--pb-c-red) 33%, var(--pb-c-gold) 33% 66%, var(--pb-c-green) 66%)',
  ],
  ['by-tenths', '10 steps', 'linear-gradient(90deg, #f00, #ff0, #0f0)'],
] as const;

/** What every color field of the editor shares. */
export interface InkTools {
  env: BandEnv;
  /** The hex colors your prompt uses, the most used first. */
  used: readonly string[];
  /** The field whose wheel is open. It stays open as you pick another
   *  block. */
  wheel: InkSide | null;
  setWheel: (side: InkSide | null) => void;
}

interface SwatchesProps {
  label: string;
  side: InkSide;
  /** The color now, empty for none, or null while the blocks differ. */
  ink: string | null;
  /** The value has a percent, so its text can say how full it is. */
  full?: boolean;
  tools: InkTools;
  /** Changes with one `run` are one step to undo. */
  onInk: (ink: string, run?: string) => void;
  children?: ReactNode;
}

export function Swatches({
  label,
  side,
  ink,
  full = false,
  tools,
  onInk,
  children,
}: SwatchesProps) {
  const { env, used, wheel, setWheel } = tools;
  const open = wheel === side;
  const hex = inkHex(ink, side, env);
  // The name of the color you point at shows in place of the one you have.
  const [over, setOver] = useState<string | null>(null);
  const pulled = useRef(false);
  const place = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!pulled.current) return;
    pulled.current = false;
    scrollWithin(place.current, { block: 'nearest' });
  }, [open]);

  const swatch = (value: string, name: string, background: string, mark?: string) => (
    <button
      key={value}
      type="button"
      className={cx('pb-swatch', mark && 'is-none')}
      data-name={name}
      aria-label={name}
      aria-pressed={ink === value}
      style={{ background }}
      onClick={() => onInk(value)}
    >
      {mark}
    </button>
  );
  const steps = STEPS.find(([value]) => ink?.startsWith(value));
  return (
    <div
      className={cx('pb-field', side === 'line' && 'is-line')}
      onPointerOver={(e) => {
        const named = e.target instanceof Element ? e.target.closest('[data-name]') : null;
        setOver(named?.getAttribute('data-name') ?? null);
      }}
      onPointerLeave={() => setOver(null)}
    >
      <em className="pb-ink-name">
        {label}
        <i>{over ?? sayInk(ink, side)}</i>
      </em>
      <div className="pb-swatches is-names">
        {side !== 'bgTo' &&
          swatch(
            side === 'fgTo' ? 'plain' : '',
            sayInk('', side),
            'var(--xterm-bg)',
            side.startsWith('fg') ? 'A' : '∅',
          )}
        {NAMES.map((name) => swatch(name, sayInk(name, side), `var(--pb-c-${name})`))}
      </div>
      <div className="pb-own">
        <button
          type="button"
          className={cx('pb-btn pb-wheel-btn', open && 'is-on')}
          aria-expanded={open}
          onClick={() => {
            pulled.current = !open;
            setWheel(open ? null : side);
          }}
        >
          <i />
          Color wheel
        </button>
        <HexField ink={ink} hex={hex} sample={steps?.[2] ?? hex} onInk={onInk} />
      </div>
      {open && (
        <div ref={place} className="pb-wheel-place">
          <ColorWheel hex={hex} onHex={onInk}>
            <InPrompt used={used} swatch={(own) => swatch(own, own, own)} />
          </ColorWheel>
        </div>
      )}
      {full && (
        <div className="pb-own">
          <span>By how full</span>
          {STEPS.map(([value, name, sample]) => (
            <button
              key={value}
              type="button"
              className={cx('pb-btn pb-steps', ink === value && 'is-on')}
              data-name={sayInk(value, side)}
              aria-pressed={ink === value}
              onClick={() => onInk(value)}
            >
              <i style={{ background: sample }} />
              {name}
            </button>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

/** The colors your prompt had as the wheel opened for this block. They
 *  hold still while you drag, and the one you had is a way back. */
function InPrompt({
  used,
  swatch,
}: {
  used: readonly string[];
  swatch: (ink: string) => ReactNode;
}) {
  const [inks] = useState(used);
  const words = useEditorWords();
  if (inks.length === 0) return null;
  return (
    <>
      <span>{words.inYours}</span>
      <div className="pb-swatches">{inks.map(swatch)}</div>
    </>
  );
}

/** A color as hex. It applies once you typed or pasted the whole of it. */
function HexField({
  ink,
  hex,
  sample,
  onInk,
}: {
  ink: string | null;
  hex: string;
  sample: string;
  onInk: SwatchesProps['onInk'];
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const run = useRef('');
  const pressed = useRef(false);
  const read = (text: string, final: boolean) => {
    const found = readHexColorText(text, final);
    if (found.kind === 'color' && found.hex !== ink) onInk(found.hex, run.current);
  };
  const leave = () => {
    if (draft !== null) read(draft, true);
    setDraft(null);
  };
  return (
    <label className="pb-hex">
      <i style={{ background: sample } as CSSProperties} />
      <input
        className="pb-mono"
        autoCapitalize="off"
        autoComplete="off"
        spellCheck={false}
        aria-label="Hex color"
        placeholder={hex}
        value={draft ?? (ink?.startsWith('#') ? ink : '')}
        // The whole color is selected as you come in, so what you paste
        // takes its place.
        onPointerDown={(e) => {
          pressed.current = document.activeElement !== e.currentTarget;
        }}
        onFocus={(e) => {
          run.current = newRun();
          e.currentTarget.select();
        }}
        onClick={(e) => {
          if (pressed.current) e.currentTarget.select();
          pressed.current = false;
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          read(e.target.value, false);
        }}
        onBlur={leave}
        onKeyDown={(e) => {
          if (e.key === 'Enter') leave();
          // The menu around it moves with these keys.
          if (e.key.startsWith('Arrow')) e.stopPropagation();
        }}
      />
    </label>
  );
}
