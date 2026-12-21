//! The blur behind the main window while your desktop shows through it,
//! from Settings, Theme, Glass and shade. The work is in `glass_blur.m`:
//! an `NSVisualEffectView` under every other view of the window.

use std::ffi::c_void;

extern "C" {
    fn vosh_glass_blur(ns_window: *mut c_void, radius: f64);
    #[cfg(test)]
    fn vosh_glass_blur_up() -> i32;
}

/// How far the blur reaches for `blur`, in points, 0 for none. Soft and
/// Strong are the 14 and 30 px the mockup blurs by.
pub(crate) fn radius_for(blur: &str) -> f64 {
    match blur {
        "soft" => 14.0,
        "strong" => 30.0,
        _ => 0.0,
    }
}

/// Put a blur `radius` points wide under `ns_window`, or take it away
/// with 0. Main thread only.
#[allow(unsafe_code)]
pub(crate) fn set(ns_window: *mut c_void, radius: f64) {
    if ns_window.is_null() {
        return;
    }
    // SAFETY: the caller hands over the live NSWindow of the main window
    // on the main thread, where AppKit wants every view change.
    unsafe { vosh_glass_blur(ns_window, radius) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn soft_and_strong_blur_as_far_as_the_mockup_and_anything_else_not_at_all() {
        assert_eq!(radius_for("soft"), 14.0);
        assert_eq!(radius_for("strong"), 30.0);
        assert_eq!(radius_for("none"), 0.0);
        assert_eq!(radius_for("fog"), 0.0);
    }

    #[test]
    #[allow(unsafe_code)]
    fn no_window_puts_no_blur_up() {
        set(std::ptr::null_mut(), 14.0);
        // SAFETY: reads a static the main thread owns, and no test puts
        // a blur up.
        assert_eq!(unsafe { vosh_glass_blur_up() }, 0);
    }
}
