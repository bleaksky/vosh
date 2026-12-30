import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { BandEnv } from '../../terminal/bandCells';
import { cx } from '../../ui';
import { columnsNeeded, lineColumns, wholePrompt, type BandSpan } from '../bandFit';
import { PromptLines } from '../PromptDock';
import { previewText } from './previewText';

// Your prompt as it draws, at the top of the editor. Each part of it
// belongs to a block: click a part to pick its block, and the parts of
// the blocks you pick have a ring.

/** The height of a row, and the space at the sides of the box. */
const ROW_PX = 24;
const SIDE_PX = 14;
/** How much taller a ring is than the letters it goes around. */
const RING_PX = 4;
/** The ascent and descent of a line in the terminal's face, in em. */
const LINE_EM = 1.32;

interface PreviewProps {
  /** The prompt, or null while there is none to draw yet. */
  ansi: string | null;
  spans: readonly BandSpan[];
  /** The rows it takes at most, whatever the moment. */
  mostRows: number;
  /** The columns of the game window, or null to say nothing of them. */
  gameCols: number | null;
  /** It shows on the fill of its band. */
  onBand: boolean;
  /** It has looks that show only on a pinned prompt, and it is not one. */
  needsPin: boolean;
  /** The place of each unit, by its count. */
  keys: readonly string[];
  /** The units you picked, by their count. */
  picked: ReadonlySet<number>;
  onPick: (piece: number) => void;
  /** The width of a character at the card's size. */
  cellWidth: number;
  env: BandEnv;
  blinkText: boolean;
}

export function Preview({
  ansi,
  spans,
  mostRows,
  gameCols,
  onBand,
  needsPin,
  keys,
  picked,
  onPick,
  cellWidth,
  env,
  blinkText,
}: PreviewProps) {
  const box = useRef<HTMLDivElement | null>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setRoom(el.clientWidth - 2 * SIDE_PX);
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const needs = useMemo(() => columnsNeeded(ansi ?? '', spans), [ansi, spans]);
  const text = previewText(room, needs, cellWidth);
  const { lines, spans: placed } = useMemo(
    () => wholePrompt(ansi ?? '', spans, text.cols),
    [ansi, spans, text.cols],
  );
  const wide = Math.max(0, ...lines.map(lineColumns));
  const over = gameCols === null ? 0 : needs - gameCols;
  const ring = LINE_EM * text.size + RING_PX;
  return (
    <div className={cx('pb-see', !onBand && 'is-plain')}>
      <div ref={box} className="pb-see-box" style={{ '--pb-rows': mostRows } as CSSProperties}>
        {ansi !== null && lines.length === 0 && (
          <span className="pb-see-none">Your prompt shows nothing here.</span>
        )}
        {room > 0 && lines.length > 0 && (
          <div
            className="pb-see-rows"
            style={{ width: wide * text.cell, height: lines.length * ROW_PX }}
          >
            <PromptLines
              lines={lines}
              cell={{ width: text.cell, height: ROW_PX }}
              fontSize={text.size}
              env={env}
              blinkText={blinkText}
            />
            {placed.map((span, i) => {
              const key = keys[span.piece];
              if (span.push || !key) return null;
              const cells = lines[span.row]?.cells.slice(span.col, span.col + span.width) ?? [];
              return (
                <span
                  key={i}
                  className={cx(
                    'pb-piece',
                    picked.has(span.piece) && 'is-on',
                    cells.every((cell) => !cell.ch.trim()) && 'is-blank',
                  )}
                  data-piece={key}
                  style={{
                    left: span.col * text.cell,
                    top: span.row * ROW_PX + (ROW_PX - ring) / 2,
                    width: span.width * text.cell,
                    height: ring,
                  }}
                  onClick={() => onPick(span.piece)}
                />
              );
            })}
          </div>
        )}
      </div>
      {over > 0 && (
        <p className="pb-see-long">
          {`Your prompt is ${over} character${over === 1 ? '' : 's'} too long for your game window.`}
        </p>
      )}
      {needsPin && (
        <p className="pb-see-long">
          Glow, flash, tint, pill and gradient show in the game only while your prompt is pinned.
        </p>
      )}
    </div>
  );
}
