import type { WalkProgress } from '../ipc/session';
import type { WritingState } from '../ipc/writing';
import { editorPill } from '../writing/kinds';
import { editorLineOf } from './editorLine';

// The icon at the start of the command line, in place of the mark, while
// something changes what Enter does: a password prompt, the game's line
// editor on a text Vosh names, the game's pager, or a walk. One shows at
// a time, in that order. The line's placeholder names the mode in words,
// and a short count stays beside the icon while you type.

export type Mode = 'password' | 'editor' | 'pager' | 'walk';

export interface ModePill {
  mode: Mode;
  /** What the pill names, like Description. */
  name: string;
  /** What follows the name, like 4 of 30, or null for the name alone. */
  count: string | null;
  /** The count as it stays beside the icon, like 4/30, or null. */
  short: string | null;
  /** The editor holds more lines than its help allows. */
  warn: boolean;
  /** The line's placeholder while the mode lasts, which names it. */
  hint: string;
  /** The pill's accessible name. */
  label: string;
}

const EDITOR_HINT = 'Type @ on a blank line to finish';

const steps = (n: number) => (n === 1 ? '1 step left' : `${n} steps left`);

/** The pill the line shows now, or null for the mark. */
export function modeOf({
  password,
  writing,
  walk,
}: {
  password: boolean;
  writing: WritingState;
  walk: WalkProgress;
}): ModePill | null {
  if (password) {
    return {
      mode: 'password',
      name: 'Password',
      count: null,
      short: null,
      warn: false,
      hint: 'Password',
      label: 'Password',
    };
  }
  const editor = editorLineOf(writing);
  if (editor && writing.game !== 'pager') {
    const { pill, maxLines } = editorPill(editor.kind);
    // The line you are on is the one after those the editor holds.
    const at = writing.lines === null ? null : writing.lines + 1;
    const count = at === null ? null : maxLines === null ? `line ${at}` : `${at} of ${maxLines}`;
    const label = count === null ? pill : `${pill}, ${maxLines === null ? count : `line ${count}`}`;
    return {
      mode: 'editor',
      name: pill,
      count,
      short: at === null ? null : maxLines === null ? `${at}` : `${at}/${maxLines}`,
      warn: at !== null && maxLines !== null && at > maxLines,
      // The count stays beside the icon, so the hint leaves it out.
      hint: `${pill}. ${EDITOR_HINT}`,
      label,
    };
  }
  if (writing.game === 'pager' && writing.job === null) {
    return {
      mode: 'pager',
      name: 'More',
      count: null,
      short: null,
      warn: false,
      hint: 'More. Press Enter for the next page',
      label: 'More',
    };
  }
  if (walk.kind === 'walking') {
    const left = steps(walk.total - walk.done);
    return {
      mode: 'walk',
      name: 'Walking',
      count: left,
      short: `${walk.total - walk.done}`,
      warn: false,
      hint: `Walking, ${left}. Esc stops the walk`,
      label: `Walking, ${left}`,
    };
  }
  return null;
}
