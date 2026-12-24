import type { CSSProperties } from 'react';
import {
  bandRuns,
  decorationLine,
  type BandCellLook,
  type BandEnv,
} from '../../terminal/bandCells';
import type { ScriptPaint } from '../../ipc/promptScript';
import { parseSgrCells } from '../../terminal/sgrCells';

// The colors and styles of the terminal as CSS, for text the page draws.

/** The CSS of a cell's look. */
export function lookStyle(look: BandCellLook): CSSProperties {
  return {
    color: look.color,
    background: look.background ?? undefined,
    fontWeight: look.bold ? 700 : undefined,
    fontStyle: look.italic ? 'italic' : undefined,
    textDecorationLine: decorationLine(look),
    textDecorationStyle: look.underline?.style,
    textDecorationColor: look.underline?.color ?? undefined,
  };
}

/** The look a text draws in, from what the backend drew for it. One with
 *  no look of its own keeps the block's. */
export function textStyle(st: ScriptPaint, ansi: string, env: BandEnv): CSSProperties {
  if (Object.keys(st).length === 0) return {};
  const [first] = parseSgrCells(ansi)[0] ?? [];
  const [run] = first ? bandRuns([first], env, 1) : [];
  return run ? lookStyle(run.look) : {};
}
