import type { VitalsStyle } from '../ipc/uiConfigVitals';
import { VITALS_STYLE_LABELS } from '../panel/vitalsView';

/** What your vitals show as in place of the text, or null for the text. */
export function hiddenBy(style: VitalsStyle): string | null {
  if (style === 'text') return null;
  const label = VITALS_STYLE_LABELS[style];
  const look = style === 'classic' || style === 'inset';
  return look ? `in the ${label} style` : `as ${label.toLowerCase()}`;
}
