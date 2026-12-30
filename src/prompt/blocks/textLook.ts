import type { CSSProperties } from 'react';
import { bandRuns, type BandEnv } from '../../terminal/bandCells';
import type { ScriptPaint } from '../../ipc/promptScript';
import { parseSgrCells } from '../../terminal/sgrCells';
import { groundFx, letterClass, lookStyle } from '../../terminal/runLook';
import { cx } from '../../ui';

// The colors and styles of the terminal as CSS, for text the page draws.

export interface TextLook {
  style?: CSSProperties;
  className?: string | undefined;
  /** The color of each letter, in a gradient. */
  letters?: (string | undefined)[] | undefined;
}

/** The look a text draws in, from what the backend drew for it. One with
 *  no look of its own keeps the block's. */
export function textLook(st: ScriptPaint, ansi: string, env: BandEnv): TextLook {
  if (Object.keys(st).length === 0) return {};
  const [run] = bandRuns(parseSgrCells(ansi)[0] ?? [], env, Number.POSITIVE_INFINITY);
  if (!run) return {};
  const ground = groundFx(run);
  const letters = run.glyphs.map((glyph) => glyph.color);
  return {
    style: { ...lookStyle(run.look), ...ground.style },
    className: cx(letterClass(run.look), ground.className) || undefined,
    letters: letters.some(Boolean) ? letters : undefined,
  };
}
