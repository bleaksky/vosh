//! The commands for the app's windows. Opening Settings, Help, Edit the
//! prompt and a session's snoop window, quitting, the notices launch leaves for the
//! main window, the theme ground a new window opens on, a window's answer
//! when a quit asks for the writes it holds, and the macOS menu bar's
//! state and Copy.

use tauri::{AppHandle, State};

use crate::app::exit::ANSWERS;
use crate::app::menu::MenuState;
use crate::app::state::{LaunchNotice, SharedState};
use crate::app::windows::{
    open_aux_window, set_backdrop, snoop_window, WindowPlace, HELP_WINDOW, PROMPT_WINDOW,
    SETTINGS_WINDOW, VITALS_TEXT_WINDOW,
};
use crate::sessions::SessionId;

/// What launch has to tell you, for the main window to show once in the
/// terminal and as a toast.
#[tauri::command]
pub(crate) fn launch_notices_take(state: State<'_, SharedState>) -> Vec<LaunchNotice> {
    state.take_launch_notices()
}

/// Open (or focus, if already open) the standalone settings window,
/// where the React entry renders `SettingsWindow`.
#[tauri::command]
pub(crate) async fn open_settings_window(app: AppHandle) -> Result<(), String> {
    open_aux_window(&app, &SETTINGS_WINDOW)
}

/// Open (or focus, if already open) the Help window, where the React
/// entry renders `HelpWindow`. The page that asked leaves the topic or the
/// search it should land on (src/lib/helpLink.ts).
#[tauri::command]
pub(crate) async fn open_help_window(app: AppHandle) -> Result<(), String> {
    open_aux_window(&app, &HELP_WINDOW)
}

/// Open (or focus, if already open) Edit the prompt in its own window,
/// where the React entry renders `PromptWindow`. It stays in front of the
/// main window. The page that asked leaves the view it should open in
/// (src/prompt/promptWindowLink.ts).
#[tauri::command]
pub(crate) async fn open_prompt_window(app: AppHandle) -> Result<(), String> {
    open_aux_window(&app, &PROMPT_WINDOW)
}

/// Open (or focus, if already open) Edit your vitals text in its own
/// window, where the React entry renders `VitalsTextWindow`.
#[tauri::command]
pub(crate) async fn open_vitals_text_window(app: AppHandle) -> Result<(), String> {
    open_aux_window(&app, &VITALS_TEXT_WINDOW)
}

/// Open in a window, from the snoop split's menu. Every tab
/// of `session`, or of the selected session with none, moves into the
/// session's snoop window, which opens or comes forward, and the split
/// closes. Closing the window brings the split back with the same tabs
/// (`on_window_event` in app/windows.rs). The window opens where the
/// session's profile last kept it.
#[tauri::command]
pub(crate) async fn snoop_window_open(
    app: AppHandle,
    state: State<'_, SharedState>,
    session: Option<SessionId>,
) -> Result<(), String> {
    let session = state.session(session)?;
    let label = session.label(&state.other_sessions(session.id));
    let place = WindowPlace::snoop_from(&session.lock_profile().await.ui);
    crate::session::snoop::set_windowed(&app, &session, true);
    let opened = open_aux_window(&app, &snoop_window(session.id, label.as_deref(), place));
    // A window that never opened leaves the tabs in the split.
    if opened.is_err() {
        crate::session::snoop::set_windowed(&app, &session, false);
    }
    opened
}

/// Cleanly exit the app. Surfaces a "quit" event first so any window
/// can flush state, then calls `app.exit(0)`. Used by the post-
/// migration prompt to take the user out of the legacy-mode session
/// in one click; on relaunch the loadout mode startup hook picks up the
/// new catalog.
#[tauri::command]
pub(crate) async fn app_quit(app: AppHandle) -> Result<(), String> {
    // No explicit persist here: `app.exit` raises `RunEvent::ExitRequested`,
    // whose handler asks the windows for their pending writes and then
    // flushes the profile exactly once (with a timeout), see app/exit.rs.
    app.exit(0);
    Ok(())
}

/// A theme paint in a window reports the ground and appearance a new
/// window should open on, and an open Settings or Help window takes the
/// ground now.
#[tauri::command]
pub(crate) fn window_backdrop_set(
    app: AppHandle,
    background: Option<String>,
    appearance: Option<String>,
) -> Result<(), String> {
    set_backdrop(&app, background.as_deref(), appearance.as_deref())
}

/// The blur behind the window that asks, from Settings, Theme, Glass and
/// shade: 0 to 100 percent, 0 for none, while the desktop shows through.
/// On macOS a view of the window's own blurs what lies behind it, and on
/// Windows the system's acrylic does, with no choice of how far. Linux
/// leaves the blur to your desktop, so there it does nothing.
#[tauri::command]
pub(crate) fn window_glass_blur_set<R: tauri::Runtime>(window: tauri::WebviewWindow<R>, blur: u32) {
    #[cfg(target_os = "macos")]
    {
        let radius = crate::app::glass_blur::radius_for(blur);
        let Ok(ns_window) = window.ns_window() else {
            return;
        };
        // The pointer crosses to the main thread as a number, since a raw
        // pointer is not Send. The window outlives the call.
        let ns_window = ns_window as usize;
        let _ = window.run_on_main_thread(move || {
            crate::app::glass_blur::set(ns_window as *mut std::ffi::c_void, radius);
        });
    }
    #[cfg(windows)]
    {
        use tauri::window::{Effect, EffectsBuilder};
        let effects = (blur > 0).then(|| EffectsBuilder::new().effect(Effect::Acrylic).build());
        let _ = window.set_effects(effects);
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = (window, blur);
    }
}

/// A window answers the quit request once it has sent what it held.
#[tauri::command]
pub(crate) fn pending_writes_flushed<R: tauri::Runtime>(window: tauri::WebviewWindow<R>) {
    ANSWERS.answer(window.label());
}

/// Mirror the page's state in the menu. Sync, so it runs on the main
/// thread and the menu setters run inline.
#[tauri::command]
pub(crate) fn menu_set_state(app: AppHandle, state: MenuState) {
    #[cfg(target_os = "macos")]
    crate::app::menu::apply_state(&app, &state);
    #[cfg(not(target_os = "macos"))]
    let _ = (app, state);
}

/// Edit, then Copy, from the main window. `terminal` is true when the
/// page holds no text selection of its own, and then a selection in the
/// native grid that shows wins. Anything else copies the way the system
/// would, from the focused field or the page selection.
#[tauri::command]
pub(crate) fn menu_copy(app: AppHandle, terminal: bool) {
    #[cfg(target_os = "macos")]
    {
        let shown = crate::native::grid::shown();
        if terminal && crate::native::grid::selection_text(shown).is_some_and(|t| !t.is_empty()) {
            crate::native::surface::pointer::request_copy(shown);
        } else {
            let _ = app.run_on_main_thread(crate::app::menu::system_copy);
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, terminal);
}
