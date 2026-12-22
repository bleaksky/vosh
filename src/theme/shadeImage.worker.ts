// Draws the shade (theme/shadeImage) off the main thread, for
// theme/shadeOffThread. Each message holds what the shade needs and an
// id. The answer holds a PNG of it under the same id, or null when this
// webview cannot draw one off the main thread.

import { shadePixels, type ShadeAsk } from './shadeImage';

interface Ask extends ShadeAsk {
  id: number;
}

self.onmessage = async (e: MessageEvent<Ask>) => {
  let png: Blob | null = null;
  try {
    const { width, height } = e.data;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.putImageData(new ImageData(shadePixels(e.data), width, height), 0, 0);
      png = await canvas.convertToBlob({ type: 'image/png' });
    }
  } catch {
    png = null;
  }
  self.postMessage({ id: e.data.id, png });
};
