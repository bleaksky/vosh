import { FADE_PX, type BackgroundShape } from './mapScene';

/** Draw one layer of a scene on `canvas`, which starts `left` px into the
 *  terminal area and is `width` by `height` CSS px. */
export function paintLayer(
  canvas: HTMLCanvasElement,
  shapes: BackgroundShape[],
  { left, width, height, dpr }: { left: number; width: number; height: number; dpr: number },
  fadeFrom: number | null,
): void {
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, -left * dpr, 0);
  for (const { x, y, w, h, color, alpha, kind, line = 0 } of shapes) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    if (kind === 'ring') {
      ctx.strokeStyle = color;
      ctx.lineWidth = line;
      ctx.strokeRect(x + line / 2, y + line / 2, w - line, h - line);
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
  ctx.globalAlpha = 1;
  if (fadeFrom === null) return;
  const fade = ctx.createLinearGradient(fadeFrom, 0, fadeFrom + FADE_PX, 0);
  fade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  fade.addColorStop(1, '#000');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade;
  ctx.fillRect(left, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
}
