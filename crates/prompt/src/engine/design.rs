//! The design the engine draws, compiled once for each table.

use std::collections::BTreeSet;

use crate::config::PromptConfig;
use crate::design::{FieldRef, Template, TokenKind};
use crate::render::{
    render, render_reading, render_script, render_script_reading, RenderOptions, Rendered,
};
use crate::script::{self, Script};
use crate::values::Values;

/// Your design: the script, or the old codes while the table has no script
/// that reads.
#[derive(Debug, Clone)]
pub enum Design {
    Codes(Template),
    Script(Script),
}

impl Default for Design {
    fn default() -> Self {
        Self::Codes(Template::parse(""))
    }
}

impl Design {
    /// The design of a table.
    pub(super) fn of(config: &PromptConfig) -> Self {
        Self::read(config.script.as_deref(), &config.template)
    }

    /// Read a design. A script that does not read, as after a hand edit of
    /// the file, gives way to `template`, the old codes kept beside it.
    pub fn read(script: Option<&str>, template: &str) -> Self {
        // A plugin that sets a value can load after the profile, so the
        // engine takes a name it does not know. It draws as written until
        // the value comes.
        script
            .and_then(|source| script::read(source, &|_| true).ok())
            .map_or_else(|| Self::Codes(Template::parse(template)), Self::Script)
    }

    /// It draws nothing, whatever the values.
    pub fn is_empty(&self) -> bool {
        match self {
            Self::Codes(template) => template.is_empty(),
            Self::Script(script) => script.is_empty(),
        }
    }

    /// Every field it reads.
    pub fn reads(&self) -> BTreeSet<FieldRef> {
        match self {
            Self::Codes(template) => template.reads(),
            Self::Script(script) => script.reads(),
        }
    }

    /// The most line breaks it can draw.
    pub(super) fn breaks(&self) -> usize {
        match self {
            Self::Codes(template) => template
                .tokens()
                .iter()
                .filter(|t| t.kind == TokenKind::Nl)
                .count(),
            Self::Script(script) => script.breaks(),
        }
    }

    /// It pushes part of a row to the right edge.
    pub(super) fn pushes_right(&self) -> bool {
        match self {
            Self::Codes(template) => template.tokens().iter().any(|t| t.kind == TokenKind::Right),
            Self::Script(script) => script.pushes_right(),
        }
    }

    pub fn render(&self, values: &dyn Values, options: RenderOptions) -> Rendered {
        match self {
            Self::Codes(template) => render(template, values, options),
            Self::Script(script) => render_script(script, values, options),
        }
    }

    /// Draw it, and say for each row whether it reads a field `asks` holds
    /// true for.
    pub(crate) fn render_reading(
        &self,
        values: &dyn Values,
        options: RenderOptions,
        asks: &dyn Fn(&FieldRef) -> bool,
    ) -> (Rendered, Vec<bool>) {
        match self {
            Self::Codes(template) => render_reading(template, values, options, asks),
            Self::Script(script) => render_script_reading(script, values, options, asks),
        }
    }
}
