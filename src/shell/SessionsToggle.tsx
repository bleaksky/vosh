import { appShortcut } from '../lib/appMenu';
import { ariaKeyshortcuts, shortcutLabel } from '../lib/shortcuts';
import { SidebarIcon } from './icons';

// The one sessions toggle, in the window's top left corner just after
// the traffic lights on macOS and 10 in elsewhere. AppShell holds it in
// one spot, over the sidebar's top while the sidebar shows and at the
// band's left end while it hides, so it never moves. It wears the panel
// toggle's recipe: the band's 28 by 24 icon button, the secondary tone
// while the sidebar shows and the quieter tertiary tone while it hides,
// and no fill. Its label and tooltip say what a press does, so it has
// no pressed state on top of them ("Hide the sessions, pressed" reads
// backward). MainWindow shows it while two or more sessions are open,
// or while the sidebar holds a pane, when it says Sidebar.

interface Props {
  /** The sidebar shows, in its column or over the terminal. */
  pressed: boolean;
  /** Hide the sidebar or show it, and put the caret where it belongs. */
  onToggle: () => void;
  /** The sidebar holds a pane, so the toggle names the sidebar. */
  sidebar?: boolean;
}

export function SessionsToggle({ pressed, onToggle, sidebar = false }: Props) {
  const what = sidebar ? 'the sidebar' : 'the sessions';
  const label = pressed ? `Hide ${what}` : `Show ${what}`;
  const spec = appShortcut('sessions-sidebar');
  return (
    <button
      type="button"
      className={pressed ? 'shell-icon-button is-side' : 'shell-icon-button is-side is-quiet'}
      aria-label={label}
      title={`${label} (${shortcutLabel(spec)})`}
      aria-keyshortcuts={ariaKeyshortcuts(spec)}
      onClick={onToggle}
    >
      <SidebarIcon />
    </button>
  );
}
