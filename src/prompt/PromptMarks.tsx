import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { bandRowsTop, type CellSize } from './pinnedDock';
import { fitBand, linesPlain } from './bandFit';
import {
  dockMapper,
  rawLayout,
  textMapper,
  type Box,
  type MarkLayout,
  type RawMark,
} from './promptPieces';
import { bandPlain } from './promptPointer';
import { findOnScreen, type ScreenAsk } from './promptScreen';
import type { PromptOpenRow, PromptShowState } from '../ipc/prompt';
import { onOutput } from '../ipc/terminal';
import { getPinnedBand } from '../stores/session/pinnedPromptStore';
import { getSelected } from '../stores/session/sessionsStore';
import type { PromptCardHost } from './PromptCard';

// The prompt card's marks while it reads your codes: the accent tint on
// each value Vosh reads in the game's own line, and the warn ring on a
// run it cannot read. They are DOM over the terminal, tints and 1 px
// rings that leave the glyphs readable. They draw only while the
// terminal shows its newest rows.

interface PromptMarksProps {
  host: PromptCardHost;
  show: PromptShowState | null;
  cell: CellSize | null;
  /** The open row as the card last read it. */
  openRow: PromptOpenRow | null;
  /** The marks on the game's own lines. */
  raw: readonly RawMark[] | null;
  /** The game's own line to find on screen, where no open row shows it:
   *  while the profile reads no prompt, and while you point at the line
   *  on another game. */
  screen: ScreenAsk | null;
  refresh: number;
}

const NONE: MarkLayout = { values: [], warn: [] };

function boxStyle(box: Box): CSSProperties {
  return { left: box.left, top: box.top, width: box.width, height: box.height };
}

export function PromptMarks({ host, show, cell, openRow, raw, screen, refresh }: PromptMarksProps) {
  const [layout, setLayout] = useState<MarkLayout>(NONE);
  const pinned = show?.show === 'pinned' && show.capture;

  const measure = useCallback(async (): Promise<MarkLayout> => {
    if (pinned) {
      const dock = host.dock();
      const band = getPinnedBand();
      if (!dock || !band || !cell || !raw || !openRow) return NONE;
      const r = dock.getBoundingClientRect();
      const rows = Number(dock.getAttribute('data-rows')) || 1;
      // The rows as the band fitted them to the terminal's columns
      // (src/prompt/bandFit.ts).
      const fit = fitBand(band.text, band.spans, rows, cell.cols);
      const shown = fit.lines.length;
      const plain = bandPlain(band.text).split('\n');
      linesPlain(fit.lines).forEach((line, i) => {
        plain[fit.first + i] = line;
      });
      const mapper = dockMapper({
        left: r.left,
        rowsTop: r.top + bandRowsTop(rows, shown, cell.height),
        first: fit.first,
        shown,
        cellW: cell.width,
        cellH: cell.height,
      });
      // The game's own lines are the band's last rows.
      const from = plain.length - openRow.raw_lines.length;
      return rawLayout(
        raw.map((m) => ({ ...m, row: m.row + from })),
        mapper,
      );
    }
    const term = host.terminal();
    const grid = term?.grid() ?? null;
    if (!term || !grid) return NONE;
    // No open row shows the game's line, so the marks find it on screen:
    // the last text there while Vosh reads your codes, every row of its
    // shape while you point at it.
    if (screen && (screen.mode === 'shape' || !openRow)) {
      const shown = await term.screenRows().catch(() => null);
      if (!shown?.atBottom) return NONE;
      const layouts = findOnScreen(shown.rows, screen, shown.cols).map((found) =>
        rawLayout(
          screen.marks(found.lines),
          textMapper(
            found.lines.join('\n'),
            { gen: 0, row: found.row, col: 0, cols: shown.cols, atBottom: true },
            grid,
          ),
        ),
      );
      return {
        values: layouts.flatMap((l) => l.values),
        warn: layouts.flatMap((l) => l.warn),
      };
    }
    if (!openRow || !raw) return NONE;
    const region = await term.promptRegion().catch(() => null);
    if (!region || region.gen !== openRow.gen || !region.atBottom) return NONE;
    return rawLayout(raw, textMapper(openRow.raw_lines.join('\n'), region, grid));
  }, [pinned, host, cell, openRow, raw, screen]);

  const run = useCallback(() => {
    let alive = true;
    void measure().then((next) => {
      if (alive) setLayout(next);
    });
    return () => {
      alive = false;
    };
  }, [measure]);

  useEffect(() => run(), [run, refresh]);

  // The marks follow the terminal as it resizes or scrolls.
  useEffect(() => {
    const area = host.area();
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => run());
    };
    const observer = area ? new ResizeObserver(later) : null;
    if (area) observer?.observe(area);
    window.addEventListener('resize', later);
    area?.addEventListener('wheel', later, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', later);
      area?.removeEventListener('wheel', later);
    };
  }, [host, run]);

  // Found on screen, the line moves as the game's text arrives, so the
  // marks look again once the terminal has written it.
  const finding = screen !== null;
  useEffect(() => {
    if (!finding) return;
    let timer = 0;
    let stop: (() => void) | null = null;
    let alive = true;
    // Only the terminal of the session in front moves the line.
    void onOutput(
      (session) => session === getSelected(),
      () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => run(), 60);
      },
    ).then((fn) => (alive ? (stop = fn) : fn()));
    return () => {
      alive = false;
      window.clearTimeout(timer);
      stop?.();
    };
  }, [finding, run]);

  return (
    <div className="pc-marks" aria-hidden="true">
      {layout.warn.map((b, i) => (
        <span key={`w${i}`} className="pc-mark-warn" style={boxStyle(b)} />
      ))}
      {layout.values.map((b, i) => (
        <span key={`v${i}`} className="pc-mark-value" style={boxStyle(b)} />
      ))}
    </div>
  );
}
