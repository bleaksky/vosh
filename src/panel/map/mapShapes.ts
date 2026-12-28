import { mix, parseHex, toHex } from '../../theme/color';
import { type Explored, type ExploreView } from './mapExplore';
import { depthAlphaForRing, drawWalkPath, drawWalkTarget, type GridPlace } from './mapPaint';
import { MAP_COLORS, roomFill, sectorForCode, type SectorTheme } from './mapPalette';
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
import type { WalkMark } from './mapWalk';

// The map as a list of plain shapes. The map behind the text draws every
// shape here, on a canvas under xterm and in the Mac's own layer under its
// text, and the Map pane draws explore mode from the same list, so the two
// maps look the same. Without explore mode the shapes come to what
// drawSquares paints. Nothing covers what lies under a room, since the
// ground of the terminal can be clear, so each line stops at the room it
// meets.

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
  text: string;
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

/** The map in Squares, with explore mode when `explored` is there. The
 *  room at [row][col] centers where `place` puts it. */
export function mapShapes(
  payload: MapTilesPayload,
  place: GridPlace,
  inks: MapShapeInks,
  explored: ExploreView | null,
): MapShapes {
  const { rows, cols } = gridDims(payload);
  const me = playerCellOf(payload, rows, cols);
  const { ox, oy, pitch, size } = place;
  const at = (row: number, col: number): [number, number] => [ox + col * pitch, oy + row * pitch];
  const look = explored ? exploreLook(inks, pitch, size) : plainLook(inks, size);
  // Explore mode leaves a pixel clear around each room.
  const clear = size / 2 + (explored ? 1 : 0);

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
    const here = explored?.at(c.row, c.col) ?? 'seen';
    const next = (c.kind === 'join' && explored?.at(c.row + c.dy, c.col + c.dx)) || here;
    const { color, alpha } = look.way(here, next);
    const paint = {
      color: c.state === 'open' ? color : DOOR_COLORS[c.state],
      alpha: shared ? alpha + alpha - alpha * alpha : alpha,
    };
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
  under.push(...otherFloors(payload, place, clear, explored));

  const drawn: MapShape[] = [];
  for (const { row, col, cell } of gridRooms(payload, rows, cols)) {
    const [x, y] = at(row, col);
    const here = row === me.row && col === me.col;
    const kind = here ? 'here' : (explored?.at(row, col) ?? 'seen');
    const ring = Math.abs(row - me.row) + Math.abs(col - me.col);
    drawn.push(...look.room(x, y, kind, cell, depthAlphaForRing(ring)));
  }
  return { under, rooms: drawn };
}

interface Look {
  /** A way between a room and the next one. */
  way(from: Explored, to: Explored): Paint;
  room(x: number, y: number, kind: Explored, cell: ServerCell, depth: number): MapShape[];
}

const sectorOf = (cell: ServerCell): SectorTheme => sectorForCode(sectorCodeOf(cell.s));

/** The marks for a way up and down, `w` by `h` px, their middles `off` px
 *  from the middle of the room. */
function marks(
  x: number,
  y: number,
  cell: ServerCell,
  { w, h, off }: { w: number; h: number; off: number },
  color: string,
): MapShape[] {
  const exits = (cell.e ?? '').toLowerCase();
  const mark = { x: x - w / 2, w, h, color, alpha: 1 };
  const out: MapShape[] = [];
  if (exits.includes('u')) out.push({ ...mark, y: y - off - h / 2, kind: 'up' });
  if (exits.includes('d')) out.push({ ...mark, y: y + off - h / 2, kind: 'down' });
  return out;
}

/** As drawSquares paints it. */
function plainLook(inks: MapShapeInks, size: number): Look {
  const { accent, tertiary, ground, light } = inks;
  // The marks are letters there, this large in most faces.
  const letter = Math.max(7, Math.floor(size * 0.55));
  const mark = { w: letter * 0.72, h: letter * 0.6, off: size * 0.25 };
  return {
    way: () => ({ color: DOOR_COLORS.open, alpha: 1 }),
    room(x, y, kind, cell, depth) {
      if (kind === 'here') {
        return [
          box(x, y, size, { color: accent, alpha: 0.13 }),
          edge(x, y, size, 1, { color: accent, alpha: 1 }),
        ];
      }
      const sector = sectorOf(cell);
      return [
        box(x, y, size, { color: roomFill(sector, ground, light), alpha: depth }),
        edge(x, y, size, 1, { color: sector.border, alpha: depth * 0.8 }),
        ...marks(x, y, cell, mark, tertiary),
      ];
    },
  };
}

/** The yellow of a room to explore next. */
export const NEXT_COLORS = { dark: '#ffd23c', light: '#b57f00' };

function mixed(color: string, toward: string, share: number): string {
  const [a, b] = [parseHex(color), parseHex(toward)];
  return a && b ? toHex(mix(a, b, share)) : color;
}

/** Rooms you explored in the color of their terrain, the ones to explore
 *  next in a yellow edge, and the rest small and dim. */
function exploreLook(inks: MapShapeInks, pitch: number, size: number): Look {
  const { accent, light, text, tertiary } = inks;
  const yellow = NEXT_COLORS[light ? 'light' : 'dark'];
  const strong = mixed(text, light ? '#000000' : '#ffffff', light ? 0.35 : 0.65);
  // The gray of a line you know, and of what you do not. The alpha lets
  // the ground through, so both follow a theme and a clear ground.
  const lit = light
    ? { color: tertiary, alpha: 0.85 }
    : { color: mixed(tertiary, text, 0.12), alpha: 1 };
  const dim = { color: tertiary, alpha: light ? 0.5 : 0.76 };
  // The small box keeps the parity of the room, so its edge is as sharp.
  const odd = size % 2;
  const small = 2 * Math.round((size * 0.62 - odd) / 2) + odd;
  const k = pitch / 20;
  const mark = { w: 5 * k, h: 3 * k, off: 2.7 * k };
  const known = (e: Explored) => e === 'here' || e === 'seen';
  return {
    way(from, to) {
      if (known(from) && known(to)) return lit;
      const alpha = dim.alpha * (known(from) || known(to) ? 0.75 : 0.4);
      return { color: dim.color, alpha };
    },
    room(x, y, kind, cell) {
      if (kind === 'here') {
        return [
          box(x, y, size, { color: accent, alpha: 0.35 }),
          edge(x, y, size, 2, { color: accent, alpha: 1 }),
        ];
      }
      if (kind === 'fog') return [edge(x, y, small, 1, dim)];
      if (kind === 'next') {
        return [
          edge(x, y, size, 1.5, { color: yellow, alpha: 1 }),
          ...marks(x, y, cell, mark, yellow),
        ];
      }
      const { border, halo } = sectorOf(cell);
      return [
        box(x, y, size, { color: border, alpha: light ? 0.5 : 0.62 }),
        edge(x, y, size, 1, { color: light ? border : halo, alpha: 1 }),
        ...marks(x, y, cell, mark, strong),
      ];
    },
  };
}

/** The rooms on other floors and the ways between them, under your floor.
 *  A room of your floor hides what lies under it. In explore mode a room
 *  you have not explored does not draw. */
function otherFloors(
  payload: MapTilesPayload,
  { ox, oy, pitch, size }: GridPlace,
  clear: number,
  explored: ExploreView | null,
): MapShape[] {
  const boxes: MapShape[] = [];
  const lines: MapShape[] = [];
  const paint = { color: DOOR_COLORS.open, alpha: 1 };
  for (const floor of offFloorLayers(payload)) {
    const layer = explored ? floor.filter((r) => explored.walked(r.x, r.y, r.z)) : floor;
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

/** Explore mode in the Map pane, with the walk it shows. `ground` hides
 *  the path of the walk under each room. */
export function drawExplore(
  ctx: CanvasRenderingContext2D,
  payload: MapTilesPayload,
  place: GridPlace,
  inks: MapShapeInks,
  explored: ExploreView,
  walk: WalkMark | null,
): void {
  const { under, rooms } = mapShapes(payload, place, inks, explored);
  paintShapes(ctx, under);
  if (!walk) {
    paintShapes(ctx, rooms);
    return;
  }
  const { rows, cols } = gridDims(payload);
  drawWalkPath(ctx, walk, playerCellOf(payload, rows, cols), place);
  const { ox, oy, pitch, size } = place;
  ctx.save();
  ctx.fillStyle = inks.ground;
  for (const { row, col } of gridRooms(payload, rows, cols)) {
    ctx.fillRect(ox + col * pitch - size / 2, oy + row * pitch - size / 2, size, size);
  }
  ctx.restore();
  paintShapes(ctx, rooms);
  // The rooms on the way, until a walk stops.
  if (walk.solid === undefined) {
    ctx.save();
    ctx.strokeStyle = MAP_COLORS.pathLine;
    ctx.lineWidth = 1;
    for (const { row, col } of walk.cells) {
      ctx.strokeRect(ox + col * pitch - size / 2, oy + row * pitch - size / 2, size, size);
    }
    ctx.restore();
  }
  drawWalkTarget(ctx, walk, place);
}
