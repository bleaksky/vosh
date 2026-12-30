//! The looks no terminal has: a glow, a tint, round ends, a flash and a
//! gradient. The page draws them, for a pinned prompt and your vitals text,
//! so they ride in the text as SGR codes no terminal uses.
//!
//! `7717:flags:id:value` starts the look of a piece and `7717` ends it.
//! `flags` is a sum of the constants here. `id` tells one piece from the
//! next, so round ends and a gradient know where theirs starts and stops,
//! and is the same from one drawing to the next. `value` stands for the
//! value the piece draws, and a piece that flashes does as it changes.
//! After it come the colors, each `code:1:n` for one of the sixteen of the
//! theme, `5:n` for one of the palette, `2:r:g:b`, or `0` for the text of
//! the terminal: 7718 is where the gradient of the text runs to, 7719 that
//! of the background, and 7720 the color of a bar, whose cells draw in
//! more than one.
//!
//! An SGR reset does not end the look, since the game's own words can hold
//! one.

use std::fmt::Write as _;

use super::Color;

pub(super) const GLOW: u32 = 1;
pub(super) const STRONG: u32 = 2;
pub(super) const TINT: u32 = 4;
pub(super) const PILL: u32 = 8;
pub(super) const FLASH: u32 = 16;
/// The piece flashes as it appears too, as a change of a value does.
pub(super) const FRESH: u32 = 32;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(super) struct Fx {
    pub flags: u32,
    pub id: u32,
    pub value: u32,
    pub fg_to: Option<Color>,
    pub bg_to: Option<Color>,
    pub ink: Option<Color>,
}

impl Fx {
    /// The look of the cells a bar has not filled: no glow, and no gradient
    /// on their marks.
    pub(super) fn unlit(self) -> Self {
        Self {
            flags: self.flags & !(GLOW | STRONG),
            fg_to: None,
            ..self
        }
    }

    /// The parameters that start it.
    pub(super) fn params(self) -> String {
        if self == Self::default() {
            return "7717".to_string();
        }
        let mut out = format!("7717:{}:{}:{}", self.flags, self.id, self.value);
        for (code, color) in [(7718, self.fg_to), (7719, self.bg_to), (7720, self.ink)] {
            let _ = match color {
                None => Ok(()),
                Some(Color::Default) => write!(out, ";{code}:0"),
                Some(Color::Ansi(n)) => write!(out, ";{code}:1:{n}"),
                Some(Color::Index(n)) => write!(out, ";{code}:5:{n}"),
                Some(Color::Rgb(r, g, b)) => write!(out, ";{code}:2:{r}:{g}:{b}"),
            };
        }
        out
    }
}

/// A number for `text`, the same for the same text.
pub(super) fn sum(text: &str) -> u32 {
    // FNV-1a.
    text.bytes().fold(0x811c_9dc5, |sum, byte| {
        (sum ^ u32::from(byte)).wrapping_mul(0x0100_0193)
    })
}
