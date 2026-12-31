import type { Explored } from './mapExplore';
import { depthAlphaForRing, exploredFill, type GridPlace } from './mapPaint';
import { roomFill, sectorForCode } from './mapPalette';
import {
  DOOR_COLORS,
  REACH,
  corridors,
  getCell,
  gridDims,
  gridRooms,
  offFloorLayers,
  playerCellOf,
  sectorCodeOf,
  type Corridor,
  type MapTilesPayload,
  type ServerCell,
} from './mapTiles';

// The map as a list of plain shapes, which come to what drawSquares paints.
// The map behind the text draws them on a canvas under xterm and in the
// Mac's own layer under its text. Nothing covers what lies under a room,
// since the ground of the terminal can be clear, so each line stops at the
// room it meets.

/** A filled box, the ring inside a box's edge, or a mark that points up or
 *  down inside its box, in CSS px. */
export interface MapShape {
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

/** The theme colors the shapes take, each #rrggbb. */
export interface MapShapeInks {
  light: boolean;
  /** The ground the map lies on, which tints a room on a light theme. */
  ground: string;
  tertiary: string;
  accent: string;
}

/** The lines and what lies on other floors, then the rooms over them. */
export interface MapShapes {
  under: MapShape[];
  rooms: MapShape[];
}

type Paint = Pick<MapShape, 'color' | 'alpha'>;

const CORRIDOR_PX = 1.25;
const DASH_PX = 3;

/** A box of side `size` around x, y. */
function box(x: number, y: number, size: number, paint: Paint): MapShape {
  return { x: x - size / 2, y: y - size / 2, w: size, h: size, ...paint, kind: 'box' };
}

/** The edge of that box, its line centered on it as a canvas strokes. */
function edge(x: number, y: number, size: number, line: number, paint: Paint): MapShape {
  return { ...box(x, y, size + line, paint), line, kind: 'ring' };
}

/** A line from x, y toward dx, dy, between `from` and `to` px away. */
function line(
  x: number,
  y: number,
  { dx, dy }: { dx: number; dy: number },
  from: number,
  to: number,
  paint: Paint,
): MapShape {
  const [near, far] = dx + dy > 0 ? [from, to] : [-to, -from];
  const across = -CORRIDOR_PX / 2;
  const long = { w: far - near, h: CORRIDOR_PX };
  return dx !== 0
    ? { x: x + near, y: y + across, ...long, ...paint, kind: 'box' }
    : { x: x + across, y: y + near, w: long.h, h: long.w, ...paint, kind: 'box' };
}

/** The map in Squares, with the rooms of `explored` filled in explore
 *  mode. Your room keeps its outline here, where the Map pane fills it,
 *  since the text of the game draws over it. The room at [row][col] centers where `place` puts it. */
export function mapShapes(
  payload: MapTilesPayload,
  place: GridPlace,
  inks: MapShapeInks,
  explored: Explored | null,
): MapShapes {
  const { rows, cols } = gridDims(payload);
  const me = playerCellOf(payload, rows, cols);
  const { ox, oy, pitch, size } = place;
  const at = (row: number, col: number): [number, number] => [ox + col * pitch, oy + row * pitch];
  const clear = size / 2;

  const under: MapShape[] = [];
  const strokes = (c: Corridor) => {
    const there = getCell(payload, c.row + c.dy, c.col + c.dx);
    // Two rooms that lead to each other share one line.
    const shared = c.kind === 'join' && c.mutual;
    if (shared && c.dx + c.dy < 0) return;
    let end = c.kind === 'join' ? pitch - clear : REACH[c.kind] * pitch;
    if (c.kind === 'tick') {
      end = Math.max(end, size / 2 + 3);
      if (there) end = Math.min(end, pitch / 2 - 1);
    }
    if (end <= clear) return;
    const paint = { color: DOOR_COLORS[c.state], alpha: 1 };
    const [x, y] = at(c.row, c.col);
    if (c.state !== 'hidden') {
      under.push(line(x, y, c, clear, end, paint));
      return;
    }
    for (let from = clear; from < end; from += 2 * DASH_PX) {
      under.push(line(x, y, c, from, Math.min(from + DASH_PX, end), paint));
    }
  };
  for (const corridor of corridors(payload, rows, cols)) strokes(corridor);
  under.push(...otherFloors(payload, place, clear));

  const drawn: MapShape[] = [];
  for (const { row, col, cell } of gridRooms(payload, rows, cols)) {
    const [x, y] = at(row, col);
    if (row === me.row && col === me.col) {
      drawn.push(
        box(x, y, size, { color: inks.accent, alpha: 0.13 }),
        edge(x, y, size, 1, { color: inks.accent, alpha: 1 }),
      );
      continue;
    }
    const sector = sectorForCode(sectorCodeOf(cell.s));
    const depth = depthAlphaForRing(Math.abs(row - me.row) + Math.abs(col - me.col));
    drawn.push(
      box(x, y, size, { color: roomFill(sector, inks.ground, inks.light), alpha: depth }),
      edge(x, y, size, 1, { color: sector.border, alpha: depth * 0.8 }),
      ...marks(x, y, cell, size, inks.tertiary),
    );
    if (explored?.(row, col)) {
      drawn.push(box(x, y, size - 1, exploredFill(sector, depth, inks.light)));
    }
  }
  return { under, rooms: drawn };
}

/** The marks for a way up and down. They are letters in the Map pane,
 *  this large in most faces. */
function marks(x: number, y: number, cell: ServerCell, size: number, color: string): MapShape[] {
  const letter = Math.max(7, Math.floor(size * 0.55));
  const [w, h, off] = [letter * 0.72, letter * 0.6, size * 0.25];
  const exits = (cell.e ?? '').toLowerCase();
  const mark = { x: x - w / 2, w, h, color, alpha: 1 };
  const out: MapShape[] = [];
  if (exits.includes('u')) out.push({ ...mark, y: y - off - h / 2, kind: 'up' });
  if (exits.includes('d')) out.push({ ...mark, y: y + off - h / 2, kind: 'down' });
  return out;
}

/** The rooms on other floors and the ways between them, under your floor.
 *  A room of your floor hides what lies under it. */
function otherFloors(
  payload: MapTilesPayload,
  { ox, oy, pitch, size }: GridPlace,
  clear: number,
): MapShape[] {
  const boxes: MapShape[] = [];
  const lines: MapShape[] = [];
  const paint = { color: DOOR_COLORS.open, alpha: 1 };
  for (const layer of offFloorLayers(payload)) {
    const spots = new Set(layer.map(({ x, y }) => `${x},${y}`));
    for (const room of layer) {
      const [x, y] = [ox + room.x * pitch, oy + room.y * pitch];
      const covered = getCell(payload, room.y, room.x) !== null;
      if (!covered) {
        const { border } = sectorForCode(sectorCodeOf(room.s));
        boxes.push(box(x, y, size, { color: border, alpha: 0.22 }));
      }
      const exits = (room.e ?? '').toLowerCase();
      for (const [dir, dx, dy] of WAYS) {
        if (!exits.includes(dir)) continue;
        const joins = spots.has(`${room.x + dx},${room.y + dy}`);
        const meets = getCell(payload, room.y + dy, room.x + dx) !== null;
        // The room there draws the other half of a way they share.
        if (joins && dx + dy < 0 && leadsBack(layer, room.x + dx, room.y + dy, dir)) continue;
        const from = covered ? clear : 0;
        const end = joins ? pitch - (meets ? clear : 0) : Math.floor(pitch / 2);
        if (end > from) lines.push(line(x, y, { dx, dy }, from, end, paint));
      }
    }
  }
  return [...boxes, ...lines];
}

const WAYS = [
  ['n', 0, -1],
  ['e', 1, 0],
  ['s', 0, 1],
  ['w', -1, 0],
] as const;
const BACK = { n: 's', e: 'w', s: 'n', w: 'e' } as const;

function leadsBack(
  layer: readonly { x: number; y: number; e?: string }[],
  x: number,
  y: number,
  dir: keyof typeof BACK,
): boolean {
  return layer.some(
    (room) => room.x === x && room.y === y && (room.e ?? '').toLowerCase().includes(BACK[dir]),
  );
}

/** Draw `shapes` on a canvas set to CSS px. */
export function paintShapes(ctx: CanvasRenderingContext2D, shapes: readonly MapShape[]): void {
  ctx.save();
  for (const { x, y, w, h, color, alpha, kind, line: width = 0 } of shapes) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    if (kind === 'ring') {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.strokeRect(x + width / 2, y + width / 2, w - width, h - width);
      continue;
    }
    if (kind === 'box') {
      ctx.fillRect(x, y, w, h);
      continue;
    }
    const [base, tip] = kind === 'up' ? [y + h, y] : [y, y + h];
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.lineTo(x + w, base);
    ctx.lineTo(x + w / 2, tip);
    ctx.fill();
  }
  ctx.restore();
}
