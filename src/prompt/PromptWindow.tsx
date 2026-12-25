import { useEffect } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { openPromptSteps } from '../ipc/prompt';
import { emitPromptWindowDone } from '../ipc/windows';
import { isMacPlatform } from '../lib/shortcuts';
import { useCellWidth } from '../lib/useCellWidth';
import { useWindowClose } from '../lib/useWindowClose';
import { useSessionLook } from '../shell/useSessionLook';
import { startPhosphorLookStore } from '../stores/config/phosphorLookStore';
import { useProfileOf, useSelected } from '../stores/session/sessionsStore';
import { nativeSurfaceEnabled } from '../terminal/terminalRenderer';
import { WindowControls } from '../ui/WindowControls';
import { BlocksEditor } from './blocks/BlocksEditor';
import { applyPromptBandLook } from './promptBandLook';

// Edit the prompt, in a window of its own that stays in front of the
// game, so you see your real prompt change as you edit it. It works on
// the prompt of the session the main window shows. The steps that tell
// Vosh your game's prompt stay in the older card over the terminal, so
// the window closes for them, and the card opens it again.

export function PromptWindow() {
  const session = useSelected();
  // Undefined until the first list of sessions comes.
  const profile = useProfileOf(session);
  const { fontFamily, themeTerminalColors, brightBold, blinkText, band } = useSessionLook(session);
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
        <h1 data-tauri-drag-region="">Edit the prompt</h1>
        {!isMacPlatform() && <WindowControls />}
      </header>
      {profile !== undefined && (
        <BlocksEditor
          key={session}
          session={session}
          cellWidth={cellWidth}
          monoFamily={fontFamily}
          themeTerminalColors={themeTerminalColors}
          brightBold={brightBold}
          blinkText={blinkText}
          renderer={nativeSurfaceEnabled() ? 'native' : 'xterm'}
          onSteps={(step) => {
            void openPromptSteps(step ?? 'first');
            close();
          }}
          onDone={() => {
            void emitPromptWindowDone();
            close();
          }}
        />
      )}
    </div>
  );
}
