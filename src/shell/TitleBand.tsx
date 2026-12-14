import { useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useTauriEvent } from '../ipc/useTauriEvent';
import APP_SHORTCUTS from '../lib/appShortcuts.json';
import { SESSION_MENU_EVENT, type SessionMenuRequest } from '../lib/appMenu';
import { ariaKeyshortcuts, isMacPlatform, shortcutLabel } from '../lib/shortcuts';
import type { Connection } from '../stores/session/useConnection';
import {
  CloseIcon,
  MaximizeIcon,
  MinimizeIcon,
  LayoutIcon,
  SearchIcon,
  ToothedGearIcon,
} from '../ui/icons';
import { PanelIcon } from './icons';
import { SessionMenu } from './SessionMenu';
import { TitleButton } from './TitleButton';

// The 32 px title band across the top of the window. No fill and no
// line of its own: the terminal ground runs up under it and the panel
// ground runs up on the right. Its empty areas drag the window. The
// session button sits centered over the terminal column. The sessions
// toggle belongs to the frame (AppShell), which holds it at the band's
// left end while the sidebar hides. Arrange panes, Search commands, the
// panel toggle, and Settings sit at the right, over the panel. On macOS
// the native traffic lights own the left corner. Windows and Linux draw
// minimize, maximize, and close here, after Settings, and the panel
// draws at least 248 px wide there to keep all seven over it. They have
// no menu bar, so there the gear is how you find Settings.

interface Props {
  connection: Connection;
  panelOpen: boolean;
  onTogglePanel: () => void;
  /** Open the palette, or close it when it is open. */
  onTogglePalette: () => void;
  /** Open Settings, the same as its shortcut. */
  onOpenSettings: () => void;
  /** Arrange mode is on, so the layout button reads pressed. */
  arranging: boolean;
  /** Turn arrange mode on, or finish it as Done does. */
  onArrange: () => void;
  /** Runs after a menu closes, or after the gear opens Settings, to
   *  hand the caret back to the command line. */
  onMenuClosed: () => void;
  /** Turn the selected session's name into a field in its row, while
   *  the sessions sidebar shows. */
  renameInRow?: (() => void) | undefined;
  /** The sessions sidebar folded with two or more sessions open, so the
   *  session popover lists them. */
  listSessions?: boolean;
  /** Close a session from that list, asking first while it is
   *  connected. */
  onCloseSession?: (session: number) => void;
}

export function TitleBand({
  connection,
  panelOpen,
  onTogglePanel,
  onTogglePalette,
  onOpenSettings,
  arranging,
  onArrange,
  onMenuClosed,
  renameInRow,
  listSessions = false,
  onCloseSession,
}: Props) {
  const mac = isMacPlatform();
  const [menu, setMenu] = useState<'session' | null>(null);
  // What the session popover opens on. The menu bar's Edit connection
  // opens it straight on its form, Rename the session… with no sidebar on
  // its own, New session… on the form of the session it opened, and the
  // key remounts it so a second request starts fresh.
  const [session, setSession] = useState<{ request: SessionMenuRequest; key: number }>({
    request: { mode: 'menu' },
    key: 0,
  });
  const sessionRef = useRef<HTMLButtonElement | null>(null);
  const closeMenu = () => {
    setMenu(null);
    onMenuClosed();
  };
  const toggleMenu = () => {
    setSession((s) => ({ request: { mode: 'menu' }, key: s.key + 1 }));
    setMenu((current) => (current === 'session' ? null : 'session'));
  };
  useEffect(() => {
    const onRequest = (e: Event) => {
      const request = (e as CustomEvent<SessionMenuRequest | undefined>).detail;
      if (!request) return;
      setSession((s) => ({ request, key: s.key + 1 }));
      setMenu('session');
    };
    window.addEventListener(SESSION_MENU_EVENT, onRequest);
    return () => {
      window.removeEventListener(SESSION_MENU_EVENT, onRequest);
    };
  }, []);
  const panelLabel = panelOpen ? 'Hide the panel' : 'Show the panel';

  return (
    <div className="shell-band" data-tauri-drag-region>
      <div className="shell-band-title" data-tauri-drag-region>
        <TitleButton
          ref={sessionRef}
          connection={connection}
          open={menu === 'session'}
          folded={listSessions}
          onToggle={toggleMenu}
        />
      </div>
      <div className="shell-band-actions">
        {panelOpen && (
          <button
            type="button"
            className={`shell-icon-button${arranging ? ' is-open' : ''}`}
            aria-label="Arrange panes"
            aria-pressed={arranging}
            title="Arrange panes"
            onClick={onArrange}
          >
            <LayoutIcon />
          </button>
        )}
        <button
          type="button"
          className="shell-icon-button"
          aria-label="Search commands"
          aria-keyshortcuts={ariaKeyshortcuts(APP_SHORTCUTS.palette, mac)}
          // The palette leaves presses on its own button to this toggle.
          data-palette-anchor=""
          onClick={onTogglePalette}
        >
          <SearchIcon />
        </button>
        <button
          type="button"
          className={`shell-icon-button is-side${panelOpen ? '' : ' is-quiet'}`}
          // The label says what a press does, so no pressed state on top
          // of it ("Hide the panel, pressed" reads backward).
          aria-label={panelLabel}
          title={`${panelLabel} (${shortcutLabel(APP_SHORTCUTS.panel)})`}
          aria-keyshortcuts={ariaKeyshortcuts(APP_SHORTCUTS.panel, mac)}
          onClick={onTogglePanel}
        >
          <PanelIcon />
        </button>
        <button
          type="button"
          className="shell-icon-button"
          aria-label="Settings"
          title={`Settings (${shortcutLabel(APP_SHORTCUTS.settings)})`}
          aria-keyshortcuts={ariaKeyshortcuts(APP_SHORTCUTS.settings, mac)}
          onClick={(e) => {
            onOpenSettings();
            // WebView2 and WebKitGTK focus a button on click. Left on the
            // gear, the caret would take your next Space and open Settings
            // again, so it goes back to the command line.
            if (document.activeElement === e.currentTarget) onMenuClosed();
          }}
        >
          <ToothedGearIcon />
        </button>
        {!mac && <WindowControls />}
      </div>
      {menu === 'session' && (
        <SessionMenu
          key={session.key}
          connection={connection}
          anchor={sessionRef.current}
          request={session.request}
          renameInRow={renameInRow}
          listSessions={listSessions}
          onCloseSession={onCloseSession}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}

// Minimize, maximize, and close for the frameless window on Windows and
// Linux, after the band's own buttons. Maximize reads Restore while the
// window is maximized.
function WindowControls() {
  const win = () => getCurrentWindow();
  const [maximized, setMaximized] = useState(false);
  const read = () => {
    getCurrentWindow()
      .isMaximized()
      .then(setMaximized)
      .catch(() => {});
  };
  useEffect(() => read(), []);
  useTauriEvent<unknown>((cb) => getCurrentWindow().onResized(cb), read);
  return (
    <div className="shell-window-controls">
      <button
        type="button"
        className="shell-icon-button"
        aria-label="Minimize"
        onClick={() => void win().minimize()}
      >
        <MinimizeIcon />
      </button>
      <button
        type="button"
        className="shell-icon-button"
        aria-label={maximized ? 'Restore' : 'Maximize'}
        onClick={() => void win().toggleMaximize()}
      >
        <MaximizeIcon />
      </button>
      <button
        type="button"
        className="shell-icon-button is-close"
        aria-label="Close"
        onClick={() => void win().close()}
      >
        <CloseIcon />
      </button>
    </div>
  );
}
