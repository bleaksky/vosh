import { depthAlphaForRing, squareSide } from '../../panel/map/mapPaint';
import {
  DOOR_COLORS,
  REACH,
  corridors,
  gridDims,
  gridRooms,
  playerCellOf,
  type Corridor,
  type MapTilesPayload,
} from '../../panel/map/mapTiles';

// The map behind the text as a list of shapes, worked out from the last
// Map.Tiles push, the size of the terminal and the theme. The rooms and
// the ways between them are thin lines in the text's own color. Only the
// doors and your own room have a color. Both renderers draw the list as it
// is, the canvas under xterm and the Mac's layer under its text, so the
// map looks the same on each. Nothing here runs when text arrives.

/** A filled box, the ring inside a box's edge, or a mark that points up or
 *  down inside its box, in CSS px from the terminal area's top left. */
export interface BackgroundShape {
  x: number;
  y: number;
  w: number;
  h: number;
  /** #rrggbb. */
  color: string;
  alpha: number;
  kind: 'box' | 'ring' | 'up' | 'down';
  /** How wide a ring is. */
  line?: number;
}

export interface BackgroundScene {
  /** The rooms and the ways between them. */
  faint: BackgroundShape[];
  /** The doors and your own room, which show brighter. */
  bright: BackgroundShape[];
  /** Where the drawing fades in from, over FADE_PX, or null when all of
   *  it has room. */
  fadeFrom: number | null;
}

/** The columns the map leaves to the text, and two more. Few lines of the
 *  game run past column 80. */
export const TEXT_COLS = 82;
/** The least room, in CSS px, the map draws in. */
export const LEAST_ROOM_PX = 180;
/** How far the map takes to fade in when it reaches past its room. */
export const FADE_PX = 40;
const LEAST_PITCH = 18;
const MOST_PITCH = 26;

export interface SceneSpace {
  /** The terminal area's size in CSS px. */
  width: number;
  height: number;
  /** Where column 1 starts and how wide a column is, in CSS px. */
  textX: number;
  cell: number;
  /** How many times larger the rooms are, 1 for none. */
  zoom?: number;
}

export interface SceneInks {
  /** The theme's text color. */
  text: string;
  accent: string;
}

/** The strip right of the text, or null when it is too narrow. */
export function freeStrip(space: SceneSpace): { left: number; room: number } | null {
  const left = space.textX + TEXT_COLS * space.cell;
  const room = space.width - left;
  return room >= LEAST_ROOM_PX ? { left, room } : null;
}

type Paint = Pick<BackgroundShape, 'color' | 'alpha'>;

/** The outline of the box at x, y, its line `line` wide and centered on
 *  the box's edge. */
function outline(x: number, y: number, size: number, line: number, paint: Paint): BackgroundShape {
  const side = size + line;
  return { x: x - line / 2, y: y - line / 2, w: side, h: side, line, ...paint, kind: 'ring' };
}

const DASH_PX = 3;

/** A straight line from x, y toward dx, dy, between `from` and `to` px
 *  away. */
function line(
  x: number,
  y: number,
  way: { dx: number; dy: number },
  from: number,
  to: number,
  width: number,
  paint: Paint,
): BackgroundShape {
  const [near, far] = way.dx + way.dy > 0 ? [from, to] : [-to, -from];
  const across = -width / 2;
  return way.dx !== 0
    ? { x: x + near, y: y + across, w: far - near, h: width, ...paint, kind: 'box' }
    : { x: x + across, y: y + near, w: width, h: far - near, ...paint, kind: 'box' };
}

/** What two layers of one color at these alphas come to. */
const stacked = (a: number, b: number) => a + b - a * b;

/** The map `payload` draws in `space`, or null when there is no map or no
 *  room for it. */
export function mapScene(
  payload: MapTilesPayload,
  space: SceneSpace,
  inks: SceneInks,
): BackgroundScene | null {
  const strip = freeStrip(space);
  const { rows, cols } = gridDims(payload);
  if (!strip || rows === 0) return null;
  const rooms = gridRooms(payload, rows, cols);
  if (rooms.length === 0) return null;
  const { left, room } = strip;
  const cells = 2 * (payload.r || 10) + 1;
  const { zoom = 1 } = space;
  const fits = Math.max(LEAST_PITCH, Math.min(MOST_PITCH, Math.floor((room - 8) / cells)));
  const pitch = Math.round(fits * zoom);
  // Half a pixel in, so a line 1 px wide fills one pixel.
  const x = Math.round(left + room / 2) + 0.5;
  const y = Math.round(space.height / 2) + 0.5;
  const me = playerCellOf(payload, rows, cols);
  const size = 2 * Math.round(squareSide(pitch) / 2);
  const half = size / 2;
  const at = (row: number, col: number): [number, number] => [
    x + (col - me.col) * pitch,
    y + (row - me.row) * pitch,
  ];
  const depth = (row: number, col: number) =>
    depthAlphaForRing(Math.abs(row - me.row) + Math.abs(col - me.col));

  const faint: BackgroundShape[] = [];
  const bright: BackgroundShape[] = [];

  const way = (c: Corridor) => {
    const [cx, cy] = at(c.row, c.col);
    const end = c.kind === 'join' ? pitch - half : Math.max(REACH[c.kind] * pitch, half + 3);
    if (c.state === 'open') {
      let alpha = depth(c.row, c.col) * 0.7;
      // Two rooms that lead to each other share one line, drawn once at
      // the strength of both.
      if (c.kind === 'join' && c.mutual) {
        if (c.dx + c.dy < 0) return;
        alpha = stacked(alpha, depth(c.row + c.dy, c.col + c.dx) * 0.7);
      }
      faint.push(line(cx, cy, c, half, end, 1, { color: inks.text, alpha }));
      return;
    }
    // A door is on the brighter layer, twice as thick, a pixel clear of
    // the room it leaves.
    const paint = {
      color: DOOR_COLORS[c.state],
      alpha: Math.max(0.7, depth(c.row, c.col)),
    };
    const start = half + 1;
    if (c.state !== 'hidden') {
      bright.push(line(cx, cy, c, start, end, 2, paint));
      return;
    }
    for (let from = start; from < end; from += 2 * DASH_PX) {
      bright.push(line(cx, cy, c, from, Math.min(from + DASH_PX, end), 2, paint));
    }
  };
  for (const corridor of corridors(payload, rows, cols)) way(corridor);

  for (const { row, col, cell } of rooms) {
    if (row === me.row && col === me.col) continue;
    const [cx, cy] = at(row, col);
    const paint = { color: inks.text, alpha: depth(row, col) };
    faint.push(outline(cx - half, cy - half, size, 1, paint));
    const exits = (cell.e ?? '').toLowerCase();
    // The marks grow with the rooms, and the lines stay thin.
    const mark = { x: cx - 2.5 * zoom, w: 5 * zoom, h: 3.5 * zoom, ...paint };
    if (exits.includes('u')) faint.push({ ...mark, y: cy - 5 * zoom, kind: 'up' });
    if (exits.includes('d')) faint.push({ ...mark, y: cy + 1.5 * zoom, kind: 'down' });
  }

  const yours = { color: inks.accent };
  bright.push(
    { x: x - half, y: y - half, w: size, h: size, ...yours, alpha: 0.3, kind: 'box' },
    outline(x - half, y - half, size, 1.5, { ...yours, alpha: 1 }),
  );

  const shows = (s: BackgroundShape) =>
    s.x < space.width && s.x + s.w > left && s.y < space.height && s.y + s.h > 0;
  return {
    faint: faint.filter(shows),
    bright: bright.filter(shows),
    fadeFrom: room < cells * pitch ? left : null,
  };
}

/** How bright each layer is, 0 to 1, at `brightness` percent. */
export function sceneLight(brightness: number, dimmed: boolean): { faint: number; bright: number } {
  const faint = (brightness / 100) * (dimmed ? 0.6 : 1);
  return { faint, bright: Math.min(1, faint * 1.5) };
}
