//! Turns Writing Tools off in every web view of Vosh on macOS.
//!
//! macOS offers Writing Tools beside text you select, through a button
//! that looks like Siri. In Vosh it showed in the wrong place. The prompt
//! editor types into a hidden field one pixel wide in its corner, so the
//! button sat there, and in the command line macOS misplaced it in the
//! frameless window. On macOS 27.0 the button also failed an assertion
//! that quit Vosh 0.99.7 on December 21, 2026 (see `appkit_guard.rs`). You
//! chose that day to turn it off.
//!
//! `WKWebViewConfiguration` holds the switch, `writingToolsBehavior`, and
//! `WebKit` reads it only as it creates a web view, which wry does before
//! Vosh can reach the configuration. `writing_tools.m` sets it to none in
//! `-[WKWebView initWithFrame:configuration:]`, so it covers every window.
//! Spell check is a separate service and stays on.

extern "C" {
    fn vosh_writing_tools_off();
}

/// Makes every web view Vosh creates from now on leave Writing Tools off.
/// Run once before Tauri creates a window. A second call does nothing.
#[allow(unsafe_code)]
pub(crate) fn turn_off() {
    // SAFETY: the function swaps one method implementation once, behind
    // dispatch_once, and reads it before it swaps it.
    unsafe { vosh_writing_tools_off() }
}

#[cfg(test)]
mod tests {
    use super::*;

    extern "C" {
        fn vosh_writing_tools_installed() -> i32;
        fn vosh_writing_tools_probe() -> std::ffi::c_long;
    }

    #[test]
    #[allow(unsafe_code)]
    fn every_web_view_turns_writing_tools_off_as_it_is_created() {
        turn_off();
        turn_off();
        // SAFETY: reads one method implementation.
        assert_eq!(unsafe { vosh_writing_tools_installed() }, 1);
    }

    #[test]
    #[allow(unsafe_code)]
    fn the_configuration_gets_writing_tools_none() {
        // SAFETY: builds a small object of its own and sets one value on it.
        assert_eq!(unsafe { vosh_writing_tools_probe() }, -1);
    }
}
