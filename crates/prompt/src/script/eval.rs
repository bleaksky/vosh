//! Works out the values, the math and the tests of a script.

use std::cmp::Ordering;

use crate::design::{FieldRef, Format};
use crate::values::format::{tank_bar, Resolved, Value};
use crate::values::Values;

use super::{field_of, Cmp, Expr, Fun, Ink, Op, Script, Test, MAX_DEPTH};

/// What fills the inputs of the part being drawn. Each is worked out where
/// the part is used, so none names an input of its own.
#[derive(Debug, Clone, Default)]
pub(crate) struct Scope(Vec<(String, Expr)>);

impl Scope {
    /// The inputs of a part, filled in order. One with nothing to fill it
    /// is empty text.
    pub(crate) fn fill(inputs: &[String], with: Vec<Expr>) -> Self {
        let rest = std::iter::repeat(Expr::Str { s: String::new() });
        Self(
            inputs
                .iter()
                .cloned()
                .zip(with.into_iter().chain(rest))
                .collect(),
        )
    }

    /// `e` with each input in it replaced by what fills it.
    pub(crate) fn put(&self, e: &Expr) -> Expr {
        match e {
            Expr::Name { n, pct } => match self.0.iter().find(|(input, _)| input == n) {
                Some((_, Expr::Name { n, pct: own })) => Expr::Name {
                    n: n.clone(),
                    pct: *pct || *own,
                },
                Some((_, filled)) => filled.clone(),
                None => e.clone(),
            },
            Expr::Math { o, a, b } => Expr::Math {
                o: *o,
                a: Box::new(self.put(a)),
                b: Box::new(self.put(b)),
            },
            e => e.clone(),
        }
    }
}

/// What an expression comes to.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum Got {
    Value(Value),
    Hidden,
    Absent,
    Missing,
    Unknown,
}

pub(crate) struct Eval<'a> {
    pub(crate) script: &'a Script,
    pub(crate) values: &'a dyn Values,
}

impl Eval<'_> {
    /// Work out an expression with no inputs left in it. A percent gives
    /// the value it is of.
    pub(crate) fn get(&self, e: &Expr) -> Got {
        self.got(e, 0)
    }

    fn got(&self, e: &Expr, depth: usize) -> Got {
        match e {
            Expr::Str { s } => Got::Value(Value::Text(s.clone())),
            Expr::Num { v } => Got::Value(number(*v)),
            Expr::Math { o, a, b } => {
                let (Some(a), Some(b)) = (self.num(a, depth), self.num(b, depth)) else {
                    return Got::Absent;
                };
                let n = match o {
                    Op::Add => a + b,
                    Op::Sub => a - b,
                    Op::Mul => a * b,
                    Op::Div if b == 0.0 => return Got::Absent,
                    // A share comes out whole, as the game works one out.
                    Op::Div => (a / b).floor(),
                };
                Got::Value(number(n))
            }
            Expr::Name { n, .. } => {
                if let Some(rule) = self.script.rule(n) {
                    let holds = self.holds(rule, &Scope::default(), depth + 1);
                    return if holds {
                        Got::Value(Value::Text("yes".to_string()))
                    } else {
                        Got::Absent
                    };
                }
                match field_of(n).map(|field| self.values.resolve(&field)) {
                    Some(Resolved::Value(value)) => Got::Value(value),
                    Some(Resolved::Hidden) => Got::Hidden,
                    Some(Resolved::Absent) => Got::Absent,
                    Some(Resolved::Missing) => Got::Missing,
                    Some(Resolved::Unknown) | None => Got::Unknown,
                }
            }
        }
    }

    pub(crate) fn test(&self, test: &Test, scope: &Scope) -> bool {
        self.holds(test, scope, 0)
    }

    fn holds(&self, test: &Test, scope: &Scope, depth: usize) -> bool {
        if depth > MAX_DEPTH {
            return false;
        }
        let holds = |t: &Test| self.holds(t, scope, depth);
        match test {
            Test::Has { e } => self.has(&scope.put(e), depth),
            Test::Not { c } => !holds(c),
            Test::And { l } => l.iter().all(holds),
            Test::Or { l } => l.iter().any(holds),
            Test::Xor { l } => l.iter().filter(|t| holds(t)).count() == 1,
            Test::Cmp { o, a, b } => self.compare(*o, &scope.put(a), &scope.put(b), depth),
        }
    }

    /// The value has something to show. One the game hides counts, and a
    /// change of 0 does not.
    fn has(&self, e: &Expr, depth: usize) -> bool {
        match self.got(e, depth) {
            Got::Value(Value::Change(0)) | Got::Absent | Got::Missing | Got::Unknown => false,
            Got::Value(Value::Text(s)) => !s.is_empty(),
            Got::Value(value) => !is_pct(e) || value.game_percent().is_some(),
            Got::Hidden => true,
        }
    }

    fn num(&self, e: &Expr, depth: usize) -> Option<f64> {
        match self.got(e, depth) {
            Got::Value(value) if is_pct(e) => value.game_percent().map(whole),
            Got::Value(value) => as_number(&value),
            _ => None,
        }
    }

    fn compare(&self, o: Cmp, a: &Expr, b: &Expr, depth: usize) -> bool {
        let words = |e: &Expr| match self.got(e, depth) {
            Got::Value(value) => Some(as_words(&value).to_lowercase()),
            _ => None,
        };
        let (Some(left), Some(right)) = (words(a), words(b)) else {
            // Something is never the same as nothing.
            return o == Cmp::IsNot && words(a).is_some() != words(b).is_some();
        };
        if o == Cmp::Holds {
            return left.contains(&right);
        }
        let order = match (self.num(a, depth), self.num(b, depth)) {
            (Some(a), Some(b)) => a.partial_cmp(&b),
            (None, None) => Some(left.cmp(&right)),
            // A number has no place before or after a word.
            _ if matches!(o, Cmp::Is | Cmp::IsNot) => Some(left.cmp(&right)),
            _ => None,
        };
        let Some(order) = order else { return false };
        match o {
            Cmp::Under => order == Ordering::Less,
            Cmp::Over => order == Ordering::Greater,
            Cmp::AtMost => order != Ordering::Greater,
            Cmp::AtLeast => order != Ordering::Less,
            Cmp::Is => order == Ordering::Equal,
            Cmp::IsNot => order != Ordering::Equal,
            Cmp::Holds => false,
        }
    }

    /// Hand `read` each field an expression with no inputs reads.
    pub(crate) fn expr_reads(&self, e: &Expr, read: &mut dyn FnMut(&FieldRef)) {
        self.each_read(e, 0, read);
    }

    /// Hand `read` each field a test reads.
    pub(crate) fn test_reads(&self, test: &Test, scope: &Scope, read: &mut dyn FnMut(&FieldRef)) {
        self.each_test_read(test, scope, 0, read);
    }

    fn each_read(&self, e: &Expr, depth: usize, read: &mut dyn FnMut(&FieldRef)) {
        match e {
            Expr::Name { n, .. } => match self.script.rule(n) {
                Some(rule) => self.each_test_read(rule, &Scope::default(), depth + 1, read),
                None => {
                    if let Some(field) = field_of(n) {
                        read(&field);
                    }
                }
            },
            Expr::Math { a, b, .. } => {
                self.each_read(a, depth, read);
                self.each_read(b, depth, read);
            }
            Expr::Str { .. } | Expr::Num { .. } => {}
        }
    }

    fn each_test_read(
        &self,
        test: &Test,
        scope: &Scope,
        depth: usize,
        read: &mut dyn FnMut(&FieldRef),
    ) {
        if depth > MAX_DEPTH {
            return;
        }
        match test {
            Test::Has { e } => self.each_read(&scope.put(e), depth, read),
            Test::Not { c } => self.each_test_read(c, scope, depth, read),
            Test::And { l } | Test::Or { l } | Test::Xor { l } => {
                for t in l {
                    self.each_test_read(t, scope, depth, read);
                }
            }
            Test::Cmp { a, b, .. } => {
                self.each_read(&scope.put(a), depth, read);
                self.each_read(&scope.put(b), depth, read);
            }
        }
    }

    /// The value a color reads: the one it names, or `own`.
    pub(crate) fn ink_value(&self, ink: &Ink, own: Option<&Value>, scope: &Scope) -> Option<Value> {
        match ink {
            Ink::By(_, Some(of)) => match self.get(&scope.put(&Expr::name(of.clone()))) {
                Got::Value(value) => Some(value),
                _ => None,
            },
            _ => own.cloned(),
        }
    }
}

pub(crate) fn is_pct(e: &Expr) -> bool {
    matches!(e, Expr::Name { pct: true, .. })
}

// Game numbers sit far below 2^52.
#[allow(clippy::cast_precision_loss)]
fn whole(n: i64) -> f64 {
    n as f64
}

/// A number as a value, whole when it has no fraction.
fn number(n: f64) -> Value {
    #[allow(clippy::cast_precision_loss)]
    let fits = n.fract() == 0.0 && n.abs() < i64::MAX as f64;
    if fits {
        Value::Num(n as i64)
    } else {
        Value::Decimal {
            text: format!("{n:.2}")
                .trim_end_matches('0')
                .trim_end_matches('.')
                .to_string(),
            value: n,
            max: None,
        }
    }
}

/// The number a value compares and adds up as. An affect that never ends
/// has more ticks left than any number.
fn as_number(value: &Value) -> Option<f64> {
    Some(match value {
        Value::Num(n)
        | Value::Gauge { cur: n, .. }
        | Value::Pct(n)
        | Value::TankHp(n)
        | Value::Level { level: n, .. }
        | Value::Temp { degrees: n, .. }
        | Value::Seconds { secs: n, .. }
        | Value::Member { pct: n, .. }
        | Value::Change(n) => whole(*n),
        Value::Ticks(n) => match n {
            -1 => f64::INFINITY,
            n => whole(*n),
        },
        Value::Decimal { value, .. } => *value,
        Value::Hour(h) => f64::from(*h),
        Value::List(names) => whole(names.len() as i64),
        Value::Text(s) | Value::Slot(s) => return Value::parse_number(s)?.number(),
        Value::Flag
        | Value::Moon { .. }
        | Value::Position(_)
        | Value::Lang(_)
        | Value::Exits { .. }
        | Value::Clock { .. }
        | Value::Styled(_) => return None,
    })
}

/// The words a value compares by, a list as its names.
fn as_words(value: &Value) -> String {
    let names = match value {
        Value::List(_) => value.text(&Format::Names, ""),
        _ => None,
    };
    names.unwrap_or_else(|| usual(value, "yes", false))
}

/// A value with no function after it, as the script draws it. `bare` leaves
/// the sign of a percent out.
fn usual(value: &Value, label: &str, bare: bool) -> String {
    let format = match value {
        Value::Clock { date: false, .. } => Format::Hm,
        Value::Clock { date: true, .. } => Format::Md,
        Value::Position(_) => Format::Word,
        Value::Styled(raw) => return without_codes(raw),
        _ => Format::Value,
    };
    let mut text = value.text(&format, label).unwrap_or_default();
    if !bare && matches!(value, Value::Pct(_) | Value::TankHp(_)) {
        text.push('%');
    }
    text
}

/// The text of a value under its functions, or None when nothing shows.
/// The bars and the chart draw in `render`.
pub(crate) fn text(value: &Value, e: &Expr, fns: &[Fun], label: &str) -> Option<String> {
    let has = |f: &Fun| fns.contains(f);
    let bare = has(&Fun::NoSign);
    let mut out = if is_pct(e) {
        let pct = if has(&Fun::Rounded) {
            value.percent()
        } else {
            value.game_percent()
        }?;
        format!("{pct}{}", if bare { "" } else { "%" })
    } else if has(&Fun::OfMax) {
        of_max(value, fns).unwrap_or_else(|| usual(value, label, bare))
    } else {
        formatted(value, fns, label).unwrap_or_else(|| usual(value, label, bare))
    };
    if out.is_empty() {
        return None;
    }
    if has(&Fun::Upper) {
        out = out.to_uppercase();
    }
    if has(&Fun::Cap) {
        let mut chars = out.chars();
        if let Some(first) = chars.next() {
            out = first.to_uppercase().chain(chars).collect();
        }
    }
    for f in fns {
        if let Fun::Trunc { v } = f {
            out = out.chars().take(usize::from(*v)).collect();
        }
    }
    Some(padded(out, fns, as_number(value).is_none() && !is_pct(e)))
}

/// `text` at the width `pad` asks for, words from the left and numbers from
/// the right.
pub(crate) fn padded(text: String, fns: &[Fun], words: bool) -> String {
    let wide = fns.iter().find_map(|f| match f {
        Fun::Pad { v } => Some(usize::from(*v)),
        _ => None,
    });
    let cells: usize = text.chars().map(crate::wrap::cell_width).sum();
    let gap = " ".repeat(wide.unwrap_or(0).saturating_sub(cells));
    if words {
        text + &gap
    } else {
        gap + &text
    }
}

/// The first function that says how the text is written.
fn formatted(value: &Value, fns: &[Fun], label: &str) -> Option<String> {
    let format = fns.iter().find_map(|f| {
        Some(match f {
            Fun::Max => Format::Max,
            Fun::Short if matches!(value, Value::Position(_)) => Format::Value,
            Fun::Short => Format::Short,
            Fun::Thousands => Format::Thousands,
            Fun::Grouped => Format::Grouped,
            Fun::Names => Format::Names,
            Fun::Seconds => Format::Hms,
            Fun::Full => Format::Value,
            Fun::Unit => Format::Unit,
            Fun::Since => Format::Since,
            Fun::Word => Format::Word,
            Fun::Ampm => Format::Ampm,
            Fun::Name => Format::Name,
            Fun::Icon => Format::Glyph,
            Fun::Game => Format::Game,
            Fun::Label => Format::On,
            Fun::Off => Format::Off,
            Fun::Zero => Format::Zero,
            Fun::PlusMinus => Format::PlusMinus,
            _ => return None,
        })
    })?;
    match (value, &format) {
        (Value::TankHp(pct), Format::Game) => Some(tank_bar(*pct)),
        // The colors of the game's prompt go, whatever the format.
        (Value::Styled(_), _) => None,
        _ => value.text(&format, label),
    }
}

/// `850/900`, both in the number format the functions ask for. None with no
/// max.
fn of_max(value: &Value, fns: &[Fun]) -> Option<String> {
    let (cur, max) = match value {
        Value::Gauge {
            cur,
            max: Some(max),
            ..
        }
        | Value::Seconds {
            secs: cur,
            max: Some(max),
            ..
        } => (Value::Num(*cur), Value::Num(*max)),
        Value::Decimal {
            text,
            value,
            max: Some(max),
        } => (
            Value::Decimal {
                text: text.clone(),
                value: *value,
                max: None,
            },
            number(*max),
        ),
        _ => return None,
    };
    let one = |n: &Value| formatted(n, fns, "").unwrap_or_else(|| usual(n, "", true));
    Some(format!("{}/{}", one(&cur), one(&max)))
}

/// Text with the codes of the game left out.
fn without_codes(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut chars = raw.chars();
    while let Some(c) = chars.next() {
        if c != '\x1b' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('[') => {
                chars.by_ref().find(|c| ('\u{40}'..='\u{7e}').contains(c));
            }
            Some(']') => {
                chars.by_ref().find(|c| matches!(c, '\u{07}' | '\u{9c}'));
            }
            _ => {}
        }
    }
    out
}
