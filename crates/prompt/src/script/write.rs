//! Writes a script as text, so it reads back as the same script.

use std::fmt::Write as _;

use super::read::names_something;
use super::{words, Cmp, Def, Expr, Fun, Glow, Ink, Look, Op, Paint, Script, Test, Unit, Val};

/// A line longer than this wraps with a `\` before the first piece that
/// would pass [`WRAP`].
const LONG: usize = 78;
const WRAP: usize = 66;

/// Write a script as text.
pub fn write(script: &Script) -> String {
    let mut out = String::new();
    for def in &script.defs {
        match def {
            Def::Block {
                name,
                inputs,
                units,
            } => {
                let inputs = if inputs.is_empty() {
                    String::new()
                } else {
                    format!("({})", inputs.join(", "))
                };
                let mut body = flat(units);
                keep_line(&mut body);
                let _ = writeln!(out, "block {name}{inputs} = {body}");
            }
            Def::Rule { name, test } => {
                let _ = writeln!(out, "rule {name} = {}", write_test(test, false));
            }
            Def::Note { s } => {
                let _ = writeln!(out, "{{# {s}}}");
            }
        }
    }
    let named = !out.is_empty();
    if named {
        out.push('\n');
    }
    // A name above the prompt takes the empty line under it, so a prompt
    // that starts with one writes it as a word.
    let mut units = script.units.as_slice();
    let mut row = Vec::new();
    if named && units.first() == Some(&Unit::Nl) {
        row.push("{new-line}".to_string());
        units = &units[1..];
    }
    let mut body = String::new();
    lines(&mut body, row, units, 0);
    // The last block ends its line only when something follows it.
    if body.ends_with('\n') && units.last().is_some_and(|last| *last != Unit::Nl) {
        body.pop();
    }
    // Text that reads as a name above the prompt goes in quotes, and so
    // do spaces alone on the line under the names, which reads as empty.
    let first = body.split('\n').next().unwrap_or("");
    if named && !first.is_empty() && first.trim().is_empty() {
        let _ = write!(out, "{{\"{first}\"}}");
        out.push_str(&body[first.len()..]);
    } else if let Some(word) = names_something(&body) {
        let _ = write!(out, "{{\"{word}\"}}");
        out.push_str(&body[word.len()..]);
    } else {
        out.push_str(&body);
    }
    out
}

/// Every way through this `if` ends its line, so it can take lines of its
/// own in the script.
fn blocky(unit: &Unit) -> bool {
    match unit {
        Unit::If { arms, other } => {
            arms.iter().all(|arm| ends(&arm.units)) && other.as_deref().map_or(true, ends)
        }
        _ => false,
    }
}

/// What [`lines`] writes for these units ends at the start of a line.
fn ends(units: &[Unit]) -> bool {
    let at_start = units.iter().fold(true, |at_start, unit| match unit {
        Unit::Nl => true,
        Unit::Note { own: true, .. } => at_start,
        unit => at_start && blocky(unit),
    });
    at_start && !units.is_empty()
}

/// Write units as lines, after what `row` holds of the first one.
fn lines(out: &mut String, mut row: Vec<String>, units: &[Unit], depth: usize) {
    let pad = "  ".repeat(depth);
    for unit in units {
        match unit {
            Unit::Nl => {
                end_row(out, &mut row, depth, true);
                out.push('\n');
            }
            Unit::Note { s, own: true } if row.is_empty() => {
                let _ = writeln!(out, "{pad}{{# {s}}}");
            }
            Unit::If { arms, other } if row.is_empty() && blocky(unit) => {
                for (i, arm) in arms.iter().enumerate() {
                    let word = if i == 0 { "if" } else { "else if" };
                    let _ = writeln!(out, "{pad}{{{word} {}}}", write_test(&arm.test, false));
                    lines(out, Vec::new(), &arm.units, depth + 1);
                }
                if let Some(other) = other {
                    let _ = writeln!(out, "{pad}{{else}}");
                    lines(out, Vec::new(), other, depth + 1);
                }
                let _ = writeln!(out, "{pad}{{end}}");
            }
            unit => row.push(write_unit(unit)),
        }
    }
    end_row(out, &mut row, depth, false);
}

/// Put one line out, wrapped when it is long. A line that wraps keeps the
/// space at the start of a piece on the line before it.
fn end_row(out: &mut String, row: &mut Vec<String>, depth: usize, more: bool) {
    // A line with only a note adds no line to the prompt, so one that does
    // holds empty text too.
    let note = row.iter().any(|piece| piece.starts_with("{# "));
    if note
        && row
            .iter()
            .all(|p| p.starts_with("{# ") || p.trim().is_empty())
    {
        row.push("{\"\"}".to_string());
    }
    let Some(last) = row.last_mut() else { return };
    if more {
        keep_line(last);
    }
    let wide = |s: &str| s.chars().count();
    let long = row.iter().map(|s| wide(s)).sum::<usize>() > LONG;
    let pad = "  ".repeat(depth);
    out.push_str(&pad);
    let mut at = wide(&pad);
    for (i, piece) in row.iter().enumerate() {
        let wraps = long && i > 0 && at + wide(piece) > WRAP;
        if wraps && !piece.starts_with(char::is_whitespace) && !out.ends_with('\\') {
            out.push_str("\\\n");
            out.push_str(&pad);
            out.push_str("  ");
            at = wide(&pad) + 2;
        }
        out.push_str(piece);
        at += wide(piece);
    }
    row.clear();
}

/// Quote a `\` at the end of a line, which would join the next line to it.
fn keep_line(line: &mut String) {
    let kept = line.trim_end_matches('\\').len();
    if kept < line.len() {
        let quoted = "\\\\".repeat(line.len() - kept);
        line.truncate(kept);
        let _ = write!(line, "{{\"{quoted}\"}}");
    }
}

/// Units on one line, for a part and an `if` inside a line.
fn flat(units: &[Unit]) -> String {
    units.iter().map(write_unit).collect()
}

fn write_unit(unit: &Unit) -> String {
    match unit {
        Unit::Text { s, st } => {
            let look = write_paint(st);
            if look.is_empty() {
                s.replace('{', "{{").replace('}', "}}")
            } else {
                format!("{{{} {}}}", quoted(s), look.join(" "))
            }
        }
        Unit::Val(val) => write_val(val),
        Unit::If { arms, other } => {
            let mut out = String::new();
            for (i, arm) in arms.iter().enumerate() {
                let word = if i == 0 { "if" } else { "else if" };
                let _ = write!(
                    out,
                    "{{{word} {}}}{}",
                    write_test(&arm.test, false),
                    flat(&arm.units)
                );
            }
            if let Some(other) = other {
                let _ = write!(out, "{{else}}{}", flat(other));
            }
            out.push_str("{end}");
            out
        }
        Unit::Nl => "{new-line}".to_string(),
        Unit::Right { st } => {
            let mut words = vec!["right".to_string()];
            words.extend(write_paint(st));
            format!("{{{}}}", words.join(" "))
        }
        Unit::Note { s, .. } => format!("{{# {s}}}"),
    }
}

/// What a block shows of its script: the value, or the test of an `if`.
pub(crate) fn write_head(unit: &Unit) -> String {
    match unit {
        Unit::Val(val) => write_val(val),
        Unit::If { arms, .. } => arms.first().map_or(String::new(), |arm| {
            format!("{{if {}}}", write_test(&arm.test, false))
        }),
        _ => String::new(),
    }
}

/// `{hp bar 10 red}`.
pub(crate) fn write_val(val: &Val) -> String {
    let mut words = vec![top(&val.e)];
    for f in &val.fns {
        write_fun(&mut words, f);
    }
    words.extend(write_paint(&val.st));
    format!("{{{}}}", words.join(" "))
}

fn write_fun(words: &mut Vec<String>, f: &Fun) {
    let mut sized = |word: &str, width: Option<u8>| {
        words.push(word.to_string());
        words.extend(width.map(|w| w.to_string()));
    };
    match f {
        Fun::Bar { width, look } => {
            sized("bar", *width);
            words.extend(look.map(|look| look_word(look).to_string()));
        }
        Fun::Spark { width } => sized("spark", *width),
        Fun::Inset { width } => sized("inset", *width),
        Fun::Classic { width } => sized("classic", *width),
        Fun::Numbers { ink } => words.push(format!("numbers {ink}")),
        Fun::Trunc { v } => words.push(format!("trunc {v}")),
        Fun::Pad { v } => words.push(format!("pad {v}")),
        Fun::Or { s } => words.push(format!("or {}", quoted(s))),
        Fun::Block { name, args } => {
            words.push(name.clone());
            words.extend(args.iter().map(write_expr));
        }
        plain => words.extend(words::plain_word(plain).map(str::to_string)),
    }
}

fn look_word(look: Look) -> &'static str {
    words::LOOKS
        .iter()
        .find(|(_, known)| *known == look)
        .map_or("blocks", |(word, _)| word)
}

fn write_paint(st: &Paint) -> Vec<String> {
    let mut out = Vec::new();
    let ink = |ink: &Ink, to: &Option<Ink>| match to {
        Some(to) => format!("{ink} {} {to}", words::TO),
        None => ink.to_string(),
    };
    out.extend(st.fg.as_ref().map(|fg| ink(fg, &st.fg_to)));
    out.extend(
        st.bg
            .as_ref()
            .map(|bg| format!("on {}", ink(bg, &st.bg_to))),
    );
    for style in words::STYLES {
        let on = match style {
            "bold" => st.bold,
            "italic" => st.italic,
            "strike" => st.strike,
            "blink" => st.blink,
            "dim" => st.dim,
            "reverse" => st.reverse,
            _ => {
                if let Some(line) = &st.underline {
                    let kind = words::kind_word(line.kind).map(str::to_string);
                    let ink = line.ink.as_ref().map(Ink::to_string);
                    out.push(style.to_string());
                    out.extend(kind.into_iter().chain(ink));
                }
                false
            }
        };
        if on {
            out.push(style.to_string());
        }
    }
    for format in words::FORMATS {
        let on = match format {
            "tint" => st.tint,
            "pill" => st.pill,
            "flash" => st.flash,
            _ => st.glow.is_some(),
        };
        if on {
            out.push(format.to_string());
        }
        if format == "glow" && st.glow == Some(Glow::Strong) {
            out.push(words::STRONG.to_string());
        }
    }
    out
}

fn quoted(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""))
}

/// An expression, with brackets around math.
fn write_expr(e: &Expr) -> String {
    match e {
        Expr::Math { .. } => format!("({})", top(e)),
        e => top(e),
    }
}

/// An expression that needs no brackets where it stands.
fn top(e: &Expr) -> String {
    match e {
        Expr::Str { s } => quoted(s),
        Expr::Num { v } => v.to_string(),
        Expr::Name { n, pct } => format!("{n}{}", if *pct { "%" } else { "" }),
        Expr::Math { o, a, b } => {
            let sign = match o {
                Op::Add => '+',
                Op::Sub => '-',
                Op::Mul => '*',
                Op::Div => '/',
            };
            format!("{} {sign} {}", write_expr(a), write_expr(b))
        }
    }
}

/// A test, in brackets when it joins others inside another.
pub(super) fn write_test(test: &Test, inside: bool) -> String {
    let (word, l) = match test {
        Test::Has { e } => return write_expr(e),
        Test::Cmp { o, a, b } => {
            let word = match o {
                Cmp::Under => "<",
                Cmp::Over => ">",
                Cmp::AtMost => "<=",
                Cmp::AtLeast => ">=",
                Cmp::Is => "is",
                Cmp::IsNot => "is not",
                Cmp::Holds => "has",
            };
            return format!("{} {word} {}", top(a), top(b));
        }
        Test::Not { c } => {
            let one = matches!(**c, Test::Has { .. } | Test::Not { .. });
            let c = write_test(c, false);
            return if one {
                format!("not {c}")
            } else {
                format!("not ({c})")
            };
        }
        Test::And { l } => (" and ", l),
        Test::Xor { l } => (" xor ", l),
        Test::Or { l } => (" or ", l),
    };
    let all: Vec<String> = l.iter().map(|t| write_test(t, true)).collect();
    let all = all.join(word);
    if inside {
        format!("({all})")
    } else {
        all
    }
}
