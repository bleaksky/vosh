//! The blur behind the main window while your desktop shows through it,
//! from Settings, Theme, Glass and shade. The work is in `glass_blur.m`:
//! an `NSVisualEffectView` under every other view of the window.

use std::ffi::c_void;

extern "C" {
    fn vosh_glass_blur(ns_window: *mut c_void, radius: f64);
    #[cfg(test)]
    fn vosh_glass_blur_up() -> i32;
}

/// How far the blur reaches for `blur`, in points, 0 for none. The
/// mockup blurs by 14 and 30 px, but macOS also frosts and saturates what
/// it blurs, so the same radius reads much stronger there. Soft at 14 was
/// too strong in your check on December 21.
pub(crate) fn radius_for(blur: &str) -> f64 {
    match blur {
        "soft" => 6.0,
        "strong" => 18.0,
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
    fn soft_blurs_a_little_strong_more_and_anything_else_not_at_all() {
        assert_eq!(radius_for("soft"), 6.0);
        assert_eq!(radius_for("strong"), 18.0);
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
