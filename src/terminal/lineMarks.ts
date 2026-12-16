// Line marks, the bars beside the lines a trigger marked, on either
// renderer. The session writes ESC ] 7717 ; m ; color ; kind ; name ;
// place BEL before a marked line and ESC ] 7717 ; n BEL after its last
// visible byte (crates/prompt/src/stage/marks.rs). The xterm tracker
// reads them as xterm parses them (src/terminal/xterm/lineMarkBars.ts) and
// the native grid tags its cells with them. Both draw a 3 px bar in the
// terminal's left padding, 11 px left of the first column, and both name
// what marked the line in one label after the line when you point at
// the bar, which this file draws.

import type { ITheme } from '@xterm/xterm';
import { presetById } from '../automation/presets';

/** What marked a line, as the session wrote it. */
export interface LineMarkInfo {
  /** A theme color by its snake case name, such as `bright_cyan`, or a
   *  hex color `#rrggbb`. */
  color: string;
  /** t a trigger, p a preset trigger, l the Lua of a trigger, s a
   *  plugin, c a script, y Lua you typed. */
  kind: string;
  name: string;
  /** The group of a trigger, or the id of a preset. */
  place: string;
}

/** How far the bar sits left of the first column, in CSS px. */
export const MARK_X = 11;
/** The bar's width, and its width while you point at it. */
export const MARK_W = 3;
export const MARK_W_HOVER = 5;
/** How far the bar stops short of the top of its line's first row and
 *  the bottom of its last, so two marked lines in a row stay apart. */
export const MARK_INSET = 2;
/** The gutter a renderer keeps for the bars, left of the first column. */
export const MARK_GUTTER = 13;

/** `text` with each `%XX` read back into its byte. */
function unescape(text: string): string {
  if (!text.includes('%')) return text;
  const bytes: number[] = [];
  const raw = new TextEncoder().encode(text);
  for (let i = 0; i < raw.length; i++) {
    const hex = raw[i] === 0x25 ? text.slice(i + 1, i + 3) : '';
    if (/^[0-9a-fA-F]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else {
      bytes.push(raw[i]);
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/** The parts of a mark's payload, `color;kind;name;place`, or null when
 *  it has fewer. */
export function parseLineMark(payload: string): LineMarkInfo | null {
  const parts = payload.split(';');
  if (parts.length < 4) return null;
  const [color, kind, name] = parts.map(unescape);
  // A place never holds a raw `;`, but join the rest in case.
  const place = unescape(parts.slice(3).join(';'));
  return { color, kind, name, place };
}

/** The CSS color of a mark in `theme`: its hex color, or the theme's
 *  color by that name. */
export function markColor(color: string, theme: ITheme | undefined): string {
  if (color.startsWith('#')) return color;
  const key = color.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()) as keyof ITheme;
  const named = theme?.[key];
  return typeof named === 'string' ? named : 'currentColor';
}

/** The label of a mark: what marked the line, and where it lives. */
export function markLabel(info: LineMarkInfo): { name: string; place: string } {
  switch (info.kind) {
    case 'p':
      return {
        name: info.name,
        place: `a preset trigger, ${presetById(info.place)?.name ?? info.place}`,
      };
    case 'l':
      return {
        name: info.name,
        place: info.place ? `the Lua of a trigger in ${info.place}` : 'the Lua of a trigger',
      };
    case 's':
      return { name: info.name, place: 'a plugin' };
    case 'c':
      return { name: info.name, place: 'a script' };
    case 'y':
      return { name: '#lua', place: 'Lua you typed' };
    default:
      return { name: info.name, place: info.place ? `a trigger in ${info.place}` : 'a trigger' };
  }
}

/** The height of the label, in CSS px. */
const TIP_H = 22;
/** How far the label sits past the end of the line. */
const TIP_GAP = 14;

/** Where to show a label: the end of the line's last row, in CSS px from
 *  the container's corner, and the row's height. */
export interface TipAnchor {
  x: number;
  y: number;
  rowHeight: number;
}

/** The one label a terminal area shows, after the line whose bar you
 *  point at. It takes no pointer, so it never stands between you and the
 *  next bar. */
export class MarkTip {
  private readonly container: HTMLElement;
  private tip: HTMLDivElement | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  show(info: LineMarkInfo, color: string, at: TipAnchor): void {
    const tip = this.ensure();
    const { name, place } = markLabel(info);
    const swatch = tip.children[0] as HTMLElement;
    swatch.style.background = color;
    tip.children[1].textContent = name;
    tip.children[2].textContent = place;
    tip.hidden = false;
    // Keep it inside the area, so a long line puts it over its own end
    // and never past the window.
    const room = this.container.clientWidth - tip.offsetWidth - 8;
    const x = Math.max(0, Math.min(at.x + TIP_GAP, room));
    tip.style.transform = `translate(${x}px, ${at.y + (at.rowHeight - TIP_H) / 2}px)`;
  }

  hide(): void {
    if (this.tip) this.tip.hidden = true;
  }

  dispose(): void {
    this.tip?.remove();
    this.tip = null;
  }

  private ensure(): HTMLDivElement {
    if (this.tip?.isConnected) return this.tip;
    const tip = document.createElement('div');
    tip.className = 'line-mark-tip ov-toast';
    tip.setAttribute('role', 'tooltip');
    tip.append(
      document.createElement('i'),
      document.createElement('b'),
      document.createElement('span'),
    );
    this.container.appendChild(tip);
    this.tip = tip;
    return tip;
  }
}
