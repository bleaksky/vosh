import type { CSSProperties } from 'react';
import { decorationLine, type BandCellLook, type BandRun } from './bandCells';
import type { Flashes } from './cellFx';

// The CSS of terminal text, with the classes and styles of the looks no
// terminal has (cellFx.ts, styles/cellFx.css). The pinned prompt, which
// places each letter on its own, and TextRuns share them.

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

/** The class of the letters of `look`, which glow while nothing fills
 *  their cells. */
export function letterClass({ fx }: BandCellLook): string | undefined {
  return fx?.glow && !fx.fill ? `fx-glow is-${fx.glow}` : undefined;
}

/** The class and the style of the ground of `run`: the light round a
 *  filled one, its round ends, and its flash while `flashes` holds it. */
export function groundFx(
  { look: { fx }, ends }: BandRun,
  flashes?: Flashes,
): { className?: string | undefined; style?: CSSProperties } {
  if (!fx) return {};
  const flash = fx.flash !== null && flashes?.has(fx.id) ? fx.flash : null;
  const lit = fx.glow && fx.fill;
  const names = [lit && `fx-lit is-${fx.glow}`, flash && 'fx-flash'].filter(Boolean);
  const side = (on: boolean) => (on ? '0.72em' : '0');
  return {
    className: names.length > 0 ? names.join(' ') : undefined,
    style: {
      ...(lit && { '--fx-fill': fx.fill }),
      ...(flash && { '--fx-flash': flash }),
      ...(ends && {
        borderRadius: `${side(ends.left)} ${side(ends.right)} ${side(ends.right)} ${side(ends.left)}`,
      }),
    } as CSSProperties,
  };
}

/** A key for each of `runs`. The runs of a piece that can flash keep
 *  theirs while they move, so a flash goes on through the next drawing,
 *  and take a new one as they light up, so it starts from the top. */
export function runKeys(runs: readonly BandRun[], flashes?: Flashes): string[] {
  const nth = new Map<number, number>();
  return runs.map(({ col, look: { fx } }) => {
    if (!fx?.flash) return String(col);
    const n = nth.get(fx.id) ?? 0;
    nth.set(fx.id, n + 1);
    return `${fx.id}.${n}.${flashes?.get(fx.id) ?? 0}`;
  });
}
