import type { VitalsStyle } from '../ipc/uiConfigVitals';
import { keepVitalsWhilePinned, pickVitalsDesign } from '../panel/vitalsPicks';
import { VITALS_STYLE_LABELS } from '../panel/vitalsView';

/** Why the game does not show all of your vitals text, and the button
 *  that shows it. */
export interface VitalsNotice {
  says: string;
  button: string;
  onPress: () => Promise<void>;
}

/** The notice over the blocks, or null while the game shows the whole
 *  text. `hides` is true while the panel keeps only the lines about your
 *  fight, since your prompt is pinned. */
export function vitalsNotice(style: VitalsStyle, hides: boolean): VitalsNotice | null {
  if (style !== 'text') {
    return {
      says: `Your vitals show ${inStyle(style)} now, so this text does not show in the game.`,
      button: 'Show this text',
      onPress: () => pickVitalsDesign('text'),
    };
  }
  if (!hides) return null;
  return {
    says: 'While your prompt is pinned, your panel hides your vitals. Only the lines about your fight stay.',
    button: 'Always show your vitals',
    onPress: keepVitalsWhilePinned,
  };
}

function inStyle(style: VitalsStyle): string {
  const label = VITALS_STYLE_LABELS[style];
  const look = style === 'classic' || style === 'inset';
  return look ? `in the ${label} style` : `as ${label.toLowerCase()}`;
}
