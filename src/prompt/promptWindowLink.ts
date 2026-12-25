import { emitPromptWindowScript, openPromptEditorWindow } from '../ipc/windows';

// Opening Edit the prompt from another window, as settingsLink.ts opens
// Settings. The editor keeps the view you left it in, so a window that
// is not open yet finds the Script view there, and one that is open
// hears of it.

export type EditorView = 'blocks' | 'script';

const VIEW_KEY = 'vosh.prompt.view';

/** The view you left the editor in. */
export function lastEditorView(): EditorView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'script' ? 'script' : 'blocks';
  } catch {
    return 'blocks';
  }
}

export function keepEditorView(view: EditorView): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage unavailable. The editor opens in blocks.
  }
}

/** Open Edit the prompt, or bring it forward, in the view you left it in
 *  or in the Script view. */
export function openPromptWindow(view?: 'script'): void {
  if (view === 'script') {
    keepEditorView(view);
    void emitPromptWindowScript();
  }
  openPromptEditorWindow();
}
