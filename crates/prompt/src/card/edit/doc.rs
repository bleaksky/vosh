//! The design as pieces while an edit runs. [`Doc`] runs each op on
//! them, gives every other piece the look it had, and writes them back
//! as template text.

use super::{
    color_spec, content_for, error, gauge_of, kind_of, parse_field, style_of, ColorChoice,
    EditError, EditOp, FormatChoice, FormatName, Spot, When, BAR_STEPS,
};
use crate::design::{
    bg, code, color, fg, restore, runs_on, transition, underline_color, write_token, BarColor,
    Code, ColorSpec, FieldRef, Format, Item, Layer, Look, Own, PieceKind, Scale, Style, Template,
    TokenKind, ValueRef,
};
use crate::values::Kind;

/// A piece of the design being edited.
#[derive(Debug, Clone)]
pub(crate) struct Piece {
    /// Which piece this is, however the pieces move.
    pub(super) uid: usize,
    /// The piece of the template before the edit, None for a new one.
    origin: Option<usize>,
    pub(crate) kind: PieceKind,
    codes: Vec<Item>,
    content: Vec<Item>,
}

impl Piece {
    fn marker(&self) -> bool {
        matches!(
            self.kind,
            PieceKind::If | PieceKind::IfNot | PieceKind::End | PieceKind::Nl | PieceKind::Right
        )
    }

    /// The piece takes cells, or would with a value: not a marker and
    /// not codes alone.
    pub(crate) fn shows(&self) -> bool {
        !self.marker() && self.kind != PieceKind::Codes
    }

    /// The first value the piece reads.
    pub(crate) fn value(&self) -> Option<&ValueRef> {
        self.content.iter().find_map(|item| match &item.kind {
            TokenKind::Value(value) => Some(value),
            _ => None,
        })
    }

    /// The piece is a change of a vital, such as `%hp_change`.
    fn change(&self) -> bool {
        self.kind == PieceKind::Value
            && self.value().is_some_and(|value| {
                matches!(
                    value.format,
                    Format::Value | Format::Zero | Format::PlusMinus
                ) && kind_of(&value.field) == Some(Kind::Change)
            })
    }

    /// The piece is a change of a vital that draws in its sign color,
    /// green for a gain and red for a loss, since its own codes set no
    /// text color. A color or dim it takes from the pieces before it does
    /// not apply then, and a restore written onto it would read as its
    /// own.
    fn sign_colored(&self) -> bool {
        self.change() && !Own::of(&self.codes).fg
    }

    /// The look the piece draws in, from `at`, its look at its first
    /// cell. A change in its sign color has no text color and is dim
    /// only when its own codes dim it, as the renderer draws it.
    pub(crate) fn shown(&self, at: &Look) -> Look {
        let mut look = at.clone();
        if self.sign_colored() {
            look.fg = None;
            look.dim = Own::of(&self.codes).dim;
        }
        look
    }

    /// The condition a marker starts, `%{if:x}` or `%{ifnot:x}`.
    pub(crate) fn cond(&self) -> Option<Cond> {
        match self.content.first().map(|item| &item.kind) {
            Some(TokenKind::If(f)) => Some((PieceKind::If, f.clone())),
            Some(TokenKind::IfNot(f)) => Some((PieceKind::IfNot, f.clone())),
            _ => None,
        }
    }

    /// The text has nothing in it but spaces, so a text color does not
    /// show on it.
    fn blank(&self) -> bool {
        self.kind == PieceKind::Text
            && self.content.iter().all(|item| match &item.kind {
                TokenKind::Text(text) => text.trim().is_empty(),
                _ => false,
            })
    }

    /// What a text piece prints, `%%` as one `%`.
    fn literal(&self) -> String {
        let mut out = String::new();
        for item in &self.content {
            match &item.kind {
                TokenKind::Text(text) => out.push_str(text),
                TokenKind::Percent => out.push('%'),
                _ => {}
            }
        }
        out
    }

    /// The field of a fight condition, and whether it is `%{if:fight}`.
    pub(crate) fn fight(&self) -> Option<PieceKind> {
        match self.content.first().map(|item| &item.kind) {
            Some(TokenKind::If(f) | TokenKind::IfNot(f))
                if f.name == "fight" && f.param.is_none() =>
            {
                Some(self.kind)
            }
            _ => None,
        }
    }
}

/// A condition: `%{if:x}` with [`PieceKind::If`], `%{ifnot:x}` with
/// [`PieceKind::IfNot`].
pub(crate) type Cond = (PieceKind, FieldRef);

/// What the card follows after an op.
pub(super) enum Follow {
    /// The piece the op named, or the one it added.
    Target,
    /// The first and last piece of what an op on several pieces acted
    /// on, by uid, or none.
    Span(Option<(usize, usize)>),
}

/// What an op did: the pieces whose look it changed on purpose, which
/// keep their new look, by uid, and what the card follows.
pub(super) struct Ran {
    pub(super) edited: Vec<usize>,
    pub(super) follow: Follow,
}

impl Ran {
    fn none() -> Self {
        Self {
            edited: Vec::new(),
            follow: Follow::Target,
        }
    }

    fn look(uid: usize) -> Self {
        Self {
            edited: vec![uid],
            follow: Follow::Target,
        }
    }

    fn span(span: Option<(usize, usize)>) -> Self {
        Self {
            edited: Vec::new(),
            follow: Follow::Span(span),
        }
    }
}

/// The looks of the pieces before the edit, by origin.
pub(super) struct Looks {
    /// The look before each piece's codes.
    before: Vec<Look>,
    /// The look at each piece's first cell.
    at: Vec<Look>,
}

pub(crate) struct Doc {
    pub(crate) pieces: Vec<Piece>,
    pub(super) next_uid: usize,
}

impl Doc {
    pub(crate) fn of(template: &Template) -> Self {
        let item = |index: usize| Item {
            kind: template.tokens()[index].kind.clone(),
            text: Some(template.token_text(index).to_string()),
        };
        let pieces: Vec<Piece> = template
            .pieces()
            .iter()
            .enumerate()
            .map(|(index, piece)| Piece {
                uid: index,
                origin: Some(index),
                kind: piece.kind,
                codes: piece.codes.clone().map(item).collect(),
                content: piece.content.clone().map(item).collect(),
            })
            .collect();
        let next_uid = pieces.len();
        Self { pieces, next_uid }
    }

    fn new_piece(&mut self, kind: PieceKind, codes: Vec<Item>, content: Vec<Item>) -> Piece {
        let uid = self.next_uid;
        self.next_uid += 1;
        Piece {
            uid,
            origin: None,
            kind,
            codes,
            content,
        }
    }

    fn marker_piece(&mut self, kind: TokenKind) -> Piece {
        let piece_kind = match kind {
            TokenKind::If(_) => PieceKind::If,
            TokenKind::IfNot(_) => PieceKind::IfNot,
            TokenKind::End => PieceKind::End,
            TokenKind::Right => PieceKind::Right,
            _ => PieceKind::Nl,
        };
        self.new_piece(piece_kind, Vec::new(), vec![Item::new(kind)])
    }

    /// The look before each piece and at its first cell, every condition
    /// holding.
    pub(crate) fn walk(&self) -> (Vec<Look>, Vec<Look>) {
        let mut state = Look::default();
        let mut before = Vec::with_capacity(self.pieces.len());
        let mut at = Vec::with_capacity(self.pieces.len());
        for piece in &self.pieces {
            before.push(state.clone());
            state = state.after(&piece.codes);
            at.push(state.clone());
        }
        (before, at)
    }

    pub(super) fn looks(&self) -> Looks {
        let (before, at) = self.walk();
        Looks { before, at }
    }

    fn piece(&self, index: usize) -> Result<&Piece, EditError> {
        match self.pieces.get(index) {
            Some(piece) => Ok(piece),
            None => error("That part is no longer in your design."),
        }
    }

    fn check_at(&self, at: usize) -> Result<(), EditError> {
        if at > self.pieces.len() {
            return error("That place is no longer in your design.");
        }
        Ok(())
    }

    /// Run `op`.
    pub(super) fn run(
        &mut self,
        op: &EditOp,
        known: &dyn Fn(&FieldRef) -> bool,
    ) -> Result<Ran, EditError> {
        match op {
            EditOp::SetFormat { piece, format } => {
                self.set_format(*piece, format)?;
                Ok(Ran::none())
            }
            EditOp::SetColor {
                piece,
                color,
                background,
                underline,
            } => {
                let layer = layer_of(*background, *underline)?;
                self.set_color(*piece, color, layer).map(Ran::look)
            }
            EditOp::SetStyle { piece, style, on } => {
                self.set_style(*piece, style_of(*style), *on).map(Ran::look)
            }
            EditOp::SetWhen { piece, when } => {
                self.set_when(*piece, *when, None, known)?;
                Ok(Ran::none())
            }
            EditOp::SetText { piece, text } => {
                let found = self.piece(*piece)?;
                if found.kind != PieceKind::Text {
                    return error("Only text can change its words.");
                }
                if text.is_empty() {
                    self.pieces.remove(*piece);
                } else {
                    self.pieces[*piece].content = vec![Item::text(text)];
                }
                Ok(Ran::none())
            }
            EditOp::Remove { piece } => {
                self.remove(*piece)?;
                Ok(Ran::none())
            }
            EditOp::InsertField { at, field, format } => {
                self.check_at(*at)?;
                let field = parse_field(field)?;
                if !known(&field) {
                    return error("Vosh does not know that value.");
                }
                let choice = format
                    .clone()
                    .unwrap_or_else(|| FormatChoice::of(FormatName::Value));
                let (kind, content) = content_for(&field, &choice, None)?;
                let piece = self.new_piece(kind, Vec::new(), content);
                self.pieces.insert(*at, piece);
                Ok(Ran::none())
            }
            EditOp::InsertText { at, text } => {
                self.check_at(*at)?;
                if !text.is_empty() {
                    let piece = self.new_piece(PieceKind::Text, Vec::new(), vec![Item::text(text)]);
                    self.pieces.insert(*at, piece);
                }
                Ok(Ran::none())
            }
            EditOp::InsertNl { at } => {
                self.check_at(*at)?;
                let piece = self.marker_piece(TokenKind::Nl);
                self.pieces.insert(*at, piece);
                Ok(Ran::none())
            }
            EditOp::InsertRight { at } => {
                self.check_at(*at)?;
                let piece = self.marker_piece(TokenKind::Right);
                self.pieces.insert(*at, piece);
                Ok(Ran::none())
            }
            EditOp::Move { piece, to } => {
                self.piece(*piece)?;
                self.check_at(*to)?;
                if *to == *piece || *to == *piece + 1 {
                    return Ok(Ran::none());
                }
                let moved = self.pieces.remove(*piece);
                let at = if *to > *piece { *to - 1 } else { *to };
                self.pieces.insert(at, moved);
                Ok(Ran::none())
            }
            EditOp::SetWhenAll {
                from,
                to,
                when,
                field,
            } => self.set_when_all(*from, *to, *when, field.as_deref(), known),
            EditOp::SetColorAll {
                from,
                to,
                color,
                background,
                underline,
            } => {
                let layer = layer_of(*background, *underline)?;
                if from == to {
                    return self.set_color(*from, color, layer).map(Ran::look);
                }
                self.set_color_all(*from, *to, color, layer)
            }
            EditOp::RemoveAll { from, to } => {
                self.check_span(*from, *to)?;
                self.pieces.drain(*from..=*to);
                Ok(Ran::none())
            }
            EditOp::MoveAll { from, to, dest } => {
                self.check_span(*from, *to)?;
                self.check_at(*dest)?;
                let span = (self.pieces[*from].uid, self.pieces[*to].uid);
                if *dest >= *from && *dest <= *to + 1 {
                    if *dest == *from || *dest == *to + 1 {
                        return Ok(Ran::span(Some(span)));
                    }
                    return error("A part cannot move into itself.");
                }
                let moved: Vec<Piece> = self.pieces.drain(*from..=*to).collect();
                let at = if *dest > *to {
                    *dest - moved.len()
                } else {
                    *dest
                };
                self.pieces.splice(at..at, moved);
                Ok(Ran::span(Some(span)))
            }
            EditOp::Cut { from, to } => {
                self.cut(*from, *to)?;
                Ok(Ran::none())
            }
            EditOp::SetStyleAll {
                from,
                to,
                style,
                on,
            } => {
                if *from > *to || *to >= self.pieces.len() {
                    return error("That part is no longer in your design.");
                }
                let mut edited = Vec::new();
                for index in *from..=*to {
                    if self.pieces[index].shows() {
                        edited.push(self.set_style(index, style_of(*style), *on)?);
                    }
                }
                if edited.is_empty() {
                    return error("Only a part that shows can take a style.");
                }
                let span = (self.pieces[*from].uid, self.pieces[*to].uid);
                Ok(Ran {
                    edited,
                    follow: Follow::Span(Some(span)),
                })
            }
            EditOp::Paste { at, template } => {
                self.check_at(*at)?;
                self.paste(*at, template);
                Ok(Ran::span(None))
            }
            EditOp::Batch { split, ops } => {
                let mut spots = split.clone();
                spots.sort_unstable();
                spots.dedup();
                for spot in spots.into_iter().rev() {
                    self.split(spot)?;
                }
                let mut edited = Vec::new();
                for op in ops {
                    if matches!(op, EditOp::Batch { .. }) {
                        return error("A batch cannot hold a batch.");
                    }
                    edited.extend(self.run(op, known)?.edited);
                }
                Ok(Ran {
                    edited,
                    follow: Follow::Span(None),
                })
            }
        }
    }

    /// Split the text piece at `spot` in two, so the place between them
    /// is a place between pieces. A spot at either end of a piece needs
    /// no split. The second half keeps the look of the first.
    fn split(&mut self, spot: Spot) -> Result<(), EditError> {
        if spot.offset == 0 && spot.piece <= self.pieces.len() {
            return Ok(());
        }
        let found = self.piece(spot.piece)?;
        if found.kind != PieceKind::Text {
            return error("Only text can split.");
        }
        let text = found.literal();
        let count = text.chars().count();
        if spot.offset > count {
            return error("That place is no longer in your design.");
        }
        if spot.offset == count {
            return Ok(());
        }
        let cut = text
            .char_indices()
            .nth(spot.offset)
            .map_or(text.len(), |(at, _)| at);
        let (left, right) = text.split_at(cut);
        let origin = found.origin;
        self.pieces[spot.piece].content = vec![Item::text(left)];
        let mut second = self.new_piece(PieceKind::Text, Vec::new(), vec![Item::text(right)]);
        second.origin = origin;
        self.pieces.insert(spot.piece + 1, second);
        Ok(())
    }

    /// `Cut`: pieces `from` to `to` go, with the other half of every
    /// condition among them, then every group left with nothing in it.
    fn cut(&mut self, from: usize, to: usize) -> Result<(), EditError> {
        if from > to || to >= self.pieces.len() {
            return error("That part is no longer in your design.");
        }
        let len = self.pieces.len();
        let inside = |i: usize| from <= i && i <= to;
        let mut gone: Vec<usize> = self.pieces[from..=to].iter().map(|p| p.uid).collect();
        for (open, close) in self.sections() {
            if inside(open) && close < len {
                gone.push(self.pieces[close].uid);
            }
            if close < len && inside(close) {
                gone.push(self.pieces[open].uid);
            }
        }
        self.pieces.retain(|p| !gone.contains(&p.uid));
        // A group with nothing in it but codes draws nothing, so it goes.
        while let Some((open, close)) = self.sections().into_iter().find(|(open, close)| {
            self.pieces[open + 1..*close]
                .iter()
                .all(|p| p.kind == PieceKind::Codes)
        }) {
            if close < self.pieces.len() {
                self.pieces.remove(close);
            }
            self.pieces.remove(open);
        }
        Ok(())
    }

    /// `Paste`: the pieces of `template` before piece `at`, each new.
    /// A condition with no end and an end with no condition stay out, so
    /// the groups of the design keep their shape.
    fn paste(&mut self, at: usize, template: &str) {
        let parsed = Template::parse(template);
        let mut doc = Doc::of(&parsed);
        let len = doc.pieces.len();
        let kept: Vec<usize> = doc
            .sections()
            .into_iter()
            .filter(|(_, close)| *close < len)
            .flat_map(|(open, close)| [open, close])
            .collect();
        let mut pieces = Vec::with_capacity(len);
        for (index, piece) in std::mem::take(&mut doc.pieces).into_iter().enumerate() {
            let marker = matches!(
                piece.kind,
                PieceKind::If | PieceKind::IfNot | PieceKind::End
            );
            if marker && !kept.contains(&index) {
                continue;
            }
            let mut new = self.new_piece(piece.kind, piece.codes, piece.content);
            new.origin = None;
            pieces.push(new);
        }
        self.pieces.splice(at..at, pieces);
    }

    /// Pieces `from` to `to` hold whole groups: every condition among them
    /// has its end among them, and every end its condition.
    fn check_span(&self, from: usize, to: usize) -> Result<(), EditError> {
        if from > to || to >= self.pieces.len() {
            return error("That part is no longer in your design.");
        }
        let inside = |i: usize| from <= i && i <= to;
        for (open, close) in self.sections() {
            let ends = close < self.pieces.len();
            if inside(open) != (ends && inside(close)) {
                return error("Pick whole groups to change several parts at once.");
            }
        }
        Ok(())
    }

    /// The condition of the marker at `index`.
    fn cond_of(&self, index: usize) -> Option<Cond> {
        self.pieces.get(index).and_then(Piece::cond)
    }

    /// Make the marker at `open` start `cond`, in place.
    fn set_cond(&mut self, open: usize, (kind, field): Cond) {
        let piece = &mut self.pieces[open];
        piece.kind = kind;
        piece.content = vec![Item::new(if kind == PieceKind::If {
            TokenKind::If(field)
        } else {
            TokenKind::IfNot(field)
        })];
    }

    /// The condition When names, with the field Has and Empty wait on:
    /// `field` when given, else the first value among `from` to `to`.
    fn want(
        &self,
        when: When,
        field: Option<&str>,
        from: usize,
        to: usize,
        known: &dyn Fn(&FieldRef) -> bool,
    ) -> Result<Option<Cond>, EditError> {
        let kind = match when {
            When::Always => return Ok(None),
            When::Fight => return Ok(Some((PieceKind::If, FieldRef::new("fight")))),
            When::NotFight => return Ok(Some((PieceKind::IfNot, FieldRef::new("fight")))),
            When::Has => PieceKind::If,
            When::Empty => PieceKind::IfNot,
        };
        let field = match field {
            Some(name) => {
                let field = parse_field(name)?;
                if !known(&field) {
                    return error("Vosh does not know that value.");
                }
                field
            }
            None => match self.pieces[from..=to].iter().find_map(Piece::value) {
                Some(value) => value.field.clone(),
                None => return error("Has a value needs a value among the parts."),
            },
        };
        Ok(Some((kind, field)))
    }

    /// The section piece `index` sits in alone, with nothing else in it
    /// but codes, which is when the piece shows.
    pub(crate) fn own(&self, index: usize) -> Option<(usize, usize)> {
        self.around(index).first().copied().filter(|(open, close)| {
            let end = (*close).min(self.pieces.len());
            (open + 1..end).all(|i| i == index || self.pieces[i].kind == PieceKind::Codes)
        })
    }

    /// The innermost group piece `index` sits in with other parts.
    pub(crate) fn group(&self, index: usize) -> Option<(usize, usize)> {
        let own = self.own(index);
        self.around(index)
            .into_iter()
            .find(|section| Some(*section) != own)
    }

    /// `SetWhenAll`: a group's condition changes or goes, or the pieces
    /// become a group.
    fn set_when_all(
        &mut self,
        from: usize,
        to: usize,
        when: When,
        field: Option<&str>,
        known: &dyn Fn(&FieldRef) -> bool,
    ) -> Result<Ran, EditError> {
        self.check_span(from, to)?;
        if from == to {
            let uid = self.pieces[from].uid;
            self.set_when(from, when, field, known)?;
            return Ok(Ran::span(Some((uid, uid))));
        }
        let want = self.want(when, field, from, to, known)?;
        let group = self.cond_of(from).is_some() && self.section_at(from).map(|s| s.1) == Some(to);
        if group {
            let Some(cond) = want else {
                // Always takes the group apart and keeps its parts.
                let span =
                    (from + 1 < to).then(|| (self.pieces[from + 1].uid, self.pieces[to - 1].uid));
                self.pieces.remove(to);
                self.pieces.remove(from);
                return Ok(Ran::span(span));
            };
            let span = Some((self.pieces[from].uid, self.pieces[to].uid));
            if self.cond_of(from).as_ref() != Some(&cond) {
                self.set_cond(from, cond);
            }
            return Ok(Ran::span(span));
        }
        let Some(cond) = want else {
            let span = Some((self.pieces[from].uid, self.pieces[to].uid));
            return Ok(Ran::span(span));
        };
        let start = self.marker_for(cond);
        let end = self.marker_piece(TokenKind::End);
        let span = Some((start.uid, end.uid));
        let touched = vec![start.uid];
        self.pieces.insert(to + 1, end);
        self.pieces.insert(from, start);
        self.neutralize(&touched);
        Ok(Ran::span(span))
    }

    /// A marker that starts `cond`.
    fn marker_for(&mut self, (kind, field): Cond) -> Piece {
        self.marker_piece(if kind == PieceKind::If {
            TokenKind::If(field)
        } else {
            TokenKind::IfNot(field)
        })
    }

    /// `SetColorAll`: one color for pieces `from` to `to`. Each piece's own
    /// codes for the layer go, then each piece that does not already draw
    /// in the color takes it, so a reset among them does not win. Text of
    /// spaces alone keeps its text color, which does not show, and a bar
    /// and a change in its sign color keep theirs. A group inside ends as
    /// it starts again.
    fn set_color_all(
        &mut self,
        from: usize,
        to: usize,
        choice: &ColorChoice,
        layer: Layer,
    ) -> Result<Ran, EditError> {
        self.check_span(from, to)?;
        if !self.pieces[from..=to].iter().any(Piece::shows) {
            return error("Only a part that shows can take a color.");
        }
        let spec = color_spec(choice, None)?;
        let want = color(&spec);
        let keeps = |piece: &Piece| {
            piece.sign_colored()
                || (layer == Layer::Fg
                    && matches!(piece.value().map(|v| &v.format), Some(Format::Bar { .. })))
        };
        for piece in &mut self.pieces[from..=to] {
            if keeps(piece) {
                continue;
            }
            piece.codes.retain(|item| {
                !matches!(
                    (&item.kind, layer),
                    (TokenKind::Code(Code::Fg(_)), Layer::Fg)
                        | (TokenKind::Code(Code::Bg(_)), Layer::Bg)
                        | (TokenKind::Code(Code::UnderlineColor(_)), Layer::Underline)
                )
            });
        }
        for index in from..=to {
            let piece = &self.pieces[index];
            if !piece.shows() || keeps(piece) || (layer == Layer::Fg && piece.blank()) {
                continue;
            }
            let (_, at) = self.walk();
            let now = match layer {
                Layer::Fg => &at[index].fg,
                Layer::Bg => &at[index].bg,
                Layer::Underline => &at[index].underline_color,
            };
            if *now != want {
                self.pieces[index].codes.push(match layer {
                    Layer::Fg => fg(want.as_ref()),
                    Layer::Bg => bg(want.as_ref()),
                    Layer::Underline => underline_color(want.as_ref()),
                });
            }
        }
        let first = self.pieces[from].uid;
        let last = self.pieces[to].uid;
        let inner: Vec<usize> = self
            .sections()
            .into_iter()
            .filter(|(open, close)| *open > from && *close < to)
            .map(|(open, _)| self.pieces[open].uid)
            .collect();
        self.neutralize(&inner);
        // Every piece among them keeps its new look but an end the span
        // stops on, which puts back the look after the group.
        let mut edited = Vec::new();
        let mut inside = false;
        for piece in &self.pieces {
            if piece.uid == first {
                inside = true;
            }
            if inside && !(piece.uid == last && piece.kind == PieceKind::End) {
                edited.push(piece.uid);
            }
            if piece.uid == last {
                break;
            }
        }
        Ok(Ran {
            edited,
            follow: Follow::Span(Some((first, last))),
        })
    }

    fn set_format(&mut self, index: usize, choice: &FormatChoice) -> Result<(), EditError> {
        let piece = self.piece(index)?;
        let Some(value) = piece.value().cloned() else {
            return error("Only a value can change how it shows.");
        };
        if !matches!(
            piece.kind,
            PieceKind::Value | PieceKind::CurMax | PieceKind::Percent
        ) {
            return error("Only a value can change how it shows.");
        }
        let (field, _) = gauge_of(&value);
        let (kind, content) = content_for(&field, choice, Some(&value.format))?;
        let piece = &mut self.pieces[index];
        piece.kind = kind;
        piece.content = content;
        Ok(())
    }

    fn set_color(
        &mut self,
        index: usize,
        choice: &ColorChoice,
        layer: Layer,
    ) -> Result<usize, EditError> {
        let piece = self.piece(index)?;
        if !piece.shows() {
            return error("Only a part that shows can take a color.");
        }
        let own = piece.value().map(|v| v.field.clone());
        let spec = color_spec(choice, own.as_ref())?;
        let uid = piece.uid;
        // A bar draws its cells in its own color.
        if layer == Layer::Fg {
            if let [Item {
                kind:
                    TokenKind::Value(ValueRef {
                        field,
                        format: Format::Bar { width, style, .. },
                    }),
                ..
            }] = piece.content.as_slice()
            {
                let color = match &spec {
                    ColorSpec::ByValue {
                        field: f,
                        scale: Scale::Thirds,
                    } if Some(f) == own.as_ref() => BarColor::Auto,
                    ColorSpec::ByValue {
                        scale: Scale::Game, ..
                    } => {
                        return error("A bar cannot take the game's colors for health.");
                    }
                    ColorSpec::ByValue {
                        scale: Scale::Steps,
                        ..
                    } => return error(BAR_STEPS),
                    other => BarColor::Color(other.clone()),
                };
                let value = ValueRef {
                    field: field.clone(),
                    format: Format::Bar {
                        width: *width,
                        color,
                        style: *style,
                    },
                };
                self.pieces[index].content = vec![Item::new(TokenKind::Value(value))];
                return Ok(uid);
            }
        }
        let (before, _) = self.walk();
        let state = &before[index];
        let piece = &mut self.pieces[index];
        piece.codes.retain(|item| {
            !matches!(
                (&item.kind, layer),
                (TokenKind::Code(Code::Fg(_)), Layer::Fg)
                    | (TokenKind::Code(Code::Bg(_)), Layer::Bg)
                    | (TokenKind::Code(Code::UnderlineColor(_)), Layer::Underline)
            )
        });
        let now = state.after(&piece.codes);
        let want = color(&spec);
        let current = match layer {
            // With no text color of its own left, a change draws its
            // sign color, whatever color comes before it.
            Layer::Fg if piece.change() => None,
            Layer::Fg => now.fg,
            Layer::Bg => now.bg,
            Layer::Underline => now.underline_color,
        };
        if current != want {
            piece.codes.push(match layer {
                Layer::Fg => fg(want.as_ref()),
                Layer::Bg => bg(want.as_ref()),
                Layer::Underline => underline_color(want.as_ref()),
            });
        }
        Ok(uid)
    }

    fn set_style(&mut self, index: usize, style: Style, on: bool) -> Result<usize, EditError> {
        let piece = self.piece(index)?;
        if !piece.shows() {
            return error("Only a part that shows can take a style.");
        }
        let uid = piece.uid;
        let (before, at) = self.walk();
        let state = before[index].clone();
        let mut target = at[index].clone();
        let shown = piece.shown(&target);
        let underline = matches!(style, Style::Underline(_));
        // Off is off for an underline of any kind.
        let has = if underline && !on {
            shown.underline.is_some()
        } else {
            shown.style(style)
        };
        if has == on {
            return Ok(uid);
        }
        // A change in its sign color is dim only by its own codes.
        if style == Style::Dim && piece.sign_colored() {
            let piece = &mut self.pieces[index];
            if on {
                piece.codes.push(code(Code::Style(style)));
            } else {
                piece
                    .codes
                    .retain(|item| item.kind != TokenKind::Code(Code::Style(style)));
            }
            return Ok(uid);
        }
        target.set_style(style, on);
        let piece = &mut self.pieces[index];
        if on && !underline {
            piece.codes.push(code(Code::Style(style)));
            return Ok(uid);
        }
        // The piece's own underline codes go, so one kind never stacks on
        // another, and what the piece inherits is put right below.
        piece.codes.retain(|item| match &item.kind {
            TokenKind::Code(Code::Style(Style::Underline(_))) => !underline,
            kind => *kind != TokenKind::Code(Code::Style(style)),
        });
        let now = state.after(&piece.codes);
        if now != target {
            piece.codes.extend(transition(&now, &target));
        }
        Ok(uid)
    }

    /// Take out piece `index`, with the other half of a condition.
    fn remove(&mut self, index: usize) -> Result<(), EditError> {
        let piece = self.piece(index)?;
        match piece.kind {
            PieceKind::If | PieceKind::IfNot => {
                let close = self.section_at(index).map(|(_, close)| close);
                if let Some(close) = close.filter(|c| *c < self.pieces.len()) {
                    self.pieces.remove(close);
                }
                self.pieces.remove(index);
            }
            PieceKind::End => {
                let open = self
                    .sections()
                    .into_iter()
                    .find(|(_, close)| *close == index)
                    .map(|(open, _)| open);
                self.pieces.remove(index);
                if let Some(open) = open {
                    self.pieces.remove(open);
                }
            }
            _ => {
                self.pieces.remove(index);
            }
        }
        Ok(())
    }

    /// Every condition and its end, as piece indexes. A condition with no
    /// end runs to the end of the design, as the renderer draws it, and
    /// its end is the number of pieces.
    pub(crate) fn sections(&self) -> Vec<(usize, usize)> {
        let mut open = Vec::new();
        let mut out = Vec::new();
        for (index, piece) in self.pieces.iter().enumerate() {
            match piece.kind {
                PieceKind::If | PieceKind::IfNot => open.push(index),
                PieceKind::End => {
                    if let Some(start) = open.pop() {
                        out.push((start, index));
                    }
                }
                _ => {}
            }
        }
        for start in open {
            out.push((start, self.pieces.len()));
        }
        out.sort_unstable();
        out
    }

    /// The section a condition at `open` starts.
    fn section_at(&self, open: usize) -> Option<(usize, usize)> {
        self.sections().into_iter().find(|(o, _)| *o == open)
    }

    /// The sections around piece `index`, innermost first.
    pub(crate) fn around(&self, index: usize) -> Vec<(usize, usize)> {
        let mut found: Vec<(usize, usize)> = self
            .sections()
            .into_iter()
            .filter(|(open, close)| *open < index && index < *close)
            .collect();
        found.sort_unstable_by_key(|s| std::cmp::Reverse(s.0));
        found
    }

    /// When for one piece. A piece alone in a condition changes that
    /// condition, or with Always comes out of it. A piece in a fight
    /// group with other parts comes out of it, splitting it, as When
    /// always did there. Any other piece goes into a condition of its
    /// own. Has a value waits on `field`, or on the piece's own value.
    fn set_when(
        &mut self,
        index: usize,
        when: When,
        field: Option<&str>,
        known: &dyn Fn(&FieldRef) -> bool,
    ) -> Result<(), EditError> {
        // A line break shows nothing, but it starts a row only when it
        // draws, so it takes When as a part that shows does. So does
        // a push to the right edge.
        let piece = self.piece(index)?;
        if !piece.shows() && !matches!(piece.kind, PieceKind::Nl | PieceKind::Right) {
            return error("Only a part that shows can change when it shows.");
        }
        if matches!(when, When::Has | When::Empty) && field.is_none() && piece.value().is_none() {
            return error("Only a value can show while it has one.");
        }
        let want = self.want(when, field, index, index, known)?;
        let mut touched = Vec::new();
        if let Some((open, close)) = self.own(index) {
            match want {
                Some(cond) if self.cond_of(open) == Some(cond.clone()) => return Ok(()),
                Some(cond) => self.set_cond(open, cond),
                None => {
                    self.take_out(open, close, index, &mut touched);
                    self.neutralize(&touched);
                }
            }
            return Ok(());
        }
        let around = self.around(index);
        let fight_sections: Vec<(usize, usize)> = around
            .iter()
            .copied()
            .filter(|(open, _)| self.pieces[*open].fight().is_some())
            .collect();
        let inner_fight = around
            .first()
            .filter(|(open, _)| self.pieces[*open].fight().is_some())
            .copied();
        let fight = want
            .as_ref()
            .map_or(true, |(_, f)| f.name == "fight" && f.param.is_none());
        let mut index = index;
        if let (Some((open, close)), true) = (inner_fight, fight) {
            // A fight condition that is not the innermost one would split
            // the conditions inside it.
            if fight_sections.len() > 1 {
                return error(
                    "Vosh can change when this part shows only outside other conditions.",
                );
            }
            if self.cond_of(open) == want {
                return Ok(());
            }
            index = self.take_out(open, close, index, &mut touched);
        }
        if let Some(cond) = want {
            self.wrap(index, cond, &mut touched);
        }
        self.neutralize(&touched);
        Ok(())
    }

    /// Take piece `index` out of the section `open`..`close` it sits in.
    /// Returns where the piece is after.
    fn take_out(
        &mut self,
        open: usize,
        close: usize,
        index: usize,
        touched: &mut Vec<usize>,
    ) -> usize {
        let opener = self.pieces[open].uid;
        let closer = self.pieces.get(close).map(|p| p.uid);
        let end = close.min(self.pieces.len());
        let alone = (open + 1..end).all(|i| i == index || self.pieces[i].kind == PieceKind::Codes);
        if alone {
            // Nothing else is in the condition but codes that kept it
            // ending as it started, so it goes, and they go with it.
            let mut at = index;
            for i in (open..=end.min(self.pieces.len() - 1)).rev() {
                if i != index && (i == open || i == close || i < end) {
                    self.pieces.remove(i);
                    if i < at {
                        at -= 1;
                    }
                }
            }
            return at;
        }
        let first = index == open + 1;
        let last = index + 1 == close;
        match (first, last) {
            (true, true) => {
                if close < self.pieces.len() {
                    self.pieces.remove(close);
                }
                self.pieces.remove(open);
                index - 1
            }
            (true, false) => {
                let marker = self.pieces.remove(open);
                self.pieces.insert(open + 1, marker);
                touched.push(opener);
                open
            }
            (false, true) => {
                if close < self.pieces.len() {
                    let marker = self.pieces.remove(close);
                    self.pieces.insert(index, marker);
                } else {
                    let end = self.marker_piece(TokenKind::End);
                    touched.push(end.uid);
                    self.pieces.insert(index, end);
                }
                touched.push(opener);
                touched.extend(closer);
                index + 1
            }
            (false, false) => {
                let end = self.marker_piece(TokenKind::End);
                let again = self.pieces[open].content[0].kind.clone();
                let again = self.marker_piece(again);
                touched.extend([opener, end.uid, again.uid]);
                self.pieces.insert(index + 1, again);
                self.pieces.insert(index, end);
                index + 1
            }
        }
    }

    /// Put piece `index` in a condition, sharing one with the pieces
    /// next to it when they have the same.
    fn wrap(&mut self, index: usize, cond: Cond, touched: &mut Vec<usize>) {
        let sections = self.sections();
        let prev = index
            .checked_sub(1)
            .and_then(|p| sections.iter().find(|(_, close)| *close == p))
            .filter(|(open, _)| self.cond_of(*open).as_ref() == Some(&cond))
            .copied();
        let next = sections
            .iter()
            .find(|(open, _)| *open == index + 1)
            .filter(|(open, _)| self.cond_of(*open).as_ref() == Some(&cond))
            .copied();
        match (prev, next) {
            (Some((open, close)), Some(_)) => {
                touched.push(self.pieces[open].uid);
                // The end before the piece and the condition after it go,
                // so both sections become one.
                self.pieces.remove(index + 1);
                self.pieces.remove(close);
            }
            (Some((open, close)), None) => {
                touched.push(self.pieces[open].uid);
                let end = self.pieces.remove(close);
                self.pieces.insert(index, end);
            }
            (None, Some((open, _))) => {
                touched.push(self.pieces[open].uid);
                let start = self.pieces.remove(open);
                self.pieces.insert(index, start);
            }
            (None, None) => {
                let start = self.marker_for(cond);
                let end = self.marker_piece(TokenKind::End);
                touched.push(start.uid);
                self.pieces.insert(index + 1, end);
                self.pieces.insert(index, start);
            }
        }
    }

    /// Make each touched section end with the look it started with, so a
    /// piece after it has the same look whether it drew or not.
    fn neutralize(&mut self, touched: &[usize]) {
        let mut sections: Vec<(usize, usize)> = self
            .sections()
            .into_iter()
            .filter(|(open, close)| {
                touched.contains(&self.pieces[*open].uid)
                    || self
                        .pieces
                        .get(*close)
                        .is_some_and(|p| touched.contains(&p.uid))
            })
            .collect();
        // From the last, so an insert never moves a section still to come.
        sections.sort_unstable_by_key(|s| std::cmp::Reverse(s.1));
        for (open, close) in sections {
            let (before, _) = self.walk();
            let start = before[open].clone();
            let end = if close < self.pieces.len() {
                before[close].clone()
            } else {
                let last = self.pieces.len() - 1;
                before[last].after(&self.pieces[last].codes)
            };
            let fix = transition(&end, &start);
            if !fix.is_empty() {
                let piece = self.new_piece(PieceKind::Codes, fix, Vec::new());
                self.pieces.insert(close, piece);
            }
        }
    }

    /// Give every piece from before the edit the look it had, but the one
    /// the edit changed on purpose, by writing codes right before it.
    /// A change of a vital in its sign color would read those codes as a
    /// color or dim of its own, so it keeps the look before it, and the
    /// codes go on the piece after it, or at the end of the design when
    /// none follows.
    /// A line break keeps the look it had too, so a color never runs on
    /// into the next row where it did not before. So does a condition and
    /// its end: codes that put a look back after a piece inside a
    /// condition go before its end, inside it, and after a piece before a
    /// condition they go before the condition, so they apply exactly when
    /// the piece's own codes do and a piece after the condition looks as
    /// it did whether the condition holds or not.
    pub(super) fn repair(&mut self, before: &Looks, edited: &[usize]) {
        let mut state = Look::default();
        // The look a change in its sign color left owed, for the end of
        // the design when no piece follows it.
        let mut owed: Option<Look> = None;
        let pieces = std::mem::take(&mut self.pieces);
        let mut out = Vec::with_capacity(pieces.len());
        for mut piece in pieces {
            match piece.origin {
                Some(origin) if piece.shows() && !edited.contains(&piece.uid) => {
                    let want_in = &before.before[origin];
                    let want_at = &before.at[origin];
                    if state.after(&piece.codes) != *want_at {
                        if piece.sign_colored() {
                            state = state.after(&piece.codes);
                            owed = Some(want_at.clone());
                            out.push(piece);
                            continue;
                        }
                        let fix = restore(&state, want_in, want_at, &piece.codes);
                        piece.codes.splice(0..0, fix);
                    }
                }
                Some(origin)
                    if piece.marker()
                        && !edited.contains(&piece.uid)
                        && state != before.before[origin] =>
                {
                    let fix = transition(&state, &before.before[origin]);
                    state = state.after(&fix);
                    out.push(self.new_piece(PieceKind::Codes, fix, Vec::new()));
                }
                _ => {}
            }
            owed = match owed {
                Some(look) if !piece.shows() && !piece.marker() => Some(look.after(&piece.codes)),
                _ => None,
            };
            state = state.after(&piece.codes);
            out.push(piece);
        }
        if let Some(look) = owed.filter(|look| *look != state) {
            let fix = transition(&state, &look);
            out.push(self.new_piece(PieceKind::Codes, fix, Vec::new()));
        }
        self.pieces = out;
    }

    /// The template text, each token as it was written unless it now
    /// needs braces or a doubled `%` to read the same, with where each
    /// piece's content starts in it, or its codes for a piece with no
    /// content.
    pub(super) fn write(&self) -> Result<(String, Vec<usize>), EditError> {
        let mut first_content = Vec::with_capacity(self.pieces.len());
        let mut count = 0;
        for piece in &self.pieces {
            first_content.push(if piece.content.is_empty() {
                count
            } else {
                count + piece.codes.len()
            });
            count += piece.codes.len() + piece.content.len();
        }
        let items: Vec<&Item> = self
            .pieces
            .iter()
            .flat_map(|p| p.codes.iter().chain(p.content.iter()))
            .collect();
        let texts: Vec<String> = items
            .iter()
            .map(|item| {
                item.text
                    .clone()
                    .unwrap_or_else(|| write_token(&item.kind, false))
            })
            .collect();
        let mut out = String::new();
        let mut offsets = Vec::with_capacity(items.len());
        for (index, item) in items.iter().enumerate() {
            offsets.push(out.len());
            let next = texts.get(index + 1).and_then(|t| t.chars().next());
            let mut text = texts[index].clone();
            if runs_on(&item.kind, &text, next) {
                text = write_token(&item.kind, true);
            }
            if let TokenKind::Text(_) = item.kind {
                // A lone `%` at the end of text would start a code with
                // what follows.
                if item.text.is_some()
                    && text.ends_with('%')
                    && next.is_some_and(|c| {
                        c == '%' || c == '{' || c.is_ascii_alphanumeric() || c == '_'
                    })
                {
                    text.push('%');
                }
            }
            out.push_str(&text);
        }
        let wanted = shown(items.iter().map(|item| &item.kind));
        let got = shown(Template::parse(&out).tokens().iter().map(|t| &t.kind));
        if wanted != got {
            return error("Vosh could not write that change to your design.");
        }
        let starts = first_content
            .into_iter()
            .map(|item| offsets.get(item).copied().unwrap_or(out.len()))
            .collect();
        Ok((out, starts))
    }
}

/// Tokens with every run of text and `%%` as one text, which is how they
/// draw.
fn shown<'a>(kinds: impl Iterator<Item = &'a TokenKind>) -> Vec<TokenKind> {
    let mut out: Vec<TokenKind> = Vec::new();
    for kind in kinds {
        let text = match kind {
            TokenKind::Text(text) => Some(text.as_str()),
            TokenKind::Percent => Some("%"),
            _ => None,
        };
        match (text, out.last_mut()) {
            (Some(text), Some(TokenKind::Text(last))) => last.push_str(text),
            (Some(text), _) => out.push(TokenKind::Text(text.to_string())),
            (None, _) => out.push(kind.clone()),
        }
    }
    out
}

/// The layer a color goes on, from the op's two switches.
fn layer_of(background: bool, underline: bool) -> Result<Layer, EditError> {
    match (background, underline) {
        (false, false) => Ok(Layer::Fg),
        (true, false) => Ok(Layer::Bg),
        (false, true) => Ok(Layer::Underline),
        (true, true) => error("A color goes on the text, its ground, or its underline."),
    }
}
