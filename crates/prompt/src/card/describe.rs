//! Which value each part of a design in the older codes reads, and which
//! names in it Vosh does not know.
//!
//! Settings rings the parts of its preview that stay blank from this,
//! so it never parses a design itself and a design never reads two ways.

use serde::Serialize;

use crate::design::{FieldRef, Format, PieceKind, Template, TokenKind, ValueRef};
use crate::values::format::Resolved;
use crate::values::{self, Values};

/// One piece of a design.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PieceView {
    /// Its index, as every span of a render names it.
    pub piece: usize,
    /// The field it shows, `hp` or `aff:sanctuary`, for a value. A max
    /// shows as its gauge's field.
    pub field: Option<String>,
    /// It takes cells, so a ring can go round it.
    pub shows: bool,
}

/// One token of a design.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TokenView {
    /// The piece it belongs to.
    pub piece: usize,
    /// Vosh has a value by the name it reads. An unknown name prints as
    /// written.
    pub known: bool,
}

/// What each piece and token of a design is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Described {
    pub pieces: Vec<PieceView>,
    pub tokens: Vec<TokenView>,
}

/// Describe `template`, with the names `values` knows.
pub fn describe(template: &Template, values: &dyn Values) -> Described {
    let pieces = template
        .pieces()
        .iter()
        .enumerate()
        .map(|(index, piece)| {
            let value = template.tokens()[piece.content.clone()]
                .iter()
                .find_map(|token| match &token.kind {
                    TokenKind::Value(value) => Some(value),
                    _ => None,
                });
            PieceView {
                piece: index,
                field: value.map(|value| shown(value).to_string()),
                shows: !matches!(
                    piece.kind,
                    PieceKind::Codes
                        | PieceKind::If
                        | PieceKind::IfNot
                        | PieceKind::End
                        | PieceKind::Nl
                        | PieceKind::Right
                ),
            }
        })
        .collect();
    Described {
        pieces,
        tokens: tokens(template, values),
    }
}

/// The field a value shows: `%{maxhp}` alone is Health.
fn shown(value: &ValueRef) -> FieldRef {
    let field = &value.field;
    if value.format == Format::Value && field.param.is_none() {
        if let Some(pair) = values::Pair::of(&field.name) {
            if field.name != pair.cur() && field.name != pair.pct() {
                return FieldRef::new(pair.cur());
            }
        }
    }
    field.clone()
}

/// Each token with the piece it belongs to.
fn tokens(template: &Template, values: &dyn Values) -> Vec<TokenView> {
    let mut owner = vec![0; template.tokens().len()];
    for (index, piece) in template.pieces().iter().enumerate() {
        for token in piece.codes.clone().chain(piece.content.clone()) {
            owner[token] = index;
        }
    }
    let known = |field: &FieldRef| !matches!(values.resolve(field), Resolved::Unknown);
    template
        .tokens()
        .iter()
        .zip(owner)
        .map(|(token, piece)| TokenView {
            piece,
            known: match &token.kind {
                TokenKind::Value(value) => known(&value.field),
                TokenKind::If(field) | TokenKind::IfNot(field) => known(field),
                TokenKind::Unknown => false,
                _ => true,
            },
        })
        .collect()
}
