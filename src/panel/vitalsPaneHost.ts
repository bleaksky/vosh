import { createContext } from 'react';
import type { PromptShowState } from '../ipc/prompt';
import type { TextColors } from './VitalsText';

/** What the area that holds the pane hands it. */
export interface VitalsPaneHost {
  /** Where your prompt shows, which decides with Hide vitals while your
   *  prompt is pinned whether your vitals draw. */
  promptShow: PromptShowState | null;
  /** The terminal settings the Text style draws its colors with. */
  textColors?: TextColors | undefined;
  /** Hears the height the pane needs in px, 0 while it shows nothing and
   *  null while that is not known. */
  onHeight: (px: number | null) => void;
}

export const VitalsPaneContext = createContext<VitalsPaneHost>({
  promptShow: null,
  onHeight: () => undefined,
});
