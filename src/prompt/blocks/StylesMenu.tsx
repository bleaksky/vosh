import type { ScriptPaint } from '../../ipc/promptScript';
import type { StyleFlag } from './edits';
import { Swatches, type InkTools } from './Swatches';
import { useMenu } from './useMenu';
import { cx } from '../../ui';

// The styles past bold, italic, underline and strike, behind More.

type LineKind = 'double' | 'curly' | 'dotted' | 'dashed';

type GlowKind = 'soft' | 'strong';

/** The looks that stand behind the letters. A block has one of them. */
const GROUNDS: readonly (readonly [StyleFlag, string])[] = [
  ['reverse', 'Reverse'],
  ['tint', 'Tint'],
  ['pill', 'Pill'],
];

const GLOWS: readonly (readonly [GlowKind, string])[] = [
  ['soft', 'Glow'],
  ['strong', 'Strong glow'],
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
  onGlow: (glow: GlowKind) => void;
  onLine: (kind: LineKind) => void;
  inks: InkTools;
  onLineInk: (ink: string, run?: string) => void;
}

export function StylesMenu({ st, onFlag, onGlow, onLine, inks, onLineInk }: StylesMenuProps) {
  const { open, setOpen, button, menu, onKeyDown } = useMenu();
  const some =
    st.dim ||
    st.reverse ||
    st.tint ||
    st.pill ||
    st.glow ||
    st.blink ||
    st.flash ||
    st.underline?.kind;
  const item = (
    role: string,
    on: boolean,
    label: string,
    look: React.CSSProperties | string,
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
      {typeof look === 'string' ? (
        <span className={look}>{label}</span>
      ) : (
        <span style={look}>{label}</span>
      )}
    </button>
  );
  const check = (flag: StyleFlag, label: string) =>
    item('menuitemcheckbox', !!st[flag], label, `pb-say-${flag}`, () => onFlag(flag));
  return (
    <>
      <button
        ref={button}
        type="button"
        className={cx('pb-btn', some && 'is-on')}
        aria-haspopup="menu"
        aria-expanded={open}
        onKeyDown={onKeyDown}
        onClick={() => setOpen(!open)}
      >
        More
      </button>
      {open && (
        <div
          ref={menu}
          className={cx('pb-menu', st.underline && 'has-inks')}
          role="menu"
          aria-label="More styles"
          onKeyDown={onKeyDown}
        >
          {check('dim', 'Dim')}
          {GROUNDS.map(([flag, label]) =>
            item('menuitemradio', !!st[flag], label, `pb-say-${flag}`, () => onFlag(flag)),
          )}
          <hr />
          {GLOWS.map(([glow, label]) =>
            item('menuitemradio', st.glow === glow, label, `fx-glow is-${glow}`, () =>
              onGlow(glow),
            ),
          )}
          <hr />
          {check('blink', 'Blink')}
          {check('flash', 'Flash')}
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
              <Swatches
                label="Underline color"
                side="line"
                ink={st.underline.ink ?? ''}
                tools={inks}
                onInk={onLineInk}
              />
            </>
          )}
        </div>
      )}
    </>
  );
}
