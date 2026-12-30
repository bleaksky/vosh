//! The prompt script, the language of the Blocks editor.
//!
//! Text is text. A value goes in braces, and the words after it say how it
//! looks.
//!
//! ```text
//! {hp}  {hp%}              a value, and its percent of the max
//! {hp bar 10 ticks}        a value in a form ([`Fun`])
//! {hp red on blue bold}    a color, a background and styles ([`Paint`])
//! {hp by-fullness}         a color by how full the value is
//! {hp red to #ffcc00}      a gradient, on the background too
//! {"HP" red pill glow}     looks no terminal has, which only the page draws
//! {"text" red}             text in a color
//! {maxhp - hp}             math, with spaces around the sign
//! {target or "nobody"}     text for when there is no value
//! {if hp% < 30}…{else if fight}…{else}…{end}
//!                          tests, with and, or, xor, not, is, has
//! block vital(v, mark) = {mark orange} {v bar 10}
//! {hp vital "H"}           your own block and its use
//! rule hurt = hp% < 30 or tank_hp < 25
//! {right}                  what follows goes to the right edge
//! {# a note}               draws nothing
//! {{ and }}                plain braces
//! ```
//!
//! A line break starts a new line. A line that holds only an `if`, an
//! `else`, an `end` or a note adds no line to the prompt, and two spaces
//! before each line inside such a block do not show. A `\` at the end of a
//! line joins the next one to it.
//!
//! Your color always wins over the game's. `{wizi game}` draws the words of
//! the game in your color, and `game-color` keeps the color the game gives.
//!
//! [`read`] reads a script, [`write`] writes one back, and
//! [`convert`](fn@convert) reads a design in the codes older builds saved.
//! The draw code is in `render`.

mod convert;
mod eval;
mod read;
mod words;
mod write;

#[cfg(test)]
mod tests;

use std::collections::BTreeSet;
use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Serialize};

use crate::design::{takes_param, BarStyle, FieldRef, UnderlineStyle};
use crate::render::Color;
use crate::values;

pub use convert::convert;
pub use read::{read, Problem};
pub use write::write;

pub(crate) use eval::{padded, text as text_of, Eval, Got, Scope};
pub(crate) use write::{write_head, write_val};

/// A prompt as its script says it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Script {
    /// Your blocks and rules, in the order you wrote them. Each reads only
    /// the ones before it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub defs: Vec<Def>,
    #[serde(rename = "l", default)]
    pub units: Vec<Unit>,
}

/// A line above the prompt that names something.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "d", rename_all = "lowercase")]
pub enum Def {
    /// `block name(inputs) = …`, a block you saved to use again. The value
    /// it is used on fills the first input.
    Block {
        name: String,
        #[serde(default)]
        inputs: Vec<String>,
        #[serde(rename = "l")]
        units: Vec<Unit>,
    },
    /// `rule name = test`.
    Rule {
        name: String,
        #[serde(rename = "c")]
        test: Test,
    },
    /// `{# note}` on a line of its own between two of them.
    Note { s: String },
}

/// One thing on a line of the prompt.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum Unit {
    Text {
        s: String,
        #[serde(default)]
        st: Paint,
    },
    Val(Val),
    If {
        arms: Vec<Arm>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        other: Option<Vec<Unit>>,
    },
    /// A new line.
    Nl,
    /// What follows on the line goes to the right edge. The paint is for
    /// the gap, a background most of all.
    Right {
        #[serde(default)]
        st: Paint,
    },
    /// A note, which draws nothing. `own` is one on a line of its own.
    Note {
        s: String,
        #[serde(default, skip_serializing_if = "is_false")]
        own: bool,
    },
}

/// A test and what it draws.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Arm {
    #[serde(rename = "c")]
    pub test: Test,
    #[serde(rename = "l")]
    pub units: Vec<Unit>,
}

/// A value, its functions and its look.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Val {
    pub e: Expr,
    #[serde(default)]
    pub fns: Vec<Fun>,
    #[serde(default)]
    pub st: Paint,
}

/// What a value is worked out from.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "k", rename_all = "lowercase")]
pub enum Expr {
    Str {
        s: String,
    },
    Num {
        v: f64,
    },
    /// A value, an input, a block of yours with no inputs or a rule. `pct` is its
    /// percent, `hp%`.
    Name {
        n: String,
        #[serde(default, skip_serializing_if = "is_false")]
        pct: bool,
    },
    Math {
        o: Op,
        a: Box<Expr>,
        b: Box<Expr>,
    },
}

impl Expr {
    pub(crate) fn name(n: impl Into<String>) -> Self {
        Self::Name {
            n: n.into(),
            pct: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Op {
    #[serde(rename = "+")]
    Add,
    #[serde(rename = "-")]
    Sub,
    #[serde(rename = "*")]
    Mul,
    #[serde(rename = "/")]
    Div,
}

/// A test of an `if` or a rule.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "k", rename_all = "lowercase")]
pub enum Test {
    /// The value has something to show, or the rule holds.
    Has {
        e: Expr,
    },
    Not {
        c: Box<Test>,
    },
    And {
        l: Vec<Test>,
    },
    Or {
        l: Vec<Test>,
    },
    /// Just one of them holds.
    Xor {
        l: Vec<Test>,
    },
    Cmp {
        o: Cmp,
        a: Expr,
        b: Expr,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Cmp {
    #[serde(rename = "<")]
    Under,
    #[serde(rename = ">")]
    Over,
    #[serde(rename = "<=")]
    AtMost,
    #[serde(rename = ">=")]
    AtLeast,
    #[serde(rename = "is")]
    Is,
    #[serde(rename = "is not")]
    IsNot,
    /// The words of one are inside the other.
    #[serde(rename = "has")]
    Holds,
}

/// A word after a value that changes how it draws.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "n", rename_all = "kebab-case")]
pub enum Fun {
    Bar {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        width: Option<u8>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        look: Option<Look>,
    },
    /// The last minute as a small chart.
    Spark {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        width: Option<u8>,
    },
    Inset {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        width: Option<u8>,
    },
    Classic {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        width: Option<u8>,
    },
    /// What is left of a value in place of the value, so a bar fills as
    /// the number goes down.
    Flip,
    /// The color of the numbers an Inset bar has not filled yet.
    Numbers {
        ink: Ink,
    },
    /// `850/900`.
    OfMax,
    /// The max alone.
    Max,
    /// `1.2k`, or a position as `std`.
    Short,
    /// `75.2K`.
    Thousands,
    /// `75,210`.
    Grouped,
    /// A percent to the nearest whole number. The game cuts it.
    Rounded,
    /// A percent with no sign.
    NoSign,
    Trunc {
        v: u16,
    },
    Pad {
        v: u16,
    },
    Upper,
    Cap,
    /// The names of a list in place of the count.
    Names,
    /// The clock with its seconds.
    Seconds,
    /// The whole date, `2026-12-24`.
    Full,
    /// `14s`, `61°F`.
    Unit,
    /// The seconds since the last tick.
    Since,
    /// An hour or a moon as a word.
    Word,
    /// `3PM`.
    Ampm,
    /// The name alone, of a moon or a group member.
    Name,
    /// A moon as the icon of its phase.
    Icon,
    /// The words the game uses, in your color.
    Game,
    /// The color the game gives.
    GameColor,
    /// The label of the value while it has something to show.
    Label,
    /// The label of the value while it has nothing to show.
    Off,
    /// A change of 0 as `0`.
    Zero,
    /// A change of 0 as `±0`.
    PlusMinus,
    /// What draws when there is no value.
    Or {
        s: String,
    },
    /// A block of yours, with what fills its inputs after the first.
    Block {
        name: String,
        #[serde(default)]
        args: Vec<Expr>,
    },
}

/// The glyphs a bar draws with.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Look {
    Blocks,
    Ticks,
    Dashes,
    /// Thin braille, `⠿⠤`.
    Braille,
    Slats,
    Line,
    Smooth,
    Shade,
    Medium,
    BrailleThick,
}

impl Look {
    pub(crate) fn style(self) -> BarStyle {
        match self {
            Look::Blocks => BarStyle::Blocks,
            Look::Ticks => BarStyle::Ticks,
            Look::Dashes => BarStyle::Dashes,
            Look::Braille => BarStyle::BrailleThin,
            Look::Slats => BarStyle::Slats,
            Look::Line => BarStyle::Line,
            Look::Smooth => BarStyle::Smooth,
            Look::Shade => BarStyle::Shade,
            Look::Medium => BarStyle::Medium,
            Look::BrailleThick => BarStyle::Braille,
        }
    }

    fn of(style: BarStyle) -> Option<Self> {
        words::LOOKS
            .iter()
            .map(|(_, look)| *look)
            .find(|look| look.style() == style)
    }
}

/// The look of a unit. What it leaves out comes from the part around it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Paint {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fg: Option<Ink>,
    /// The color a gradient of the text runs to.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fg_to: Option<Ink>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bg: Option<Ink>,
    /// The color a gradient of the background runs to.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bg_to: Option<Ink>,
    #[serde(skip_serializing_if = "is_false")]
    pub bold: bool,
    #[serde(skip_serializing_if = "is_false")]
    pub italic: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub underline: Option<Line>,
    #[serde(skip_serializing_if = "is_false")]
    pub strike: bool,
    #[serde(skip_serializing_if = "is_false")]
    pub blink: bool,
    #[serde(skip_serializing_if = "is_false")]
    pub dim: bool,
    #[serde(skip_serializing_if = "is_false")]
    pub reverse: bool,
    /// A pale background in the color of the text.
    #[serde(skip_serializing_if = "is_false")]
    pub tint: bool,
    /// Reverse with round ends.
    #[serde(skip_serializing_if = "is_false")]
    pub pill: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub glow: Option<Glow>,
    /// It lights up for a moment when its value changes.
    #[serde(skip_serializing_if = "is_false")]
    pub flash: bool,
}

/// How strong a glow is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Glow {
    Soft,
    Strong,
}

impl Paint {
    /// It has one of the three grounds a piece takes one of.
    pub(crate) fn ground(&self) -> bool {
        self.reverse || self.tint || self.pill
    }

    /// It looks different where the piece starts and stops, so two pieces
    /// side by side are not one.
    pub(crate) fn has_ends(&self) -> bool {
        self.pill || self.fg_to.is_some() || self.bg_to.is_some()
    }

    /// This look over `under`, the look of the part around it.
    pub(crate) fn over(&self, under: &Paint) -> Paint {
        // A color takes the place of the whole of the one under it, the
        // end of its gradient too, and so does a ground.
        let text = if self.fg.is_some() { self } else { under };
        let back = if self.bg.is_some() { self } else { under };
        let ground = if self.ground() { self } else { under };
        Paint {
            fg: text.fg.clone(),
            fg_to: text.fg_to.clone(),
            bg: back.bg.clone(),
            bg_to: back.bg_to.clone(),
            bold: self.bold || under.bold,
            italic: self.italic || under.italic,
            underline: self.underline.clone().or_else(|| under.underline.clone()),
            strike: self.strike || under.strike,
            blink: self.blink || under.blink,
            dim: self.dim || under.dim,
            reverse: ground.reverse,
            tint: ground.tint,
            pill: ground.pill,
            glow: self.glow.or(under.glow),
            flash: self.flash || under.flash,
        }
    }
}

/// An underline.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Line {
    #[serde(default, skip_serializing_if = "is_single", with = "words::kind")]
    pub kind: UnderlineStyle,
    /// Its own color, or None for the color of the text.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ink: Option<Ink>,
}

fn is_single(kind: &UnderlineStyle) -> bool {
    *kind == UnderlineStyle::Single
}

// Serde hands the field by reference.
#[allow(clippy::trivially_copy_pass_by_ref)]
fn is_false(b: &bool) -> bool {
    !*b
}

/// A color, written as the script writes it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub enum Ink {
    /// One of the sixteen colors of the theme.
    Theme(u8),
    /// The orange the bars use, which no theme has.
    Orange,
    /// The color of your text.
    Plain,
    Rgb(u8, u8, u8),
    /// A color a value picks, its own or the one named.
    By(Scale, Option<String>),
}

/// How a value picks a color.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Scale {
    /// `by-fullness`, five steps.
    Fullness,
    /// `by-tenths`, a step for each tenth.
    Tenths,
    /// `by-game`, the bands of the game.
    Game,
}

impl Scale {
    pub(crate) fn word(self) -> &'static str {
        match self {
            Scale::Fullness => "by-fullness",
            Scale::Tenths => "by-tenths",
            Scale::Game => "by-game",
        }
    }

    pub(crate) fn from_word(word: &str) -> Option<Self> {
        [Scale::Fullness, Scale::Tenths, Scale::Game]
            .into_iter()
            .find(|scale| scale.word() == word)
    }
}

impl Ink {
    /// The color, for an ink no value picks.
    pub(crate) fn color(&self) -> Option<Color> {
        Some(match self {
            Ink::Theme(n) => Color::Ansi(*n),
            Ink::Orange => Color::Index(173),
            Ink::Plain => Color::Default,
            Ink::Rgb(r, g, b) => Color::Rgb(*r, *g, *b),
            Ink::By(..) => return None,
        })
    }

    /// The ink a color word names, `red` or `#d75f5f`.
    pub(crate) fn from_word(word: &str) -> Option<Self> {
        if let Some(hex) = word.strip_prefix('#') {
            // Each digit of the short form, `#f00`, stands for two.
            let long: String = hex.chars().flat_map(|c| [c, c]).collect();
            let hex = if hex.len() == 3 { &long } else { hex };
            let byte = |at: usize| u8::from_str_radix(hex.get(at..at + 2)?, 16).ok();
            return (hex.len() == 6 && hex.is_ascii())
                .then(|| Some(Ink::Rgb(byte(0)?, byte(2)?, byte(4)?)))
                .flatten();
        }
        words::COLORS
            .iter()
            .find(|(name, _)| *name == word)
            .map(|(_, ink)| ink.clone())
    }
}

impl fmt::Display for Ink {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Ink::Rgb(r, g, b) => write!(f, "#{r:02x}{g:02x}{b:02x}"),
            Ink::By(scale, None) => f.write_str(scale.word()),
            Ink::By(scale, Some(of)) => write!(f, "{} {of}", scale.word()),
            // The first word for an ink is the one it writes.
            ink => f.write_str(
                words::COLORS
                    .iter()
                    .find(|(_, known)| known == ink)
                    .map_or("white", |(word, _)| word),
            ),
        }
    }
}

impl From<Ink> for String {
    fn from(ink: Ink) -> Self {
        ink.to_string()
    }
}

impl TryFrom<String> for Ink {
    type Error = String;

    fn try_from(s: String) -> Result<Self, String> {
        s.parse()
    }
}

impl FromStr for Ink {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, String> {
        let (word, of) = s
            .split_once(' ')
            .map_or((s, None), |(word, of)| (word, Some(of.trim().to_string())));
        match (Scale::from_word(word), of) {
            (Some(scale), of) => Ok(Ink::By(scale, of)),
            (None, None) => Ink::from_word(word).ok_or_else(|| format!("no color named {s}")),
            (None, Some(_)) => Err(format!("no color named {s}")),
        }
    }
}

/// The field a name reads, `aff:armor` with its parameter. None for a name
/// no field can have.
pub(crate) fn field_of(name: &str) -> Option<FieldRef> {
    let (head, param) = match name.split_once(':') {
        Some((head, param)) => (head, Some(param)),
        None => (name, None),
    };
    let head = head.to_ascii_lowercase();
    let segs: Vec<&str> = std::iter::once(head.as_str()).chain(param).collect();
    if param.is_some() != takes_param(&head) {
        return None;
    }
    crate::design::parse_field(&segs).map(|(field, _)| field)
}

/// How deep blocks and rules can sit in each other, and how much one prompt
/// can draw, so a script never holds the terminal up.
pub(crate) const MAX_DEPTH: usize = 32;
pub(crate) const MAX_STEPS: usize = 20_000;

impl Script {
    /// The inputs and the units of the block of yours by this name.
    pub(crate) fn block(&self, name: &str) -> Option<(&[String], &[Unit])> {
        self.defs.iter().find_map(|def| match def {
            Def::Block {
                name: n,
                inputs,
                units,
            } if n == name => Some((inputs.as_slice(), units.as_slice())),
            _ => None,
        })
    }

    pub(crate) fn rule(&self, name: &str) -> Option<&Test> {
        self.defs.iter().find_map(|def| match def {
            Def::Rule { name: n, test } if n == name => Some(test),
            _ => None,
        })
    }

    /// It draws nothing, whatever the values.
    pub fn is_empty(&self) -> bool {
        self.units.iter().all(|u| matches!(u, Unit::Note { .. }))
    }

    /// Every field the prompt reads, through the blocks and rules it uses.
    pub(crate) fn reads(&self) -> BTreeSet<FieldRef> {
        let mut walk = Reads {
            script: self,
            seen: BTreeSet::new(),
            out: BTreeSet::new(),
        };
        walk.units(&self.units, &[]);
        walk.out
    }

    /// The most line breaks the prompt can draw.
    pub(crate) fn breaks(&self) -> usize {
        self.most(&self.units, 0, &|unit| matches!(unit, Unit::Nl))
    }

    /// Part of a line goes to the right edge.
    pub(crate) fn pushes_right(&self) -> bool {
        self.most(&self.units, 0, &|unit| matches!(unit, Unit::Right { .. })) > 0
    }

    /// The most units `is` holds for that one draw can take, where an `if`
    /// takes one arm.
    fn most(&self, units: &[Unit], depth: usize, is: &dyn Fn(&Unit) -> bool) -> usize {
        units
            .iter()
            .map(|unit| match unit {
                Unit::If { arms, other } => arms
                    .iter()
                    .map(|arm| arm.units.as_slice())
                    .chain(other.as_deref())
                    .map(|units| self.most(units, depth, is))
                    .max()
                    .unwrap_or(0),
                Unit::Val(val) if depth < MAX_DEPTH => self
                    .block_of(val)
                    .and_then(|name| self.block(name))
                    .map_or(0, |(_, units)| self.most(units, depth + 1, is)),
                unit => usize::from(is(unit)),
            })
            .fold(0, usize::saturating_add)
    }

    /// The block of yours a value draws through: one after it, or itself.
    pub(crate) fn block_of<'a>(&self, val: &'a Val) -> Option<&'a str> {
        val.fns
            .iter()
            .find_map(|f| match f {
                Fun::Block { name, .. } => Some(name.as_str()),
                _ => None,
            })
            .or_else(|| match &val.e {
                Expr::Name { n, .. } => self.block(n).map(|_| n.as_str()),
                _ => None,
            })
    }
}

/// How many units a list holds, the ones inside its tests too. A span names
/// a unit by its place in this count.
pub(crate) fn count(units: &[Unit]) -> usize {
    units
        .iter()
        .map(|unit| match unit {
            Unit::If { arms, other } => {
                1 + arms.iter().map(|arm| count(&arm.units)).sum::<usize>()
                    + other.as_deref().map_or(0, count)
            }
            _ => 1,
        })
        .sum()
}

/// The walk behind [`Script::reads`].
struct Reads<'a> {
    script: &'a Script,
    seen: BTreeSet<&'a str>,
    out: BTreeSet<FieldRef>,
}

impl<'a> Reads<'a> {
    fn units(&mut self, units: &'a [Unit], inputs: &[String]) {
        for unit in units {
            match unit {
                Unit::Text { st, .. } | Unit::Right { st } => self.paint(st, inputs),
                Unit::Val(val) => self.val(val, inputs),
                Unit::If { arms, other } => {
                    for arm in arms {
                        self.test(&arm.test, inputs);
                        self.units(&arm.units, inputs);
                    }
                    self.units(other.as_deref().unwrap_or_default(), inputs);
                }
                Unit::Nl | Unit::Note { .. } => {}
            }
        }
    }

    fn val(&mut self, val: &'a Val, inputs: &[String]) {
        self.expr(&val.e, inputs);
        self.paint(&val.st, inputs);
        for f in &val.fns {
            match f {
                Fun::OfMax => {
                    if let Expr::Name { n, .. } = &val.e {
                        let max = values::Pair::of(n).map(values::Pair::max);
                        self.out.extend(max.map(FieldRef::new));
                    }
                }
                Fun::Numbers { ink } => self.ink(ink, inputs),
                Fun::Block { name, args } => {
                    for arg in args {
                        self.expr(arg, inputs);
                    }
                    self.name(name);
                }
                _ => {}
            }
        }
    }

    /// Follow a block or a rule once.
    fn name(&mut self, name: &'a str) -> bool {
        let script = self.script;
        if let Some((inputs, units)) = script.block(name) {
            if self.seen.insert(name) {
                self.units(units, inputs);
            }
        } else if let Some(test) = script.rule(name) {
            if self.seen.insert(name) {
                self.test(test, &[]);
            }
        } else {
            return false;
        }
        true
    }

    fn expr(&mut self, e: &'a Expr, inputs: &[String]) {
        match e {
            Expr::Name { n, .. } => {
                if !inputs.contains(n) && !self.name(n) {
                    self.out.extend(field_of(n));
                }
            }
            Expr::Math { a, b, .. } => {
                self.expr(a, inputs);
                self.expr(b, inputs);
            }
            Expr::Str { .. } | Expr::Num { .. } => {}
        }
    }

    fn test(&mut self, test: &'a Test, inputs: &[String]) {
        match test {
            Test::Has { e } => self.expr(e, inputs),
            Test::Not { c } => self.test(c, inputs),
            Test::And { l } | Test::Or { l } | Test::Xor { l } => {
                for t in l {
                    self.test(t, inputs);
                }
            }
            Test::Cmp { a, b, .. } => {
                self.expr(a, inputs);
                self.expr(b, inputs);
            }
        }
    }

    fn paint(&mut self, paint: &Paint, inputs: &[String]) {
        let line = paint.underline.as_ref().and_then(|line| line.ink.as_ref());
        for ink in [paint.fg.as_ref(), paint.bg.as_ref(), line]
            .into_iter()
            .flatten()
        {
            self.ink(ink, inputs);
        }
    }

    fn ink(&mut self, ink: &Ink, inputs: &[String]) {
        if let Ink::By(_, Some(of)) = ink {
            if !inputs.contains(of) {
                self.out.extend(field_of(of));
            }
        }
    }
}
