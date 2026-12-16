import type { ReactNode } from 'react';
import { ColorField, Row, Select } from '../../ui';
import { markColor } from '../../terminal/lineMarks';
import { playPalette } from '../../theme/themes';
import { useActiveTheme } from '../../theme/useActiveTheme';
import { MARK_NAMED, MARK_OPTIONS, MARK_OWN as OWN } from '../../automation/markColors';

// The Mark row of a trigger: a bar beside each line it catches, in one
// of the theme's colors or a hex color of your own
// (src/terminal/lineMarks.ts draws it).

/** The color Your own starts from: the mark's color now when it is a
 *  hex color, or a soft violet. */
function startOwn(swatch: string | undefined): string {
  return swatch && /^#[0-9a-f]{6}$/i.test(swatch) ? swatch.toLowerCase() : '#e0a0ff';
}

export function MarkRow({
  mark,
  disabled,
  description,
  onChange,
}: {
  /** The mark the trigger draws, a theme color by name or #rrggbb, or
   *  undefined for none. */
  mark: string | undefined;
  disabled: boolean;
  /** A note under the row, such as what the preset has. */
  description?: ReactNode;
  onChange: (mark: string | undefined) => void;
}) {
  const theme = useActiveTheme();
  const palette = playPalette(theme, false);
  // A color you typed that names no option shows as your own.
  const own = mark !== undefined && !MARK_NAMED.has(mark);
  const value = own ? OWN : (mark ?? '');
  const swatch = mark ? markColor(mark, palette) : undefined;
  return (
    <Row
      label="Line mark"
      description={description ?? 'A bar beside each line this trigger catches.'}
    >
      <div className="st-mark-row">
        <Select
          width={160}
          value={value}
          options={MARK_OPTIONS}
          {...(swatch ? { swatch } : {})}
          disabled={disabled}
          onChange={(next) => {
            // Your own starts from the color the mark has now.
            if (next === OWN) onChange(own ? mark : startOwn(swatch));
            else onChange(next === '' ? undefined : next);
          }}
        />
        {own && !disabled && (
          <ColorField
            width={120}
            value={mark}
            hexOnly
            pickerLabel="Choose the mark color"
            aria-label="Mark color"
            onChange={(next) => onChange(next === '' ? undefined : next)}
          />
        )}
      </div>
    </Row>
  );
}
