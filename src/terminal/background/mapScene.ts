import { exploredOf } from '../../panel/map/mapExplore';
import { squareSide } from '../../panel/map/mapPaint';
import { mapShapes, type MapShape, type MapShapeInks } from '../../panel/map/mapShapes';
import { gridDims, playerCellOf, type MapTilesPayload } from '../../panel/map/mapTiles';

// The map behind the text as a list of shapes, worked out from the last
// Map.Tiles push, the size of the terminal and the theme. It looks as the
// Map pane does in Squares, with explore mode when that is on. Both
// renderers draw the list as it is, the canvas under xterm and the Mac's
// layer under its text. Nothing here runs when text arrives.

export interface BackgroundScene {
  /** In CSS px from the terminal area's top left. */
  shapes: MapShape[];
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

/** The strip right of the text, or null when it is too narrow. */
export function freeStrip(space: SceneSpace): { left: number; room: number } | null {
  const left = space.textX + TEXT_COLS * space.cell;
  const room = space.width - left;
  return room >= LEAST_ROOM_PX ? { left, room } : null;
}

/** The map `payload` draws in `space`, or null when there is no map or no
 *  room for it. */
export function mapScene(
  payload: MapTilesPayload,
  space: SceneSpace,
  inks: MapShapeInks,
  walked: ReadonlySet<number> | null,
): BackgroundScene | null {
  const strip = freeStrip(space);
  const { rows } = gridDims(payload);
  if (!strip || rows === 0) return null;
  const { left, room } = strip;
  const cells = 2 * (payload.r || 10) + 1;
  const { zoom = 1 } = space;
  const fits = Math.max(LEAST_PITCH, Math.min(MOST_PITCH, Math.floor((room - 8) / cells)));
  const pitch = Math.round(fits * zoom);
  const size = squareSide(pitch);
  // The edge of a room lands on whole pixels, half a pixel in for an even
  // side.
  const half = size % 2 === 0 ? 0.5 : 0;
  const { row, col } = playerCellOf(payload, rows, gridDims(payload).cols);
  const place = {
    ox: Math.round(left + room / 2) + half - col * pitch,
    oy: Math.round(space.height / 2) + half - row * pitch,
    pitch,
    size,
  };
  const { under, rooms } = mapShapes(payload, place, inks, exploredOf(payload, walked));
  if (rooms.length === 0) return null;
  const shows = (s: MapShape) =>
    s.x < space.width && s.x + s.w > left && s.y < space.height && s.y + s.h > 0;
  return {
    shapes: [...under, ...rooms].filter(shows),
    fadeFrom: room < cells * pitch ? left : null,
  };
}

/** How bright the map is, 0 to 1, at `brightness` percent. */
export function sceneLight(brightness: number, dimmed: boolean): number {
  return (brightness / 100) * (dimmed ? 0.6 : 1);
}
