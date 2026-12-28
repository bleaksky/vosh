import { paintShapes, type MapShape } from '../../panel/map/mapShapes';
import { FADE_PX } from './mapScene';

/** Draw a scene on `canvas`, which starts `left` px into the
 *  terminal area and is `width` by `height` CSS px. */
export function paintLayer(
  canvas: HTMLCanvasElement,
  shapes: MapShape[],
  { left, width, height, dpr }: { left: number; width: number; height: number; dpr: number },
  fadeFrom: number | null,
): void {
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, -left * dpr, 0);
  paintShapes(ctx, shapes);
  if (fadeFrom === null) return;
  const fade = ctx.createLinearGradient(fadeFrom, 0, fadeFrom + FADE_PX, 0);
  fade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  fade.addColorStop(1, '#000');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade;
  ctx.fillRect(left, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
}
