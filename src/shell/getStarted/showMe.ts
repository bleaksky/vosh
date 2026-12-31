import { openSettingsTab } from '../../lib/settingsLink';
import { allPanes, bothTrees } from '../../panel/paneLayout';
import { getPanelLayout } from '../../panel/panelLayoutStore';
import { PANE_LABELS } from '../../panel/paneTypes';
import { profileInFront } from '../../stores/session/sessionsStore';
import { menuRows, showCoach } from '../../ui/coach';
import { fold } from './getStartedStore';
import type { StepId } from './steps';

// Show me on a step of Get started folds the card, opens what the step
// is about as a click would, and rings what to pick.
// Tracked affects ring in the Settings window, which reads the ring off
// the Add affect anchor.

/** What Show me opens in the main window. */
export interface ShowMeShell {
  /** Turn arrange mode on, whose shelf holds the panes to add. */
  arrange: () => void;
  /** Open the terminal menu at the terminal's last row. */
  openTerminalMenu: () => void;
}

export function showMe(step: StepId, shell: ShowMeShell): void {
  fold();
  if (step === 'panes') {
    const layout = getPanelLayout();
    const hasChat = layout !== null && allPanes(bothTrees(layout)).includes('chat');
    const add = hasChat ? (['group'] as const) : (['chat', 'group'] as const);
    shell.arrange();
    showCoach({
      find: () =>
        Array.from(
          document.querySelectorAll<HTMLElement>(
            add.map((pane) => `[data-shelf-pane="${pane}"]`).join(', '),
          ),
        ),
      line: `Drag ${add.map((pane) => PANE_LABELS[pane]).join(' or ')} onto the panel. Then click Done.`,
    });
  } else if (step === 'affects') {
    const profile = profileInFront();
    openSettingsTab(profile ? `characters:${profile}#add-affect` : 'characters#add-affect');
  } else if (step === 'prompt') {
    shell.openTerminalMenu();
    showCoach({
      find: () => menuRows('Terminal', ['Edit the prompt…']),
      line: 'Click Edit the prompt…',
    });
  }
}
