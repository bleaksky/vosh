import { useLayoutEffect, useMemo, useState } from 'react';
import type { Vital } from '../ipc/uiConfigVitals';
import { useVitalsOptions } from '../stores/config/vitalsOptionsStore';
import { useCombat, useFight } from '../stores/gmcp/combatStore';
import { useFightRounds } from '../stores/gmcp/roundsStore';
import { useVitals, useVitalsHistory } from '../stores/gmcp/vitalsStore';
import { usePlayPalette } from '../theme/fitGameColors';
import { themeTokens } from '../theme/themes';
import { useActiveTheme } from '../theme/useActiveTheme';
import { readPanelFace, readPanelGameFace, textWidth, usePanelFaceVersion } from './panelFace';
import { panelWidthOf, usePanelLayout } from './panelLayoutStore';
import { usePaneText } from './paneTextSize';
import { useVitalsHits } from './useVitalsHits';
import { VitalsFightChart } from './VitalsFightChart';
import type { MeasureText } from './vitalsLedgerFit';
import { VitalsText, type TextColors } from './VitalsText';
import {
  inksByFill,
  opponentHealth,
  shownRows,
  vitalInks,
  vitalsFlame,
  vitalsOn,
} from './vitalsView';
import { VitalsLayout } from './VitalsLayout';

// Your vitals, as the Vitals pane draws them. Each vital is a label,
// the value, and a meter that stays tertiary at rest and turns danger
// when the vital runs low. In a fight the opponent gets a row on top
// with its health in warn. Nothing pulses.
//
// Settings, Vitals shapes it. Density
// picks Rows, one row per vital, or One line, Health, Mana, and Moves
// side by side, each with its label at the left, its value at the
// right, and its meter under both. One line drops the labels only when
// they no longer fit beside the values, under about 360 pt for four
// digit health, and a panel too narrow for even the values stacks them
// in rows (vitalsLine.ts). Values writes each number as current and
// max, the current alone, or percent. Meter draws the 2 px line, the
// 4 px bar, or none at the panes' 22 px pitch. The rows, the text and
// the space round them scale with your panel size, as the panes do,
// and the meter keeps its px. Warn before you run low
// turns a vital warn under two thirds and danger under one third. The
// rules live in vitalsView.ts.
//
// What shows sets which vitals show and their order, and puts
// your opponent's row on top or at the bottom, or drops it. The footer
// holds the height of the vitals that show, and room for every vital
// you left on only while it waits for your vitals at login.
//
// While the game hides your vitals (Char.Vitals with the hidden flag,
// under lamented tears) each one reads `?` in its Values form, in
// tertiary, over an empty meter, and nothing warns. The opponent's
// health reads `?` the same way while Char.Combat withholds it or
// sends neither a percent nor a condition.
//
// While your pinned prompt hides your vitals, or you turned all three
// off, the footer keeps only the opponent row, so a fight still shows
// its health on the right. Out of a fight it draws nothing and the
// panes take its room.

// A color you pick for a vital under What shows is a slot of the
// play palette, so it follows Color vision, lifted to 3:1 on the panel.
// It colors the vital's label and its meter, never the number, and low
// and warn still turn the meter and the value.

// Show each hit, under What shows, leaves the part a hit took
// pale on every style with a fill, and Ladders holds its last peak lit
// (vitalsHit.ts, useVitalsHits.ts). Text and the status line leave it
// out.

// Text writes your vitals with your prompt's codes (VitalsText.tsx).

// Health first, Full bars and One chart are the looks made for the pane
// (VitalsLooks.tsx).

// Ledger draws columns of figures under the pane label caps
// (VitalsLedger.tsx). Meter sets the line under each column there.
// Gauges and Pips draw a pill or discs between each label and value
// (VitalsGauges.tsx, VitalsPips.tsx), their own marks, so Meter goes
// quiet for them. So do the drawn styles (VitalsDrawn.tsx), Bands (VitalsBands.tsx), which stands a tick where a fight began, and
// Ladders (VitalsLadders.tsx), which lights segments as a meter does.

/** `opponentOnly` keeps only the opponent row, for while your pinned
 *  prompt hides your vitals. `textColors` are the terminal settings the
 *  Text style draws its colors with. */
export function VitalsFooter({
  opponentOnly = false,
  textColors = NO_TEXT_COLORS,
}: { opponentOnly?: boolean; textColors?: TextColors | undefined } = {}) {
  const vitals = useVitals();
  const combat = useCombat();
  const fight = useFight();
  const rounds = useFightRounds();
  const history = useVitalsHistory();
  const options = useVitalsOptions();
  const theme = useActiveTheme();
  const palette = usePlayPalette();
  const picked = useMemo(
    () => vitalInks(options.colors, palette, themeTokens(theme)),
    [options.colors, palette, theme],
  );
  const flame = useMemo(() => vitalsFlame(palette, themeTokens(theme)), [palette, theme]);
  const style = options.style;
  // State, not a ref: a new style can draw a new section, and the width
  // has to follow the one on screen.
  const [section, setSection] = useState<HTMLElement | null>(null);
  const width = useFooterWidth(section, style !== 'rows');
  const { size } = usePaneText();
  // The vitals draw in the panel face at your panel size, so they
  // measure in it, again each time it changes or a face loads.
  const faceVersion = usePanelFaceVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const face = useMemo(() => readPanelFace(), [faceVersion]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const gameFace = useMemo(() => readPanelGameFace(), [faceVersion]);
  // Only the vitals the footer draws, none while it keeps the opponent
  // alone.
  const rows =
    vitals === null || opponentOnly
      ? []
      : shownRows(vitals, vitalsOn(options.order, options.off), options);
  // Gauges and Pips measure your opponent's health with your values.
  const foe = combat && !options.off.includes('opponent') ? combat : null;
  // The fight chart takes your opponent out of the style's own rows.
  const chart = options.fight === 'chart' && foe !== null && style !== 'text' ? foe : null;
  const inks = inksByFill(picked, rows, options.by_fill, palette, themeTokens(theme));
  const fillOf = (vital: Vital) => rows.find((row) => row.key === vital)?.pct ?? null;
  const hits = useVitalsHits(
    {
      hp: fillOf('hp'),
      mana: fillOf('mana'),
      move: fillOf('move'),
      foe: foe ? opponentHealth(foe).pct : null,
    },
    options.hit && style !== 'text',
    foe?.name ?? null,
  );
  if (style === 'text') {
    return (
      <VitalsText width={width} hostRef={setSection} colors={textColors} fightOnly={opponentOnly} />
    );
  }
  // Fit by each vital at its max, the widest its value reads, so the
  // footer does not jump between forms as a value loses a digit in a
  // fight. Only a new max, a new Values form, a new panel width, or a
  // new face moves it.
  const measure: MeasureText = (text, px, weight) =>
    textWidth(text, `${weight} ${px}px ${face}`, faceVersion);
  const measureGame: MeasureText = (text, px, weight) =>
    textWidth(text, `${weight} ${px}px ${gameFace}`, faceVersion);
  const block = (
    <VitalsLayout
      sectionRef={setSection}
      vitals={vitals}
      combat={chart ? null : combat}
      fight={fight}
      history={history}
      options={options}
      inks={inks}
      hits={hits}
      flame={flame}
      width={width}
      size={size}
      measure={measure}
      measureGame={measureGame}
      opponentOnly={opponentOnly}
    />
  );
  if (chart === null) return block;
  const drawn = <VitalsFightChart combat={chart} rounds={rounds?.rounds ?? []} />;
  return options.opponent === 'bottom' ? (
    <>
      {block}
      {drawn}
    </>
  ) : (
    <>
      {drawn}
      {block}
    </>
  );
}

/** The terminal's colors as they start, for a footer handed none. */
const NO_TEXT_COLORS: TextColors = { themeTerminalColors: false, brightBold: false };

/** The footer's drawn width while One line is chosen. It sits under
 *  the saved panel width when the window is too narrow for it, and the
 *  saved width stands in until the first measure. */
function useFooterWidth(section: HTMLElement | null, active: boolean): number {
  const saved = panelWidthOf(usePanelLayout());
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!active || !section) return;
    const measure = () => setWidth(section.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    return () => observer.disconnect();
  }, [section, active]);
  return width ?? saved;
}
