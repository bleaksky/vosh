// The colors a trigger's line mark takes in Settings (src/settings/automation/
// MarkRow.tsx): None, six of the theme's colors by name, and Your own.

export const MARK_OWN = 'own';

/** The theme colors a mark takes by name, then None and Your own. */
export const MARK_OPTIONS = [
  { value: '', label: 'None' },
  { value: 'red', label: 'Red' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'green', label: 'Green' },
  { value: 'cyan', label: 'Cyan' },
  { value: 'blue', label: 'Blue' },
  { value: 'magenta', label: 'Magenta' },
  { value: MARK_OWN, label: 'Your own' },
] as const;

export const MARK_NAMED: ReadonlySet<string> = new Set(MARK_OPTIONS.map((o) => o.value));

/** A mark as its row says it, for a note on what a preset has. */
export function markWords(mark: unknown): string {
  if (typeof mark !== 'string' || mark === '') return 'no mark';
  const named = MARK_OPTIONS.find((o) => o.value === mark);
  return named ? named.label : mark;
}
