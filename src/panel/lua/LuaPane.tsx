import { useEffect, useMemo, type CSSProperties, type ReactNode } from 'react';
import { colorize } from '../../automation/colorTokens';
import {
  luaPaneClick,
  type LuaBlock,
  type LuaButton,
  type LuaColor,
  type LuaPane as LuaPaneData,
} from '../../ipc/panes';
import type { PluginRow } from '../../ipc/scripts';
import { useLuaPane } from '../../stores/session/luaPanesStore';
import { usePluginRows } from '../../stores/session/pluginRowsStore';
import { ANSI_SLOTS, type AnsiSlot } from '../../theme/baseAnsi';
import { BLACK, contrast, indexedRgb, parseHex, toHex, WHITE } from '../../theme/color';
import { usePlayPalette } from '../../theme/fitGameColors';
import { themeTokens, type XtermPalette } from '../../theme/themes';
import { useActiveTheme } from '../../theme/useActiveTheme';
import { parseSgrCells, type CellAttrs, type CellColor } from '../../terminal/sgrCells';
import { Button } from '../../ui/Button';
import { chatInks, type ChatGround, type ChatInk } from '../chat/chatColors';
import { closeHere, updateLeafProps, usePaneLeaf } from '../paneActions';
import { PaneHeader, PaneMeta } from '../PaneHeader';
import { areaMask } from '../dither';
import { chartPaths } from './chartPaths';
import { DashBar, TickBar } from '../VitalsTicks';
import { PixelDigits } from '../../ui/PixelDigits';

// A pane a plugin draws with mud.pane,
// from the session in front. Its header names it by the title the plugin
// draws now, else the last title it showed, else its id, with the
// plugin's meta beside it. Rows and gauges line up like the Group pane.
// A line takes Vosh color codes like {red}, as Replace with does, drawn
// in the game face with each color lifted to 3:1 on the panel as chat
// does. A row may sit on a color, and a gauge may draw as a bar the
// width of the row with its label and words inside, or as the ticks or
// dashes of the vitals. A chart draws a list as a line over a dithered
// area, as Traces does, and digits draw a number in large pixels. A
// rule is a hairline. Buttons sit in one row that wraps, and a
// click runs the plugin's function for that button, which sends what it
// likes and draws the pane again. Every word is a text node, so a plugin
// cannot put markup on the page.
//
// While the plugin draws nothing, the pane says why: the plugin is off,
// Vosh stopped it, or you removed it, which offers to close the pane. A
// plugin that is on but has not drawn the pane yet leaves the body
// empty, since there is nothing yet to say.

export function LuaPane() {
  const leaf = usePaneLeaf();
  const plugin = leaf?.props.plugin ?? '';
  const id = leaf?.props.id ?? '';
  const pane = useLuaPane(plugin, id);
  const plugins = usePluginRows();
  const theme = useActiveTheme();
  const palette = usePlayPalette();
  const ground = useMemo(() => themeTokens(theme), [theme]);
  const live = pane?.title.trim() ?? '';
  const leafId = leaf?.id;
  const saved = leaf?.props.title;

  // The leaf keeps the last title, so the pane names itself while its
  // plugin is not running.
  useEffect(() => {
    if (leafId !== undefined && live.length > 0 && live !== saved) {
      updateLeafProps(leafId, { title: live });
    }
  }, [leafId, live, saved]);

  if (!leaf) return null;
  return (
    <LuaPaneView
      plugin={plugin}
      title={live || saved?.trim() || id}
      pane={pane}
      row={plugins === null ? undefined : (plugins.find((p) => p.name === plugin) ?? null)}
      palette={palette}
      ground={ground}
      onClose={() => closeHere(leaf.id)}
    />
  );
}

/** The pane drawn from plain values, so each state renders in a test.
 *  `row` is the plugin's row, null when you removed the plugin and
 *  undefined before the list comes. */
export function LuaPaneView({
  plugin,
  title,
  pane,
  row,
  palette,
  ground,
  onClose,
}: {
  plugin: string;
  title: string;
  pane: LuaPaneData | undefined;
  row: PluginRow | null | undefined;
  palette: XtermPalette;
  ground: ChatGround;
  onClose: () => void;
}) {
  const inks = useMemo(() => chatInks(palette, ground), [palette, ground]);
  const meta = pane?.meta.trim() ?? '';

  const wordsCh = useMemo(() => gaugeWordsCh(pane?.blocks ?? []), [pane]);

  let body: ReactNode = null;
  if (pane) {
    body = (
      <ul className="pane-rows">
        {pane.blocks.map((block, i) => (
          <Block key={i} block={block} wordsCh={wordsCh} palette={palette} inks={inks} />
        ))}
      </ul>
    );
  } else if (row === null) {
    body = (
      <>
        <p className="pane-empty">You removed {plugin}, so nothing fills this pane.</p>
        <div className="pane-lua-close">
          <Button onClick={onClose}>Close the pane</Button>
        </div>
      </>
    );
  } else if (row?.stopped) {
    body = (
      <p className="pane-empty">
        Vosh stopped {plugin}. Save it under Scripts in Settings or restart Vosh to fill this pane.
      </p>
    );
  } else if (row && !row.on) {
    body = (
      <p className="pane-empty">
        This pane fills when {plugin} is on. Turn it on under Scripts in Settings.
      </p>
    );
  }

  return (
    <>
      <PaneHeader title={title} meta={meta ? <PaneMeta>{meta}</PaneMeta> : null} />
      <div className="pane-body">{body}</div>
    </>
  );
}

function Block({
  block,
  wordsCh,
  palette,
  inks,
}: {
  block: LuaBlock;
  /** The width of the words beside each gauge, or null while every
   *  gauge shows its percent. */
  wordsCh: number | null;
  palette: XtermPalette;
  inks: Record<AnsiSlot, ChatInk>;
}) {
  switch (block.kind) {
    case 'row': {
      if (block.color === undefined) {
        return (
          <li className="pane-row">
            <span className="pane-row-name">{block.label}</span>
            <span className="pane-row-value">{block.value}</span>
          </li>
        );
      }
      // A row on a color of the plugin's, its words black or white by
      // which reads on it.
      const tint = paintOf(block.color, palette);
      return (
        <li
          className="pane-row pane-lua-tinted"
          style={{ '--row-tint': tint, '--row-on': inkOn(tint) } as CSSProperties}
        >
          <span className="pane-row-name">{block.label}</span>
          <span className="pane-row-value">{block.value}</span>
        </li>
      );
    }
    case 'gauge': {
      const pct = gaugePct(block.value, block.max);
      const fill = block.color === undefined ? undefined : paintOf(block.color, palette);
      const track = block.track === undefined ? undefined : paintOf(block.track, palette);
      if (block.bar) {
        // The words draw twice, once for the empty part and once
        // clipped to the full part, so each reads on its own ground.
        const words = gaugeWords(block);
        const text = (over: boolean) => (
          <span
            className={over ? 'pane-lua-bar-text is-over' : 'pane-lua-bar-text'}
            aria-hidden={over || undefined}
          >
            <span className="pane-lua-bar-name">{block.label}</span>
            {words !== '' && <span className="pane-lua-bar-words">{words}</span>}
          </span>
        );
        return (
          <li
            className="pane-row pane-lua-bar"
            style={
              {
                '--bar-pct': `${pct}%`,
                '--bar-fill': fill,
                '--bar-on-fill': fill && inkOn(fill),
                '--bar-track': track,
                '--bar-on-track': track && inkOn(track),
              } as CSSProperties
            }
          >
            {text(false)}
            {text(true)}
          </li>
        );
      }
      if (block.marks) {
        const Marks = block.marks === 'ticks' ? TickBar : DashBar;
        return (
          <li className="pane-row">
            <span className="pane-row-name">{block.label}</span>
            <span
              className="pane-lua-marks"
              style={fill ? ({ '--marks-ink': fill } as CSSProperties) : undefined}
              aria-hidden="true"
            >
              <Marks pct={pct} hit={undefined} />
            </span>
            <span className="pane-member-pct">{gaugeWords(block)}</span>
          </li>
        );
      }
      return (
        <li className={wordsCh === null ? 'pane-row' : 'pane-row pane-lua-gauge-free'}>
          <span className="pane-row-name">{block.label}</span>
          <span
            className="pane-member-meter"
            style={track ? { background: track } : undefined}
            aria-hidden="true"
          >
            <span className="pane-member-fill" style={{ width: `${pct}%`, background: fill }} />
          </span>
          {wordsCh === null ? (
            <span className="pane-member-pct">{`${pct}%`}</span>
          ) : (
            wordsCh > 0 && (
              <span className="pane-lua-gauge-words" style={{ width: `${wordsCh}ch` }}>
                {gaugeWords(block)}
              </span>
            )
          )}
        </li>
      );
    }
    case 'chart': {
      const ink = block.color === undefined ? undefined : paintOf(block.color, palette);
      const { line, area } = chartPaths(block.values, block.max);
      return (
        <li
          className="pane-lua-chart"
          style={ink ? ({ '--chart-ink': ink } as CSSProperties) : undefined}
        >
          <span className="pane-row-name">{block.label}</span>
          <span className="pane-lua-chart-plot" aria-hidden="true">
            {area && <span className="vitals-trace-dither" style={areaMask(area, 100, 40)} />}
            <svg viewBox="0 0 100 40" preserveAspectRatio="none">
              {line && (
                <path className="pane-lua-chart-line" d={line} vectorEffect="non-scaling-stroke" />
              )}
            </svg>
          </span>
        </li>
      );
    }
    case 'digits': {
      const ink = block.color === undefined ? undefined : paintOf(block.color, palette);
      return (
        <li className="pane-lua-digits">
          <span className="pane-row-name">{block.label}</span>
          <span style={ink ? ({ '--pixel-ink': ink } as CSSProperties) : undefined}>
            <PixelDigits text={String(block.value)} />
          </span>
        </li>
      );
    }
    case 'line':
      return (
        <li className="pane-lua-line">
          <LineRuns text={block.text} palette={palette} inks={inks} />
        </li>
      );
    case 'buttons':
      return <LuaButtons buttons={block.buttons} palette={palette} />;
    case 'rule':
      return <li className="pane-lua-rule" role="separator" />;
  }
}

/** One row of a plugin's buttons. A click sends the button's id back,
 *  and the plugin's function for it runs. A button with no id rests.
 *  Exported for its test. */
export function LuaButtons({
  buttons,
  palette,
}: {
  buttons: readonly LuaButton[];
  palette: XtermPalette;
}) {
  return (
    <li className="pane-lua-buttons">
      {buttons.map((button, i) => {
        const tint = button.color === undefined ? undefined : paintOf(button.color, palette);
        const click = button.click;
        return (
          <button
            key={i}
            type="button"
            className={button.pressed ? 'pane-lua-button is-pressed' : 'pane-lua-button'}
            style={
              tint
                ? ({ '--button-tint': tint, '--button-on': inkOn(tint) } as CSSProperties)
                : undefined
            }
            // A state reads to a screen reader only on a button that
            // keeps one, so a plain command stays a button.
            aria-pressed={button.pressed || undefined}
            disabled={click === undefined}
            onClick={click === undefined ? undefined : () => void luaPaneClick(click)}
          >
            {button.label}
          </button>
        );
      })}
    </li>
  );
}

/** The percent a gauge shows, whole and between 0 and 100. */
function gaugePct(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((value / max) * 100)));
}

/** What a gauge shows beside its meter. */
function gaugeWords(block: Extract<LuaBlock, { kind: 'gauge' }>): string {
  switch (block.show ?? 'percent') {
    case 'percent':
      return `${gaugePct(block.value, block.max)}%`;
    case 'value':
      return `${gaugeNumber(block.value)} / ${gaugeNumber(block.max)}`;
    case 'text':
      return block.text ?? '';
    case 'none':
      return '';
  }
}

/** The most room the words beside a gauge take, in characters. Longer
 *  words end in an ellipsis. */
const GAUGE_WORDS_MAX = 14;

/** The width every gauge of a pane gives its words, in characters, so
 *  the meters line up: the longest words, capped. Null while every gauge
 *  shows its percent, which keeps the Group pane's column, and 0 when no
 *  gauge shows words. */
function gaugeWordsCh(blocks: readonly LuaBlock[]): number | null {
  // A bar holds its words itself, so only the thin gauges share a column.
  const gauges = blocks.filter(
    (b): b is Extract<LuaBlock, { kind: 'gauge' }> =>
      b.kind === 'gauge' && !b.bar && b.marks === undefined,
  );
  if (gauges.every((b) => (b.show ?? 'percent') === 'percent')) return null;
  const longest = Math.max(0, ...gauges.map((b) => [...gaugeWords(b)].length));
  return Math.min(longest, GAUGE_WORDS_MAX);
}

/** A gauge's value or max as it reads beside the meter, whole or to one
 *  place. */
function gaugeNumber(n: number): string {
  return String(Math.round(n * 10) / 10);
}

/** The color a plugin picked, as given: its hex, or the palette color
 *  at its index. */
function paintOf(color: LuaColor, palette: XtermPalette): string {
  if (typeof color === 'string') return color;
  return toHex(
    indexedRgb(
      color,
      ANSI_SLOTS.map((slot) => palette[slot]),
    ),
  );
}

/** The words of a pressed button on its tint: black or white, whichever
 *  reads better on it. */
function inkOn(tint: string): string {
  const ground = parseHex(tint);
  if (!ground) return '#ffffff';
  return contrast(BLACK, ground) >= contrast(WHITE, ground) ? '#000000' : '#ffffff';
}

/** A line's text in runs that look alike, each a span with its look. */
function LineRuns({
  text,
  palette,
  inks,
}: {
  text: string;
  palette: XtermPalette;
  inks: Record<AnsiSlot, ChatInk>;
}) {
  const runs: { text: string; style: CSSProperties }[] = [];
  let last: CellAttrs | null = null;
  parseSgrCells(colorize(text)).forEach((cells, i) => {
    if (i > 0) {
      runs.push({ text: '\n', style: {} });
      last = null;
    }
    for (const cell of cells) {
      // The second column of a wide character holds nothing.
      if (cell.ch === '') continue;
      if (last === cell.attrs && runs.length > 0) {
        runs[runs.length - 1].text += cell.ch;
      } else {
        runs.push({ text: cell.ch, style: look(cell.attrs, palette, inks) });
        last = cell.attrs;
      }
    }
  });
  return (
    <>
      {runs.map((run, i) => (
        <span key={i} style={run.style}>
          {run.text}
        </span>
      ))}
    </>
  );
}

/** How a run draws: its color, the 16 ANSI colors lifted to 3:1 on the
 *  panel as chat lifts them and any other as given, with bold, italic,
 *  underline and strikethrough. */
function look(
  attrs: CellAttrs,
  palette: XtermPalette,
  inks: Record<AnsiSlot, ChatInk>,
): CSSProperties {
  const lines = [attrs.underline > 0 && 'underline', attrs.strike && 'line-through'].filter(
    Boolean,
  );
  return {
    color: attrs.fg ? inkOf(attrs.fg, palette, inks) : undefined,
    fontWeight: attrs.bold ? 'bold' : undefined,
    fontStyle: attrs.italic ? 'italic' : undefined,
    textDecorationLine: lines.length > 0 ? lines.join(' ') : undefined,
  };
}

function inkOf(color: CellColor, palette: XtermPalette, inks: Record<AnsiSlot, ChatInk>): string {
  if (color.kind === 'rgb') return toHex(color);
  if (color.n < ANSI_SLOTS.length) return inks[ANSI_SLOTS[color.n]].color;
  return toHex(
    indexedRgb(
      color.n,
      ANSI_SLOTS.map((slot) => palette[slot]),
    ),
  );
}
