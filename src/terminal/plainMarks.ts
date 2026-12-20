// The ticks and dashes of a prompt bar are cells of the second private
// use plane (crates/prompt/src/marks.rs), which no font outside Vosh
// draws. Copied text takes plain lines in their place, as the Mac
// renderer's copy does: a tick cell with a lit tick copies as │ and an
// unlit one as ╷, a full dash as ━, a part full one as ╸ and an empty one
// as ─.

import { markOf } from '../prompt/marks';

const DASHES = '─╸╸╸━';

/** `text` with every mark cell as its plain line. */
export function plainMarks(text: string): string {
  return text.replace(/[\u{100000}-\u{1000E5}]/gu, (c) => {
    const mark = markOf(c);
    if (mark === null) return c;
    if (mark.kind === 'dash') return DASHES[mark.quarters] ?? c;
    return mark.left.lit || mark.right.lit ? '│' : '╷';
  });
}
