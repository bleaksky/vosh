import { STATUS_STYLES, type StatusStyle } from '../../ipc/uiConfig';
import type { SelectOption } from '../../ui';

/** The name Settings gives each status bar style. */
export const STATUS_STYLE_LABELS: Readonly<Record<StatusStyle, string>> = {
  meters: 'Meters',
  compact: 'Compact',
  strip: 'Strip',
  dashboard: 'Dashboard',
  classic: 'Classic',
  inset: 'Inset',
  ticks: 'Ticks',
  dashes: 'Dashes',
};

/** What each status bar style draws, under its row. */
export const STATUS_STYLE_DESCRIPTIONS: Readonly<Record<StatusStyle, string>> = {
  meters: 'Your vitals and the tick fill the bar from edge to edge, so you can read them quickly.',
  compact: 'A line of values in small text. The Tick and time row sets its labels.',
  strip: 'Each vital and the tick get a small gauge on a raised bar.',
  dashboard: 'A taller bar with a caption above each value and a bar under each vital.',
  classic:
    'Your vitals share the bar, each with its label and percent before a bar and its numbers under it.',
  inset:
    'Your vitals share the bar, each with its numbers inside its bar and the change beside it.',
  ticks:
    'Each vital shows its label, a row of thin ticks and its numbers, as Ticks does in the panel.',
  dashes:
    'Each vital shows its label, a row of short dashes and its numbers, as Dashes does in the panel.',
};

export const STATUS_STYLE_OPTIONS: readonly SelectOption[] = STATUS_STYLES.map((value) => ({
  value,
  label: STATUS_STYLE_LABELS[value],
}));
