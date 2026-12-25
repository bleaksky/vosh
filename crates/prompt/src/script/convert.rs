//! Converts a design in the old codes to a script that draws the same.
//!
//! In the old codes a color holds until the next one, through conditions
//! too. A unit of a script has its own look. So this follows the look
//! through the tokens as a [`Flow`], one look for each way the conditions
//! can turn out, and gives each unit the look that reaches it.
//!
//! A few things draw another way, all of them better:
//!
//! - A percent sign goes with its value, so it never stands alone.
//! - A code that names a value with no share gives no color, where it
//!   printed as written.
//! - The bold of the game's yellow stays on the value it colors.

use crate::design::{
    takes_param, BarColor, BarStyle, Code, ColorSpec, FieldRef, Format, Scale as OldScale, Style,
    Template, TokenKind, ValueRef,
};
use crate::values::{self, entry_for, Kind, Pair};

use super::read::push;
use super::{
    field_of, words, Arm, Expr, Fun, Ink, Line, Look, Paint, Scale, Script, Test, Unit, Val,
};

/// The most looks to follow at once. A design with more conditions than
/// this on one color takes the look with every value there.
const MAX_LOOKS: usize = 32;

/// Convert a design.
pub fn convert(template: &Template) -> Script {
    let mut walk = Walk { template, i: 0 };
    let mut units = Vec::new();
    let mut flow = Flow::Is(Pen::default());
    while walk.i < template.tokens().len() {
        // An end with nothing open stops the list and does nothing.
        flow = walk.list(flow, &mut units).map(&Pen::passed);
        walk.i += 1;
    }
    Script {
        defs: Vec::new(),
        units,
    }
}

/// The look in effect, and what the codes right before a value set.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
struct Pen {
    paint: Paint,
    /// The color of the underline, which holds while no underline is on.
    line: Option<Ink>,
    own_fg: bool,
    own_dim: bool,
}

impl Pen {
    fn take(&mut self, code: &Code) {
        let paint = &mut self.paint;
        match code {
            Code::Reset => *self = Self::default(),
            Code::Fg(spec) => {
                paint.fg = ink(spec);
                self.own_fg = paint.fg.is_some();
            }
            Code::Bg(spec) => paint.bg = ink(spec),
            Code::UnderlineColor(spec) => {
                self.line = ink(spec).filter(|ink| !matches!(ink, Ink::By(..)));
            }
            Code::Style(style) => match style {
                Style::Bold => paint.bold = true,
                Style::Dim => {
                    paint.dim = true;
                    self.own_dim = true;
                }
                Style::Italic => paint.italic = true,
                Style::Underline(kind) => {
                    paint.underline = Some(Line {
                        kind: *kind,
                        ink: None,
                    });
                }
                Style::Inverse => paint.reverse = true,
                Style::Strike => paint.strike = true,
                Style::Blink => paint.blink = true,
                Style::Off => {
                    *paint = Paint {
                        fg: paint.fg.take(),
                        bg: paint.bg.take(),
                        ..Paint::default()
                    };
                    self.own_dim = false;
                }
            },
        }
    }

    /// Past anything but a code, no color is a piece's own any more.
    fn passed(&mut self) {
        self.own_fg = false;
        self.own_dim = false;
    }

    /// The look for a unit, with the color of the underline on it.
    fn paint(&self) -> Paint {
        let mut paint = self.paint.clone();
        if let Some(line) = &mut paint.underline {
            line.ink.clone_from(&self.line);
        }
        paint
    }
}

fn ink(spec: &ColorSpec) -> Option<Ink> {
    Some(match spec {
        ColorSpec::Default => return None,
        ColorSpec::Named(n) => Ink::Theme(*n),
        ColorSpec::Index(173) => Ink::Orange,
        ColorSpec::Index(n) => indexed(*n),
        ColorSpec::Rgb(r, g, b) => Ink::Rgb(*r, *g, *b),
        ColorSpec::ByValue { field, scale } => {
            let scale = match scale {
                OldScale::Thirds => Scale::Fullness,
                OldScale::Steps => Scale::Tenths,
                OldScale::Game => Scale::Game,
            };
            // `by-fullness bar` reads as a color and a bar.
            Ink::By(scale, Some(name(field).filter(|n| !words::reserved(n))?))
        }
    })
}

/// A color of the 256 palette, which both renderers draw as this RGB. The
/// first sixteen are the theme's.
fn indexed(n: u8) -> Ink {
    if n < 16 {
        return Ink::Theme(n);
    }
    if n >= 232 {
        let gray = 8 + (n - 232) * 10;
        return Ink::Rgb(gray, gray, gray);
    }
    let level = |n: u8| if n == 0 { 0 } else { 55 + n * 40 };
    let n = n - 16;
    Ink::Rgb(level(n / 36), level(n / 6 % 6), level(n % 6))
}

/// The name a script reads a field by, or None for one it cannot write,
/// such as a name that is only digits.
fn name(field: &FieldRef) -> Option<String> {
    let name = field.to_string();
    let first = name.starts_with(|c: char| c.is_ascii_alphabetic() || c == '_');
    let word = !words::KEYWORDS.contains(&field.name.as_str());
    let reads = field_of(&name).as_ref() == Some(field)
        && takes_param(&field.name) == field.param.is_some();
    let plain = field.param.as_deref().map_or(true, |param| {
        param.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_')
            && param.split(['[', ']']).step_by(2).all(|outside| {
                outside
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.'))
            })
    });
    (first && word && reads && plain).then_some(name)
}

/// The look for each way the conditions passed so far can turn out.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Flow {
    Is(Pen),
    When(FieldRef, Box<Flow>, Box<Flow>),
}

impl Flow {
    fn when(field: &FieldRef, has: Flow, not: Flow) -> Flow {
        if has == not {
            return has;
        }
        if has.looks() + not.looks() > MAX_LOOKS {
            return has;
        }
        Flow::When(field.clone(), Box::new(has), Box::new(not))
    }

    fn looks(&self) -> usize {
        match self {
            Flow::Is(_) => 1,
            Flow::When(_, has, not) => has.looks() + not.looks(),
        }
    }

    /// Change the look on every way.
    fn map(self, change: &dyn Fn(&mut Pen)) -> Flow {
        match self {
            Flow::Is(mut pen) => {
                change(&mut pen);
                Flow::Is(pen)
            }
            Flow::When(field, has, not) => Flow::when(&field, has.map(change), not.map(change)),
        }
    }

    /// The looks left when it is known whether `field` has a value.
    fn given(&self, field: &FieldRef, holds: bool) -> Flow {
        match self {
            Flow::Is(_) => self.clone(),
            Flow::When(of, has, not) if of == field => {
                if holds { has } else { not }.given(field, holds)
            }
            Flow::When(of, has, not) => {
                Flow::when(of, has.given(field, holds), not.given(field, holds))
            }
        }
    }

    /// The unit `make` gives for each look, under tests where they differ.
    fn units(&self, make: &dyn Fn(&Pen) -> Unit) -> Vec<Unit> {
        match self {
            Flow::Is(pen) => vec![make(pen)],
            Flow::When(field, has, not) => {
                let (has, not) = (has.units(make), not.units(make));
                if has == not || guards(field, &has, &not) {
                    return has;
                }
                let Some(name) = name(field) else { return has };
                vec![Unit::If {
                    arms: vec![Arm {
                        test: Test::Has {
                            e: Expr::name(name),
                        },
                        units: has,
                    }],
                    other: Some(not),
                }]
            }
        }
    }
}

/// The two differ only in a color by how full, which `field`, the max,
/// guards. A script gives no color with no max, so it needs no test.
fn guards(field: &FieldRef, has: &[Unit], not: &[Unit]) -> bool {
    let pair =
        Pair::of(&field.name).filter(|pair| field.param.is_none() && field.name != pair.cur());
    let Some(pair) = pair else { return false };
    let bare = |units: &[Unit]| {
        let mut units = units.to_vec();
        for unit in &mut units {
            let (own, st) = match unit {
                Unit::Text { st, .. } => (false, st),
                Unit::Val(Val { e, st, .. }) => {
                    (matches!(e, Expr::Name { n, .. } if n == pair.cur()), st)
                }
                _ => continue,
            };
            let by_pair = match &st.fg {
                Some(Ink::By(Scale::Fullness | Scale::Tenths, of)) => {
                    of.as_deref().map_or(own, |of| of == pair.cur())
                }
                _ => false,
            };
            if by_pair {
                st.fg = None;
            }
        }
        units
    };
    bare(has) == not
}

struct Walk<'a> {
    template: &'a Template,
    i: usize,
}

impl Walk<'_> {
    fn kind(&self, i: usize) -> Option<&TokenKind> {
        self.template.tokens().get(i).map(|t| &t.kind)
    }

    /// Convert up to the end of this list, and leave the cursor on it.
    fn list(&mut self, mut flow: Flow, out: &mut Vec<Unit>) -> Flow {
        while let Some(kind) = self.kind(self.i).cloned() {
            let at = self.i;
            self.i += 1;
            match &kind {
                TokenKind::End => {
                    self.i = at;
                    return flow;
                }
                TokenKind::Code(code) => {
                    flow = flow.map(&|pen| pen.take(code));
                    continue;
                }
                TokenKind::If(field) | TokenKind::IfNot(field) => {
                    let wants = matches!(kind, TokenKind::If(_));
                    flow = flow.map(&Pen::passed);
                    let mut units = Vec::new();
                    let ran = self.list(flow.given(field, wants), &mut units);
                    self.i += 1;
                    let skipped = flow.given(field, !wants);
                    flow = if wants {
                        Flow::when(field, ran, skipped)
                    } else {
                        Flow::when(field, skipped, ran)
                    };
                    if !units.is_empty() {
                        condition(field, wants, units, out);
                    }
                }
                TokenKind::Text(text) => {
                    for (n, line) in text.split('\n').enumerate() {
                        if n > 0 {
                            push(out, Unit::Nl);
                        }
                        let line = line.trim_end_matches('\r');
                        if !line.is_empty() {
                            emit(out, &flow, &|pen| words_in(line, pen));
                        }
                    }
                }
                TokenKind::Percent => emit(out, &flow, &|pen| words_in("%", pen)),
                TokenKind::Nl => push(out, Unit::Nl),
                TokenKind::Right => emit(out, &flow, &|pen| Unit::Right {
                    st: gap(&pen.paint()),
                }),
                TokenKind::Raw => emit(out, &flow, &|pen| {
                    Unit::Val(Val {
                        e: Expr::name("raw"),
                        fns: vec![Fun::GameColor],
                        st: pen.paint(),
                    })
                }),
                TokenKind::Value(value) => flow = self.value(at, value, flow, out),
                TokenKind::Unknown => self.as_written(at, &flow, out),
            }
            flow = flow.map(&Pen::passed);
        }
        flow
    }

    fn as_written(&self, at: usize, flow: &Flow, out: &mut Vec<Unit>) {
        let text = self.template.token_text(at).to_string();
        emit(out, flow, &|pen| words_in(&text, pen));
    }

    fn value(&mut self, at: usize, value: &ValueRef, flow: Flow, out: &mut Vec<Unit>) -> Flow {
        let kind = entry_for(&value.field).map(|entry| entry.kind);
        let (field, mut fns, pct) = format(value, kind);
        let Some(name) = name(&field) else {
            self.as_written(at, &flow, out);
            return flow;
        };
        // `%X/%{maxX}` in one look is one value.
        if value.format == Format::Value && self.max_follows(at, value) {
            self.i += 2;
            fns = vec![Fun::OfMax];
        }
        let after = if fns.contains(&Fun::NoSign) {
            self.sign_follows(&flow)
        } else {
            None
        };
        if let Some(i) = after {
            self.i = i;
            fns.retain(|f| *f != Fun::NoSign);
        }
        let e = Expr::Name { n: name, pct };
        emit(out, &flow, &|pen| {
            let (st, extra) = look(value, kind, &e, pen);
            let mut fns = fns.clone();
            fns.extend(extra);
            Unit::Val(Val {
                e: e.clone(),
                fns,
                st,
            })
        });
        flow
    }

    fn max_follows(&self, at: usize, value: &ValueRef) -> bool {
        self.template.pieces().iter().any(|piece| {
            piece.kind == crate::design::PieceKind::CurMax && piece.content.start == at
        }) && value.field.param.is_none()
    }

    /// The token after the percent sign of a value, past codes that change
    /// nothing. None when the sign has another look, or there is none.
    fn sign_follows(&self, flow: &Flow) -> Option<usize> {
        let mut i = self.i;
        let mut then = flow.clone();
        while let Some(TokenKind::Code(code)) = self.kind(i) {
            then = then.map(&|pen| pen.take(code));
            i += 1;
        }
        let same = |flow: &Flow| flow.clone().map(&Pen::passed);
        (self.kind(i) == Some(&TokenKind::Percent) && same(&then) == same(flow)).then_some(i + 1)
    }
}

/// Put a condition out, as the `else` of the one before it when that asks
/// the opposite.
fn condition(field: &FieldRef, wants: bool, units: Vec<Unit>, out: &mut Vec<Unit>) {
    let Some(name) = name(field) else {
        return out.extend(units);
    };
    let has = Test::Has {
        e: Expr::name(name),
    };
    let not = Test::Not {
        c: Box::new(has.clone()),
    };
    if let Some(Unit::If { arms, other }) = out.last_mut() {
        if other.is_none()
            && arms.len() == 1
            && arms[0].test == if wants { not.clone() } else { has.clone() }
        {
            *other = Some(units);
            return;
        }
    }
    out.push(Unit::If {
        arms: vec![Arm {
            test: if wants { has } else { not },
            units,
        }],
        other: None,
    });
}

fn emit(out: &mut Vec<Unit>, flow: &Flow, make: &dyn Fn(&Pen) -> Unit) {
    for unit in flow.units(make) {
        push(out, unit);
    }
}

fn words_in(s: &str, pen: &Pen) -> Unit {
    let mut st = pen.paint();
    if s.trim().is_empty() {
        st = gap(&st);
    }
    Unit::Text {
        s: s.to_string(),
        st,
    }
}

/// The look of spaces, which show no color of their own.
fn gap(st: &Paint) -> Paint {
    let mut st = st.clone();
    if !st.reverse && !st.strike && st.underline.is_none() {
        st.fg = None;
        st.dim = false;
    }
    st.bold = false;
    st.italic = false;
    st.blink = false;
    st
}

/// The look of a value, and a function for the numbers of an Inset bar.
fn look(value: &ValueRef, kind: Option<Kind>, e: &Expr, pen: &Pen) -> (Paint, Option<Fun>) {
    let mut st = pen.paint();
    // A color by this value needs no name.
    let own = |ink: Option<Ink>| match ink {
        Some(Ink::By(scale, Some(of))) if matches!(e, Expr::Name { n, .. } if *n == of) => {
            Some(Ink::By(scale, None))
        }
        ink => ink,
    };
    st.fg = own(st.fg);
    st.bg = own(st.bg);
    let mut extra = None;
    match &value.format {
        Format::Bar { color, style, .. } => {
            if *style == BarStyle::Inset {
                extra = st.fg.take().map(|ink| Fun::Numbers { ink });
            }
            st.fg = match color {
                BarColor::Auto => None,
                BarColor::Game => Some(Ink::By(Scale::Game, None)),
                BarColor::Color(ColorSpec::Default) => Some(Ink::Plain),
                // The old codes fall back to green too.
                BarColor::Color(spec) => own(ink(spec)).or(Some(Ink::Theme(2))),
            };
            // A bar takes its color by how full on its own.
            if st.fg == Some(Ink::By(Scale::Fullness, None)) {
                st.fg = None;
            }
        }
        Format::Spark(_) => st.fg = None,
        // The game prints an immortal level in its own gray.
        Format::Game if kind == Some(Kind::Level) => st.fg = None,
        // Its sign colors a change, unless its own code does.
        _ if kind == Some(Kind::Change) && !pen.own_fg => {
            st.fg = None;
            st.dim = st.dim && pen.own_dim;
        }
        _ => {}
    }
    (st, extra)
}

/// A value in an old format as a field, its functions, and whether it is
/// its percent.
fn format(value: &ValueRef, kind: Option<Kind>) -> (FieldRef, Vec<Fun>, bool) {
    let mut field = value.field.clone();
    let mut pct = false;
    let share = matches!(kind, Some(Kind::Pct | Kind::TankPct));
    // What the value format printed, which a script says with a word for
    // the few kinds it draws another way.
    let bare = || match kind {
        Some(Kind::Pct | Kind::TankPct) => vec![Fun::NoSign],
        Some(Kind::Clock) => vec![Fun::Seconds],
        Some(Kind::Date) => vec![Fun::Full],
        Some(Kind::Position) => vec![Fun::Short],
        Some(Kind::Raw) => vec![Fun::GameColor],
        _ => Vec::new(),
    };
    let clock = |name: &str| {
        if matches!(kind, Some(Kind::Clock | Kind::Date)) {
            FieldRef::new(name)
        } else {
            value.field.clone()
        }
    };
    let fns = match &value.format {
        Format::Value => bare(),
        Format::Max => match Pair::of(&field.name).filter(|_| field.param.is_none()) {
            Some(pair) if values::entry(pair.cur()).is_some_and(|e| e.name == field.name) => {
                field = FieldRef::new(pair.max());
                Vec::new()
            }
            _ => vec![Fun::Max],
        },
        Format::Pct | Format::PctGame if share => vec![Fun::NoSign],
        Format::Pct => {
            pct = true;
            vec![Fun::Rounded, Fun::NoSign]
        }
        Format::PctGame => {
            pct = true;
            vec![Fun::NoSign]
        }
        Format::Bar {
            width: w, style, ..
        } => vec![match style {
            BarStyle::Inset => Fun::Inset { width: Some(*w) },
            BarStyle::Classic => Fun::Classic { width: Some(*w) },
            style => Fun::Bar {
                width: Some(*w),
                look: Look::of(*style).filter(|look| *look != Look::Blocks),
            },
        }],
        Format::Spark(w) => vec![Fun::Spark { width: Some(*w) }],
        Format::Glyph => vec![Fun::Icon],
        Format::Game => match kind {
            Some(Kind::Level | Kind::TankPct | Kind::Raw) => vec![Fun::Game, Fun::GameColor],
            _ => vec![Fun::Game],
        },
        Format::Word => match kind {
            Some(Kind::Moon | Kind::Hour) => vec![Fun::Word],
            _ => Vec::new(),
        },
        Format::Ampm => vec![Fun::Ampm],
        Format::Name => match kind {
            Some(Kind::Moon | Kind::Member) => vec![Fun::Name],
            _ => Vec::new(),
        },
        Format::Grouped => vec![Fun::Grouped],
        Format::Short => vec![Fun::Short],
        Format::Thousands => vec![Fun::Thousands],
        Format::Unit => vec![Fun::Unit],
        Format::Since => vec![Fun::Since],
        Format::Trunc(n) => {
            let mut fns = bare();
            fns.push(Fun::Trunc {
                v: u16::try_from(*n).unwrap_or(u16::MAX).clamp(1, 500),
            });
            fns
        }
        Format::Hm => {
            field = clock("time");
            Vec::new()
        }
        Format::Hms => {
            field = clock("time");
            vec![Fun::Seconds]
        }
        Format::Md => {
            field = clock("date");
            Vec::new()
        }
        Format::Count => Vec::new(),
        Format::Names => vec![Fun::Names],
        Format::On if kind == Some(Kind::Flag) => Vec::new(),
        Format::On => vec![Fun::Label],
        Format::Off => vec![Fun::Off],
        Format::Zero => vec![Fun::Zero],
        Format::PlusMinus => vec![Fun::PlusMinus],
    };
    (field, fns, pct)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::design::UnderlineStyle;

    #[test]
    fn a_color_of_the_256_palette_is_the_rgb_both_renderers_draw() {
        assert_eq!(indexed(245), Ink::Rgb(138, 138, 138));
        assert_eq!(indexed(173), Ink::Rgb(215, 135, 95));
        assert_eq!(indexed(196), Ink::Rgb(255, 0, 0));
        assert_eq!(indexed(16), Ink::Rgb(0, 0, 0));
        assert_eq!(indexed(8), Ink::Theme(8));
    }

    #[test]
    fn an_underline_color_a_value_picks_is_left_out() {
        let mut pen = Pen::default();
        pen.take(&Code::Style(Style::Underline(UnderlineStyle::Curly)));
        pen.take(&Code::UnderlineColor(ColorSpec::ByValue {
            field: FieldRef::new("hp"),
            scale: OldScale::Thirds,
        }));
        assert_eq!(pen.paint().underline.and_then(|line| line.ink), None);
    }
}
