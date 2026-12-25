import type { ScriptPaint } from '../../ipc/promptScript';
import type { StyleFlag } from './edits';
import { Swatches, type InkTools } from './Swatches';
import { useMenu } from './useMenu';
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
  inks: InkTools;
  onLineInk: (ink: string, run?: string) => void;
}

export function StylesMenu({ st, onFlag, onLine, inks, onLineInk }: StylesMenuProps) {
  const { open, setOpen, button, menu, onKeyDown } = useMenu();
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

function flagLook(flag: StyleFlag): React.CSSProperties {
  if (flag === 'dim') return { opacity: 0.55 };
  if (flag === 'reverse') return { background: 'var(--pb-fg)', color: 'var(--xterm-bg)' };
  return {};
}
