import { useEffect, type ReactNode } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { UiConfig } from '../ipc/uiConfig';
import { isMacPlatform } from '../lib/shortcuts';
import { useCellWidth } from '../lib/useCellWidth';
import { useWindowClose } from '../lib/useWindowClose';
import { useSessionLook } from '../shell/useSessionLook';
import { startPhosphorLookStore } from '../stores/config/phosphorLookStore';
import { useProfileOf, useSelected } from '../stores/session/sessionsStore';
import type { BandEnv } from '../terminal/bandCells';
import { nativeSurfaceEnabled } from '../terminal/terminalRenderer';
import { WindowControls } from '../ui/WindowControls';
import { applyPromptBandLook } from './promptBandLook';

// A window of its own around an editor: Edit the prompt and Edit your
// vitals text. It works on the session the main window shows and draws
// in the look of its profile.

interface EditorWindowView {
  session: number;
  /** What the editor draws with. */
  look: {
    cellWidth: number;
    monoFamily: string;
    themeTerminalColors: boolean;
    brightBold: boolean;
    blinkText: boolean;
    renderer: BandEnv['renderer'];
  };
  /** The config of the session's profile, null until it loads. */
  config: UiConfig | null;
  close: () => void;
}

export function EditorWindow({
  title,
  children,
}: {
  title: string;
  children: (view: EditorWindowView) => ReactNode;
}) {
  const session = useSelected();
  // Undefined until the first list of sessions comes.
  const profile = useProfileOf(session);
  const { fontFamily, themeTerminalColors, brightBold, blinkText, band, config } =
    useSessionLook(session);
  const cellWidth = useCellWidth(fontFamily);
  const close = () => void getCurrentWindow().close();

  useWindowClose();
  // Phosphor draws in the glow you pick in Settings as you pick it.
  useEffect(() => startPhosphorLookStore(), []);
  useEffect(() => {
    document.documentElement.style.setProperty('--app-font-family', fontFamily);
  }, [fontFamily]);
  useEffect(() => {
    if (band) applyPromptBandLook(band);
  }, [band]);

  return (
    <div className="prompt-window window-edge">
      <header className="prompt-window-band" data-tauri-drag-region="">
        <h1 data-tauri-drag-region="">{title}</h1>
        {!isMacPlatform() && <WindowControls />}
      </header>
      {profile !== undefined &&
        children({
          session,
          look: {
            cellWidth,
            monoFamily: fontFamily,
            themeTerminalColors,
            brightBold,
            blinkText,
            renderer: nativeSurfaceEnabled() ? 'native' : 'xterm',
          },
          config,
          close,
        })}
    </div>
  );
}
