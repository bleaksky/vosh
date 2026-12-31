import { type CSSProperties, useRef } from 'react';
import type { StatsStyle } from '../../ipc/uiConfig';
import { useGiveWay } from '../../lib/useGiveWay';
import { useStatsStyle } from '../../stores/config/statsStyleStore';
import { useCharStatus } from '../../stores/gmcp/charStatusStore';
import {
  ARMOR_KEYS,
  SAVE_KEYS,
  STAT_KEYS,
  useStats,
  type Stats,
  type StatValue,
} from '../../stores/gmcp/statsStore';
import { VisuallyHidden } from '../../ui';
import { PaneHeader } from '../PaneHeader';
import { usePanelFaceVersion } from '../panelFace';
import { usePaneText } from '../paneTextSize';
import {
  ARMOR_NAMES,
  SAVE_NAMES,
  SAVE_SHORT,
  STAT_NAMES,
  STAT_SHORT,
  armorHalfShare,
  armorTitle,
  onBar,
  saveTitle,
  saveTone,
  signed,
  splitParts,
  statFill,
  statTitle,
  statTone,
  toneClass,
  trainedAt,
} from './statsView';

// The numbers on your score sheet, from Char.Stats, in the style you
// pick from the pane menu or in Settings, Panes, Stats.
//
// Rows gives each number a row. A stat's bar runs from 3, the lowest a
// stat goes, to its max, split into what you trained, what spells and
// gear raise or lower, and a yellow block past a mark at the max for the
// points that count for nothing, with a notch where you trained it. The
// value is followed by how far spells and gear move it, or by the max.
// Saves draw left of center when they help you and right when they hurt.
// Armor draws the share of each hit it takes off, with a notch where
// each point starts to take off half as much, and the pointer reads the
// part of it that counts against being hit.
//
// Readout is a terminal readout in the game font. Each point of a stat
// from 3 to its max is a segment, so a longer bar is more room to grow.
// Bright segments come from spells and gear, outlined ones were taken
// away, and the tall one is what you trained. Armor reads ten segments
// for the share of each hit it takes off, then that share and the part
// of it that counts against being hit.
//
// Tiles puts each number in a tile with a large figure, armor as a ring
// of the share of each hit it takes off over the part that counts
// against being hit, and the saves in one row.
//
// The game sends both armor readings, ac_soak and ac_hit, from fight.c,
// so Vosh copies none of its sums. Armor without them shows its value
// alone. All three color a stat above what you trained bright and one
// below it yellow, and a save above zero red, as the score sheet does.
//
// Rows and Readout give way as the pane narrows (useGiveWay), before the
// frame paints, until nothing is cut. Rows drops its bars and writes
// each stat in three letters, then drops what follows the values.
// Readout drops the max, then the segments. Tiles wraps its grids.
// Whatever goes still reads on the pointer, from each row's title.

export function StatsPane() {
  const stats = useStats();
  const style = useStatsStyle();
  const { level } = useCharStatus();
  return (
    <>
      <PaneHeader />
      {stats === null ? (
        <div className="pane-body">
          <p className="pane-empty">Your stats show here after you log in.</p>
        </div>
      ) : (
        <StatsBody stats={stats} style={style} level={level} />
      )}
    </>
  );
}

/** The pane's body for `stats` in `style`, so each style renders in a
 *  test. */
export function StatsBody({
  stats,
  style,
  level = null,
}: {
  stats: Stats;
  style: StatsStyle;
  /** Your level, which moves where Rows puts the armor notch. */
  level?: number | null;
}) {
  if (style === 'readout') return <Readout stats={stats} />;
  if (style === 'tiles') return <Tiles stats={stats} />;
  return <Rows stats={stats} level={level} />;
}

/** What a style draws that can change its width: each number's digits,
 *  the panel text size and the panel face. */
function useWidthKey(stats: Stats): string {
  const { size } = usePaneText();
  const face = usePanelFaceVersion();
  const nums = [
    ...STAT_KEYS.map((k) => {
      const s = stats.stats[k];
      return s ? `${s.cur},${s.max},${s.over}` : '';
    }),
    ...ARMOR_KEYS.map((k) => {
      const a = stats.armor[k];
      return a ? `${a.ac},${a.hit ?? ''},${a.soak ?? ''}` : '';
    }),
    ...SAVE_KEYS.map((k) => String(stats.saves[k] ?? '')),
    stats.hitroll,
    stats.hitrollPct,
    stats.damroll,
  ];
  return `${size}|${face}|${nums.join('|')}`;
}

/** Whether any name or figure in `node` is cut short. */
function anyCut(node: HTMLElement): boolean {
  return [...node.querySelectorAll<HTMLElement>('[data-fit]')].some(
    (el) => el.scrollWidth > el.clientWidth,
  );
}

/** The narrowest a Readout segment draws before the max gives way. */
const THIN_SEGMENT_PX = 4;

/** Whether Readout's stat bars need more room. Its two steps drop the
 *  max and then the segments, which helps the segments only, so a name
 *  cut short never sets them off. A wide game face once cut Pierce by a
 *  pixel, and every bar went with it. The first step comes when a
 *  segment would draw under 4 px, and the second only when the bars
 *  cannot fit at a pixel a segment. */
function segmentsCut(node: HTMLElement): boolean {
  const bars = [...node.querySelectorAll<HTMLElement>('.pane-stats-segs[data-fit]')];
  if (bars.some((el) => el.scrollWidth > el.clientWidth)) return true;
  if (node.classList.contains('is-bare')) return false;
  return bars.some((el) => {
    const seg = el.firstElementChild;
    return seg instanceof HTMLElement && seg.getBoundingClientRect().width < THIN_SEGMENT_PX;
  });
}

/** The armor classes the packet carries, in the score sheet's order. */
function armorRows(stats: Stats) {
  return ARMOR_KEYS.flatMap((k) => {
    const a = stats.armor[k];
    return a ? [{ k, ...a }] : [];
  });
}

/** The saves the packet carries, in the score sheet's order. */
function saveRows(stats: Stats) {
  return SAVE_KEYS.flatMap((k) => {
    const v = stats.saves[k];
    return v === null ? [] : [{ k, v }];
  });
}

/** Hitroll as the pointer reads it. */
function hitrollTitle(hitroll: number, pct: number | null): string | undefined {
  return pct === null ? undefined : `Hitroll ${hitroll}, ${pct}% of it counts`;
}

/** The luck bar's steps: pips as tall as a bar's notch in Rows, or
 *  diamonds in Readout and Tiles, lit up to `bar`. */
function Luck({ bar, of, look }: { bar: number; of: number; look: 'pips' | 'diamonds' }) {
  return (
    <span className={`pane-stats-luck is-${look}`} role="img" aria-label={`Luck ${bar} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < bar ? 'is-lit' : undefined}>
          {look === 'diamonds' ? (i < bar ? '◆' : '◇') : null}
        </i>
      ))}
    </span>
  );
}

/** What spells and gear do to a stat: what they add, points past the
 *  max included, or what they take away. Null when they do nothing. */
function shift(s: StatValue): { up: boolean; n: number } | null {
  const up = s.cur - s.perm + s.over;
  if (up > 0) return { up: true, n: up };
  if (s.cur < s.perm) return { up: false, n: s.perm - s.cur };
  return null;
}

/** A shift as Readout and Tiles mark it, `▲2` or `▼2`. */
const caret = (m: { up: boolean; n: number }) => `${m.up ? '▲' : '▼'}${m.n}`;

/** A shift's tone in Readout and Tiles. */
const caretTone = (m: { up: boolean }) => (m.up ? ' is-up' : ' is-down');

/** A save's bar, from the center: left as it helps you and right in red
 *  as it hurts, against the largest save. */
function SaveMeter({ v, most }: { v: number; most: number }) {
  const width = Math.min(50, (50 * Math.abs(v)) / most);
  return (
    <span className="pane-stats-meter is-save" aria-hidden="true">
      {v !== 0 && (
        <span
          className={`pane-stats-part${v > 0 ? ' is-against' : ' is-for'}`}
          style={{
            left: `${(v < 0 ? 50 - width : 50).toFixed(1)}%`,
            width: `${width.toFixed(1)}%`,
          }}
        />
      )}
      <span className="pane-stats-center" />
    </span>
  );
}

/** Points past the max, the way the score sheet marks them. */
function Over({ over, className }: { over: number; className: string }) {
  if (over <= 0) return null;
  return (
    <span className={className}>
      <span aria-hidden="true">^{over}</span>
      <VisuallyHidden>{`, ${over} past the max`}</VisuallyHidden>
    </span>
  );
}

/** A stat's split bar: trained, raised or lowered, and past the max. */
function SplitMeter({ s }: { s: StatValue }) {
  const p = splitParts(s);
  const part = (kind: string, left: number, width: number) =>
    width > 0 && (
      <span
        className={`pane-stats-part is-${kind}`}
        style={{ left: `${left.toFixed(1)}%`, width: `${width.toFixed(1)}%` }}
      />
    );
  return (
    <span className="pane-stats-meter is-split" aria-hidden="true">
      {part('trained', 0, p.trained)}
      {part('raised', p.trained, p.raised)}
      {part('lowered', p.trained, p.lowered)}
      {part('over', p.maxAt, p.over)}
      <span className="pane-stats-mark" style={{ left: `${trainedAt(s).toFixed(1)}%` }} />
    </span>
  );
}

function ShareMeter({ pct, tone }: { pct: number; tone: string }) {
  return (
    <span className="pane-stats-meter" aria-hidden="true">
      <span className={`pane-stats-fill${tone}`} style={{ width: `${pct}%` }} />
    </span>
  );
}

/** The share of each hit an armor class takes off, with a notch where
 *  each point starts to take off half as much. */
function SoakMeter({ soak, half }: { soak: number; half: number }) {
  return (
    <span className="pane-stats-meter" aria-hidden="true">
      <span className="pane-stats-fill" style={{ width: `${onBar(soak)}%` }} />
      <span className="pane-stats-mark is-half" style={{ left: `${half}%` }} />
    </span>
  );
}

/* ── Rows ──────────────────────────────────────────────────────────── */

function Rows({ stats, level: yours }: { stats: Stats; level: number | null }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const level = useGiveWay(ref, 2, useWidthKey(stats), anyCut);
  const bare = level > 0;
  const list = `pane-stats-rows${bare ? ' is-bare' : ''}${level > 1 ? ' is-tight' : ''}`;
  const { luck, hitroll, hitrollPct, damroll } = stats;
  const armor = armorRows(stats);
  const saves = saveRows(stats);
  const most = Math.max(15, ...saves.map(({ v }) => Math.abs(v)));
  const half = armorHalfShare(yours);
  // Every number shows on its row, so the pointer reads them only once
  // the pane is too narrow for them all.
  const tip = (text: string | undefined) => (bare ? text : undefined);
  return (
    <div ref={ref} className="pane-body pane-stats-body">
      <h3 className="pane-stats-caption">Attributes</h3>
      <ul className={list}>
        {STAT_KEYS.map((k) => {
          const s = stats.stats[k];
          if (!s) return null;
          const move = shift(s);
          return (
            <li key={k} className="pane-stats-row" title={tip(statTitle(k, s))}>
              <span className="pane-stats-row-name" data-fit="">
                {bare ? STAT_SHORT[k] : STAT_NAMES[k]}
                {bare && <Over over={s.over} className="pane-stats-row-note is-warn" />}
              </span>
              <SplitMeter s={s} />
              <span className={`pane-stats-row-value${toneClass(statTone(s))}`}>{s.cur}</span>
              <span className="pane-stats-row-aux">
                {move ? `${move.up ? '+' : '−'}${move.n}` : `/ ${s.max}`}
              </span>
            </li>
          );
        })}
        {luck && (
          <li className="pane-stats-row">
            <span className="pane-stats-row-name" data-fit="">
              Luck
            </span>
            <span className="pane-stats-row-luck">
              <Luck {...luck} look="pips" />
            </span>
            <span className="pane-stats-row-value">{luck.bar}</span>
            <span className="pane-stats-row-aux">of {luck.of}</span>
          </li>
        )}
      </ul>
      {(hitroll !== null || damroll !== null) && (
        <>
          <h3 className="pane-stats-caption">Combat</h3>
          <ul className={list}>
            {hitroll !== null && (
              <li className="pane-stats-row" title={tip(hitrollTitle(hitroll, hitrollPct))}>
                <span className="pane-stats-row-name" data-fit="">
                  Hitroll
                </span>
                {hitrollPct === null ? <span /> : <ShareMeter pct={hitrollPct} tone="" />}
                <span className="pane-stats-row-value is-bright">{hitroll}</span>
                <span className="pane-stats-row-aux">
                  {hitrollPct === null ? '' : `${hitrollPct}%`}
                </span>
              </li>
            )}
            {damroll !== null && (
              <li className="pane-stats-row is-span">
                <span className="pane-stats-row-name" data-fit="">
                  Damroll
                </span>
                <span className="pane-stats-row-value is-bright">{damroll}</span>
              </li>
            )}
          </ul>
        </>
      )}
      {armor.length > 0 && (
        <>
          <h3 className="pane-stats-caption">Armor</h3>
          <ul className={`${list} is-armor`}>
            {armor.map((a) => (
              // The part that counts against being hit shows on no row,
              // so the pointer always reads it.
              <li key={a.k} className="pane-stats-row" title={armorTitle(a.k, a)}>
                <span className="pane-stats-row-name" data-fit="">
                  {ARMOR_NAMES[a.k]}
                </span>
                {a.soak === null ? <span /> : <SoakMeter soak={a.soak} half={half} />}
                <span className="pane-stats-row-value is-bright">{signed(a.ac)}</span>
                <span className="pane-stats-row-aux">{a.soak === null ? '' : `${a.soak}%`}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {saves.length > 0 && (
        <>
          <h3 className="pane-stats-caption">Saves</h3>
          <ul className={list}>
            {saves.map(({ k, v }) => (
              <li key={k} className="pane-stats-row" title={tip(saveTitle(k, v))}>
                <span className="pane-stats-row-name" data-fit="">
                  {SAVE_NAMES[k]}
                </span>
                <SaveMeter v={v} most={most} />
                <span className={`pane-stats-row-value${toneClass(saveTone(v))}`}>{signed(v)}</span>
                <span />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ── Readout ───────────────────────────────────────────────────────── */

/** A caption with a dashed rule to the right edge. */
function Rule({ children }: { children: string }) {
  return (
    <h3 className="pane-stats-rule">
      <span>{children}</span>
    </h3>
  );
}

/** A stat as segments, one for each point from 3 to its max. */
function StatSegments({ s }: { s: StatValue }) {
  const segs = [];
  for (let v = 4; v <= s.max; v++) {
    let kind = '';
    if (v <= Math.min(s.cur, s.perm)) kind = ' is-lit';
    else if (v <= s.cur) kind = ' is-raised';
    else if (v <= s.perm) kind = ' is-lowered';
    segs.push(
      <i key={v} className={`${kind}${v === s.perm ? ' is-trained' : ''}`.trim() || undefined} />,
    );
  }
  // Points from gear or spells past the max count for nothing, so they
  // sit after it in yellow.
  for (let v = 1; v <= s.over; v++) segs.push(<i key={`over${v}`} className="is-over" />);
  return (
    <span className="pane-stats-segs" aria-hidden="true" data-fit="">
      {segs}
    </span>
  );
}

/** A share as ten segments, in `tone`. */
function ShareSegments({ pct, tone }: { pct: number; tone: string }) {
  const lit = Math.round(onBar(pct) / 10);
  return (
    <span className={`pane-stats-segs is-share${tone}`} aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} className={i < lit ? 'is-lit' : undefined} />
      ))}
    </span>
  );
}

/** How many segments the longest stat bar has, past its max too. */
function mostSegments(stats: Stats): number {
  return Math.max(
    1,
    ...STAT_KEYS.map((k) => {
      const s = stats.stats[k];
      return s ? Math.max(0, s.max - 3) + s.over : 0;
    }),
  );
}

function Readout({ stats }: { stats: Stats }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const level = useGiveWay(ref, 2, useWidthKey(stats), segmentsCut);
  const fit = `${level > 0 ? ' is-bare' : ''}${level > 1 ? ' is-tight' : ''}`;
  const { luck, hitroll, hitrollPct, damroll } = stats;
  const armor = armorRows(stats);
  const saves = saveRows(stats);
  // Every stat bar shares the column count of the longest, so a
  // segment is as wide in each row and a bar's length shows its room.
  const most = { '--segs-most': mostSegments(stats) } as CSSProperties;
  return (
    <div ref={ref} className={`pane-body pane-stats-body pane-stats-readout${fit}`} style={most}>
      <Rule>Attributes</Rule>
      <ul className="pane-stats-readout-list">
        {STAT_KEYS.map((k) => {
          const s = stats.stats[k];
          if (!s) return null;
          const move = shift(s);
          const tone = toneClass(statTone(s));
          return (
            <li key={k} className="pane-stats-readout-row" title={statTitle(k, s)}>
              <span className="pane-stats-readout-key">{STAT_SHORT[k]}</span>
              <StatSegments s={s} />
              <span className={`pane-stats-readout-value${tone}`}>{s.cur}</span>
              <span className="pane-stats-readout-max">/{s.max}</span>
              <span className={`pane-stats-readout-move${move ? caretTone(move) : ''}`}>
                {move && caret(move)}
              </span>
            </li>
          );
        })}
        {luck && (
          <li className="pane-stats-readout-row is-luck">
            <span className="pane-stats-readout-key">Lck</span>
            <Luck {...luck} look="diamonds" />
            <span className="pane-stats-readout-max">
              {luck.bar}/{luck.of}
            </span>
          </li>
        )}
      </ul>
      {(hitroll !== null || damroll !== null) && (
        <>
          <Rule>Combat</Rule>
          <div className="pane-stats-readout-boxes">
            {hitroll !== null && (
              <div className="pane-stats-readout-box" title={hitrollTitle(hitroll, hitrollPct)}>
                <span className="pane-stats-readout-label">Hitroll</span>
                <span className="pane-stats-readout-big">{hitroll}</span>
                {hitrollPct !== null && (
                  <span className="pane-stats-readout-share">
                    <ShareSegments pct={hitrollPct} tone="" />
                    <span>{hitrollPct}%</span>
                  </span>
                )}
              </div>
            )}
            {damroll !== null && (
              <div className="pane-stats-readout-box">
                <span className="pane-stats-readout-label">Damroll</span>
                <span className="pane-stats-readout-big">{damroll}</span>
              </div>
            )}
          </div>
        </>
      )}
      {armor.length > 0 && (
        <>
          <Rule>Armor</Rule>
          <ul className="pane-stats-readout-list">
            {armor.some((a) => a.soak !== null || a.hit !== null) && (
              <li className="pane-stats-readout-row is-armor is-head" aria-hidden="true">
                <span />
                <span />
                <span className="pane-stats-readout-head">Takes off</span>
                <span className="pane-stats-readout-head is-hit">Vs hit</span>
              </li>
            )}
            {armor.map((a) => (
              <li key={a.k} className="pane-stats-readout-row is-armor" title={armorTitle(a.k, a)}>
                <span className="pane-stats-readout-key">{ARMOR_NAMES[a.k]}</span>
                <span className="pane-stats-readout-value">{signed(a.ac)}</span>
                {a.soak === null ? <span /> : <ShareSegments pct={a.soak} tone=" is-soak" />}
                <span className="pane-stats-readout-pct">
                  {a.soak === null ? '' : `${a.soak}%`}
                </span>
                <span className="pane-stats-readout-hit">
                  {a.hit === null ? '' : signed(a.hit)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {saves.length > 0 && (
        <>
          <Rule>Saves</Rule>
          <ul className="pane-stats-readout-list">
            {saves.map(({ k, v }) => (
              <li key={k} className="pane-stats-readout-row is-save" title={saveTitle(k, v)}>
                <span className="pane-stats-readout-key">{SAVE_NAMES[k]}</span>
                <span className="pane-stats-readout-leader" aria-hidden="true" />
                <span className={`pane-stats-readout-value${toneClass(saveTone(v))}`}>
                  {signed(v)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ── Tiles ─────────────────────────────────────────────────────────── */

function Tiles({ stats }: { stats: Stats }) {
  const { luck, hitroll, hitrollPct, damroll } = stats;
  const armor = armorRows(stats);
  const saves = saveRows(stats);
  return (
    <div className="pane-body pane-stats-body pane-stats-tiles">
      <div className="pane-stats-tile-grid is-stats">
        {STAT_KEYS.map((k) => {
          const s = stats.stats[k];
          if (!s) return null;
          const tone = toneClass(statTone(s));
          const move = shift(s);
          return (
            <div key={k} className="pane-stats-tile" title={statTitle(k, s)}>
              <span className="pane-stats-tile-label">{STAT_SHORT[k]}</span>
              <span className={`pane-stats-tile-figure${tone}`}>{s.cur}</span>
              <span className={`pane-stats-tile-small${s.cur < s.perm ? tone : ''}`}>
                {move ? `${caret(move)} ` : ''}/{s.max}
              </span>
              <span className="pane-stats-line" aria-hidden="true">
                <span
                  className={`pane-stats-fill${s.cur < s.perm ? tone : ''}`}
                  style={{ width: `${statFill(s)}%` }}
                />
                <span className="pane-stats-mark" style={{ left: `${trainedAt(s)}%` }} />
              </span>
            </div>
          );
        })}
      </div>
      {luck && (
        <div className="pane-stats-tile-luck">
          <span className="pane-stats-tile-label">Luck</span>
          <Luck {...luck} look="diamonds" />
        </div>
      )}
      {(hitroll !== null || damroll !== null) && (
        <div className="pane-stats-tile-grid is-combat">
          {hitroll !== null && (
            <div className="pane-stats-tile is-wide" title={hitrollTitle(hitroll, hitrollPct)}>
              <span className="pane-stats-tile-label">Hitroll</span>
              <span className="pane-stats-tile-figure">
                {hitroll}
                {hitrollPct !== null && (
                  <span className="pane-stats-tile-small"> {hitrollPct}%</span>
                )}
              </span>
            </div>
          )}
          {damroll !== null && (
            <div className="pane-stats-tile is-wide">
              <span className="pane-stats-tile-label">Damroll</span>
              <span className="pane-stats-tile-figure">{damroll}</span>
            </div>
          )}
        </div>
      )}
      {armor.length > 0 && (
        <>
          <h3 className="pane-stats-caption">Armor</h3>
          <div className="pane-stats-tile-grid is-armor">
            {armor.map((a) => (
              <div key={a.k} className="pane-stats-tile" title={armorTitle(a.k, a)}>
                {a.soak !== null && (
                  <span className="pane-stats-ring" aria-hidden="true">
                    <span
                      className="pane-stats-ring-arc"
                      style={{ '--pct': `${onBar(a.soak)}%` } as React.CSSProperties}
                    />
                    <span className="pane-stats-ring-text">{a.soak}%</span>
                  </span>
                )}
                <span className="pane-stats-tile-label">{ARMOR_NAMES[a.k]}</span>
                <span className="pane-stats-tile-value">{signed(a.ac)}</span>
                {a.hit !== null && (
                  <span className="pane-stats-tile-small">{signed(a.hit)} vs hit</span>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {saves.length > 0 && (
        <>
          <h3 className="pane-stats-caption">Saves</h3>
          <div className="pane-stats-tile-grid is-saves">
            {saves.map(({ k, v }) => (
              <div key={k} className="pane-stats-tile" title={saveTitle(k, v)}>
                <span className="pane-stats-tile-label">{SAVE_SHORT[k]}</span>
                <span className={`pane-stats-tile-value${toneClass(saveTone(v))}`}>
                  {signed(v)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
