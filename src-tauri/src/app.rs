//! The app frame. What the rest of the crate stands on, starting with
//! the state every command, window and session shares.

#[cfg(target_os = "macos")]
pub(crate) mod appkit_guard;
pub(crate) mod events;
pub(crate) mod exit;
#[cfg(target_os = "macos")]
pub(crate) mod glass_blur;
pub(crate) mod launch;
pub(crate) mod menu;
pub(crate) mod plugins;
pub(crate) mod screen_reader;
pub(crate) mod state;
pub(crate) mod system_fonts;
pub(crate) mod windows;
#[cfg(target_os = "macos")]
pub(crate) mod writing_tools;
