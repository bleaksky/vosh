//! Regex trigger engine for Vosh.
//!
//! Triggers match against the plain text of a server line (ANSI escapes
//! stripped) and fire any of six actions: highlight, gag, replace, send,
//! route, or a Lua script. The store compiles regexes once on insert;
//! matching pays no parsing cost per line. Each pattern has a match mode,
//! Text, Starts with or Regex, and the store compiles Text and Starts
//! with into a regex too (see [`MatchMode`]).
//!
//! A trigger's target picks the lines it sees. `Line` takes each completed
//! line and `Prompt` the prompt text the game ends with GA or EOR. `Room`
//! takes the lines a room look lists after its exits, and `RoomTarget`
//! (Your target in Settings) the line of the one you target among them.
//!
//! The `readable` module keeps the colors triggers paint readable on the
//! theme's ground.

pub mod action;
pub mod color;
pub mod engine;
mod fill;
pub mod readable;
pub mod store;
pub mod tokens;

pub use action::{HighlightStyle, TriggerAction};
pub use color::{card_field, HexColor, MarkColor, NamedColor, CARD_TINT, ECHO_TINT};
#[cfg(any(test, feature = "testkit"))]
pub use engine::{matching, process, process_on_ground, process_scoped};
pub use engine::{
    matching_with, process_pass, LineMark, LineResult, MatchScope, Pass, TriggerAlert,
};
pub use store::{
    target_name_regex, MatchMode, Trigger, TriggerError, TriggerPattern, TriggerStore,
    TriggerTarget, TARGET_NAME_MIN,
};
