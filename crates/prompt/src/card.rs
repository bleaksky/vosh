//! What the prompt card on the page receives.
//!
//! - [`state`] reports each field's live state and source.
//! - [`describe`] says which value each piece of a design in the older
//!   codes reads, for the preview in Settings.
//! - [`report`] says what a capture compiles to, with the [`presets`] it
//!   offers to start from.
//! - [`presets`] holds the designs Vosh ships, its default among them.
//! - [`blocks`] draws a script block by block for the Blocks editor.
//! - [`candidates`] groups the candidates ring by shape and checks a
//!   capture against it and your scrollback.
//! - [`sentences`] says what a setting reads and shows, with the label
//!   each code and value goes by.

pub mod blocks;
pub mod candidates;
pub mod describe;
pub mod presets;
pub mod report;
pub mod sentences;
pub mod state;
