import { GROUP_STYLES, type GroupStyle } from '../../ipc/uiConfig';
import type { MenuChoice } from '../affects/affectsDisplay';

// The Group pane's looks and the pieces of dotted tails, kept pure for
// the unit tests.

/** Each Group pane style's name, as the pane menu and Settings write it. */
export const GROUP_STYLE_LABELS: Readonly<Record<GroupStyle, string>> = {
  meters: 'Meters',
  tails: 'Dotted tails',
};

/** The pane menu's style choices, checked on `style`. */
export function groupStyleChoices(style: GroupStyle): MenuChoice<GroupStyle>[] {
  return GROUP_STYLES.map((value) => ({
    value,
    label: GROUP_STYLE_LABELS[value],
    checked: value === style,
  }));
}

/** A whole percent from 0 to 100 from what the game sent, or null for
 *  none. */
export function asPct(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}
