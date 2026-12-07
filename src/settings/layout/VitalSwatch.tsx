import { useRef, useState, type CSSProperties } from 'react';
import type { Vital } from '../../ipc/uiConfigVitals';
import { VITAL_LABELS } from '../../panel/vitalsView';
import { ANSI_SLOT_LABELS } from '../../theme/appearanceSettings';
import { ANSI_SLOTS, type AnsiSlot } from '../../theme/baseAnsi';
import type { XtermPalette } from '../../theme/themes';
import { CheckIcon, cx } from '../../ui';
import {
  MenuItem,
  MenuSeparator,
  MenuSurface,
  type MenuCloseReason,
  type MenuPlacement,
} from '../../ui/MenuSurface';
import {
  colorChoices,
  COLOR_MARK_WORDS,
  type ColorChoice,
  type ColorMark,
} from './vitalColorMarks';

// A vital's color under Customize vitals: a 22 pt swatch of the color
// you picked, or a dashed ring for Default. A click opens the list Chat
// uses for a channel, Default and the theme's sixteen, each on its play
// palette color, with a check on your pick and a mark on a color near
// the low or warn tone. Custom… ends the list unless Theme colors only
// is on. It starts a color of your own from the one the vital shows, and
// the row then holds a hex field beside the swatch.

/** The list's width, and its gap under the swatch and past its right
 *  edge. */
const LIST_WIDTH = 232;
const LIST_GAP = 8;
const LIST_PAST = 6;

/** Where the list opens: under the swatch, its right edge 6 past the
 *  swatch's, and over the swatch at the window's foot. */
function listAt(swatch: DOMRect): MenuPlacement {
  return {
    x: swatch.right + LIST_PAST - LIST_WIDTH,
    y: swatch.bottom + LIST_GAP,
    flipY: swatch.top - LIST_GAP,
  };
}

export function VitalSwatch({
  vital,
  slot,
  palette,
  marks,
  customMark,
  custom,
  disabled,
  onPick,
}: {
  vital: Vital;
  /** The ANSI slot you picked, your own hex color, or undefined for
   *  Default. */
  slot: number | string | undefined;
  palette: XtermPalette;
  marks: Partial<Record<AnsiSlot, ColorMark>>;
  /** The mark of your own hex color, when it sits near a tone. */
  customMark: ColorMark | undefined;
  /** The color Custom… starts from, or null while Theme colors only
   *  keeps Custom… out of the list. */
  custom: string | null;
  disabled: boolean;
  /** Saves a slot, a hex color of your own, or null for Default. */
  onPick: (pick: number | string | null) => void;
}) {
  const button = useRef<HTMLButtonElement | null>(null);
  const [at, setAt] = useState<MenuPlacement | null>(null);
  const label = VITAL_LABELS[vital];
  const own = typeof slot === 'string' ? slot : null;
  const picked = typeof slot === 'number' ? ANSI_SLOTS[slot] : null;
  const shown = own ?? (picked === null ? null : palette[picked]);
  const name =
    own !== null ? `Custom, ${own}` : picked === null ? 'Default' : ANSI_SLOT_LABELS[picked];
  // Escape and a pick hand the keys back to the swatch. A click
  // elsewhere leaves them where it landed.
  const close = (reason: MenuCloseReason | 'pick') => {
    setAt(null);
    if (reason !== 'outside') button.current?.focus();
  };
  const pick = (next: number | string | null) => {
    close('pick');
    if (next !== (slot ?? null)) onPick(next);
  };
  const item = (choice: ColorChoice) => (
    <MenuItem
      key={choice.label}
      onSelect={() => pick(choice.slot)}
      trailing={
        choice.mark || choice.checked ? (
          <span className="st-vital-color-end">
            {choice.mark && (
              <span className="st-vital-color-mark">{COLOR_MARK_WORDS[choice.mark]}</span>
            )}
            {choice.checked && <CheckIcon className="menu-check" />}
          </span>
        ) : null
      }
    >
      <span
        className={cx('menu-swatch', choice.swatch === null && 'is-default')}
        style={choice.swatch === null ? undefined : { background: choice.swatch }}
      />
      {choice.label}
    </MenuItem>
  );
  const [fallback, ...slots] = colorChoices(palette, marks, slot);
  return (
    <>
      <button
        ref={button}
        type="button"
        className={cx('st-vital-swatch', shown === null && 'is-default', at && 'is-open')}
        style={shown === null ? undefined : ({ '--swatch': shown } as CSSProperties)}
        aria-label={`Color for ${label}, ${name}`}
        title={name}
        aria-haspopup="menu"
        aria-expanded={at !== null}
        disabled={disabled}
        onClick={(e) => setAt(at ? null : listAt(e.currentTarget.getBoundingClientRect()))}
      />
      {at && (
        <MenuSurface
          label={`Color for ${label}`}
          className="st-vital-colors"
          anchor={button.current}
          at={at}
          onClose={close}
        >
          {item(fallback)}
          <MenuSeparator />
          {slots.map(item)}
          {custom !== null && (
            <>
              <MenuSeparator />
              {item({
                slot: own ?? custom,
                label: 'Custom…',
                swatch: own ?? custom,
                mark: own === null ? undefined : customMark,
                checked: own !== null,
              })}
            </>
          )}
        </MenuSurface>
      )}
    </>
  );
}
