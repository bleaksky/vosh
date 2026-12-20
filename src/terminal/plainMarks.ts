// The ticks and dashes of a prompt bar are cells of the second private
// use plane (crates/prompt/src/marks.rs), which no font outside Vosh
// draws. Copied text takes plain lines in their place, as the Mac
// renderer's copy does: a full tick cell copies as │ and an empty one as
// ╷, a full dash as ━, a part full one as ╸ and an empty one as ─.

const FIRST = 0x100000;
const DASHES = '─╸╸╸━';

/** `text` with every mark cell as its plain line. */
export function plainMarks(text: string): string {
  return text.replace(/[\u{100000}-\u{100024}]/gu, (c) => {
    const at = (c.codePointAt(0) ?? FIRST) - FIRST;
    if (at >= 32) return DASHES[at - 32] ?? c;
    return at >= 16 ? '│' : '╷';
  });
}
