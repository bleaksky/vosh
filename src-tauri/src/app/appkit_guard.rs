//! Keeps an Objective-C exception that `AppKit` throws while it handles an
//! event from aborting Vosh on macOS.
//!
//! tao, the window library under Tauri, overrides `sendEvent:` on the
//! application and on its windows with `extern "C"` Rust functions that
//! call `AppKit`'s own `sendEvent:`. Rust cannot unwind through such a
//! function, so when `AppKit` throws while it handles an event, Rust aborts
//! in `core::panicking::panic_cannot_unwind`. A plain Cocoa app logs the
//! exception and goes on. On December 21, 2026 the Writing Tools button of
//! macOS 27.0 failed an assertion in `NSCampoLightweightUIController.m`
//! when the mouse entered it beside text you had selected in the prompt
//! editor, and Vosh 0.99.7 quit at once.
//!
//! `appkit_guard.m` wraps `AppKit`'s own `sendEvent:` on `NSApplication` and
//! on `NSWindow` in `@try`, so the exception stops in a C frame below
//! tao's and `AppKit` reports it as it reports any event exception. Rust
//! cannot catch it itself, because Vosh builds with `panic = "abort"`.

extern "C" {
    fn vosh_appkit_guard_install();
}

/// Wraps `AppKit`'s `sendEvent:` on the application and its windows. Run
/// once on the main thread before the event loop starts. A second call
/// does nothing.
#[allow(unsafe_code)]
pub(crate) fn install() {
    // SAFETY: the function swaps two method implementations once, behind
    // dispatch_once, and reads each before it swaps it.
    unsafe { vosh_appkit_guard_install() }
}

#[cfg(test)]
mod tests {
    use super::*;

    extern "C" {
        fn vosh_appkit_guard_installed() -> i32;
        fn vosh_appkit_guard_self_test() -> std::ffi::c_long;
    }

    #[test]
    #[allow(unsafe_code)]
    fn the_guard_wraps_send_event_on_the_application_and_its_windows() {
        install();
        install();
        // SAFETY: reads two method implementations.
        assert_eq!(unsafe { vosh_appkit_guard_installed() }, 1);
    }

    #[test]
    #[allow(unsafe_code)]
    fn an_exception_thrown_while_appkit_handles_an_event_stops_in_the_guard() {
        // The test throws NSInternalInconsistencyException from inside the
        // guarded call, as the Writing Tools button did. Without the guard
        // the exception would reach this Rust frame and abort the test run.
        // SAFETY: the call throws and catches inside C.
        assert_eq!(unsafe { vosh_appkit_guard_self_test() }, 1);
    }
}
