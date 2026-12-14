import { useEffect, useLayoutEffect, useState } from 'react';
import { useEscape } from '../lib/escapeStack';
import { isMacPlatform } from '../lib/shortcuts';
import { panelWidthFloor } from '../panel/paneLayout';
import {
  SESSIONS_WIDTH_MAX,
  SESSIONS_WIDTH_MIN,
  SESSIONS_WIDTH_STOCK,
  sessionsFold,
} from './sessionsColumn';

// Whether the main window shows the sessions sidebar, and how wide. It
// shows while two or more sessions are open or it holds a pane, unless
// you hid it in this window or the window is too narrow to hold it. In
// a narrow window only the sessions slide over the terminal, so with one
// session and panes there the sidebar simply waits for room. Either way it folds
// and the session popover lists the sessions. Once you hide it, it
// stays hidden as sessions open and close. One toggle in the window's
// top left corner hides it and shows it again, as do Ctrl Cmd S, the
// View menu and the palette. In a window too narrow for it, the toggle
// slides it over the terminal instead, until you pick a row, press the
// toggle again or press Esc, and widening the window or dropping to one
// session puts it away. The caret goes back to the command line
// whenever the sidebar over the terminal goes, and when a toggle press
// would leave it on the toggle or on a sidebar that hides. The width
// you drag it to is kept in localStorage, as the split's height is,
// since it belongs to the install and to no profile.

const WIDTH_KEY = 'vosh.layout.sessionsWidth';

/** The width you left the sidebar at, or the stock width. */
function loadWidth(): number {
  try {
    const saved = Number(localStorage.getItem(WIDTH_KEY) ?? NaN);
    if (!Number.isFinite(saved)) return SESSIONS_WIDTH_STOCK;
    return Math.max(SESSIONS_WIDTH_MIN, Math.min(SESSIONS_WIDTH_MAX, Math.round(saved)));
  } catch {
    return SESSIONS_WIDTH_STOCK;
  }
}

function saveWidth(px: number): void {
  try {
    localStorage.setItem(WIDTH_KEY, String(px));
  } catch {
    // The width still holds until the window closes.
  }
}

export interface SessionsSidebar {
  /** The sidebar shows in its column. */
  shown: boolean;
  /** The sidebar slides over the terminal in a window too narrow for
   *  its column. */
  overlay: boolean;
  /** The sidebar shows, in its column or over the terminal, so the
   *  toggle reads pressed and Hide the sessions is what it offers. */
  pressed: boolean;
  /** Two or more sessions are open, or the sidebar holds a pane in a
   *  window wide enough for it, so the toggle shows. */
  toggleable: boolean;
  /** The sidebar holds a pane, so the toggle says Sidebar. */
  holdsPanes: boolean;
  /** The window has room for the sidebar's column. */
  fits: boolean;
  /** Two or more sessions are open and the sidebar does not show them
   *  in its column, so the session popover does. */
  folded: boolean;
  /** Its rows' width, 180 to 320. */
  width: number;
  setWidth: (px: number) => void;
  /** Hide the sidebar, or show it again. In a narrow window, slide it
   *  over the terminal or put it away. */
  toggle: () => void;
  /** Put the sidebar over the terminal away, as picking a row does,
   *  and leave the caret where it is. */
  closeOverlay: () => void;
}

/** Where the caret sits on the toggle or in the sidebar, which a press
 *  that hides the sidebar would strand. */
const STRANDED = '.shell-lead, .shell-slot-sessions, .shell-sessions-overlay';

function caretStranded(): boolean {
  const active = typeof document === 'undefined' ? null : document.activeElement;
  return active instanceof Element && active.closest(STRANDED) !== null;
}

/** The sidebar for `count` sessions beside a panel open or hidden,
 *  holding panes of its own or not. `focusInput` puts the caret back on
 *  the command line. While `arranging`, it shows whenever the window has
 *  room, so a pane can land in it. */
export function useSessionsSidebar(
  count: number,
  panelOpen: boolean,
  focusInput: () => void = () => {},
  holdsPanes = false,
  arranging = false,
): SessionsSidebar {
  const [hidden, setHidden] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [width, setWidth] = useState(loadWidth);
  // Read on each resize, so a window drag renders only when the sidebar
  // folds or comes back.
  const [narrow, setNarrow] = useState(false);
  const panel = panelOpen ? panelWidthFloor(isMacPlatform()) : 0;
  useLayoutEffect(() => {
    const check = () => setNarrow(sessionsFold(window.innerWidth, width, panel));
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [width, panel]);

  const several = count >= 2;
  const toggleable = several || (holdsPanes && !narrow);
  // The overlay lives only in a narrow window with two or more sessions.
  const overlay = overlayOpen && narrow && several;
  useEffect(() => {
    if (overlayOpen && !(narrow && several)) setOverlayOpen(false);
  }, [overlayOpen, narrow, several]);

  // Esc puts the sidebar over the terminal away, as the topmost surface.
  useEscape(overlay, () => {
    setOverlayOpen(false);
    focusInput();
  });

  const shown = !narrow && (arranging || (toggleable && !hidden));
  return {
    shown,
    overlay,
    pressed: shown || overlay,
    toggleable,
    holdsPanes,
    fits: !narrow,
    folded: several && !shown,
    width,
    setWidth: (px) => {
      setWidth(px);
      saveWidth(px);
    },
    toggle: () => {
      const stranded = caretStranded();
      if (narrow) setOverlayOpen((was) => !was);
      else setHidden((was) => !was);
      if (stranded || overlay) focusInput();
    },
    closeOverlay: () => setOverlayOpen(false),
  };
}
