//! What a piece's own codes set, apart from the look the pieces before
//! it leave.

use super::tokens::{Code, ColorSpec, Style};

/// What a piece sets with its own codes, the ones right before its
/// content, as the renderer reads them for a change of a vital. A color
/// or dim the pieces before it leave does not count. The default color
/// and a reset are no color of its own.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct Own {
    /// A text color other than the default.
    pub(crate) fg: bool,
    pub(crate) dim: bool,
}

impl Own {
    /// What the piece sets after one more of its codes.
    pub(crate) fn take(&mut self, code: &Code) {
        match code {
            Code::Reset => *self = Own::default(),
            Code::Style(Style::Dim) => self.dim = true,
            Code::Style(Style::Off) => self.dim = false,
            Code::Fg(spec) => self.fg = *spec != ColorSpec::Default,
            _ => {}
        }
    }
}
