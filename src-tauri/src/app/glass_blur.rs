//! The blur behind the main window while your desktop shows through it,
//! from Settings, Theme, Glass and shade. The work is in `glass_blur.m`:
//! an `NSVisualEffectView` under every other view of the window.

use std::ffi::c_void;

extern "C" {
    fn vosh_glass_blur(ns_window: *mut c_void, radius: f64);
    #[cfg(test)]
    fn vosh_glass_blur_up() -> i32;
}

/// The radius at a blur of 100 percent, in points. macOS frosts and
/// saturates what it blurs, so a radius reads much stronger there than in
/// the mockup, which reached 30 px for Strong.
const MAX_RADIUS: f64 = 30.0;

/// How far the blur reaches at `percent`, 0 to 100, in points, 0 for
/// none. The default 20 percent is the 6 points that read soft on your
/// check on December 21.
pub(crate) fn radius_for(percent: u32) -> f64 {
    f64::from(percent.min(100)) / 100.0 * MAX_RADIUS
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
    fn the_blur_reaches_further_as_the_percent_climbs() {
        assert_eq!(radius_for(0), 0.0);
        assert_eq!(radius_for(20), 6.0);
        assert_eq!(radius_for(60), 18.0);
        assert_eq!(radius_for(100), 30.0);
        assert_eq!(radius_for(400), 30.0);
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
