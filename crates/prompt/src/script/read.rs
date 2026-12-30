//! Reads a script. A script that does not read gives one [`Problem`], the
//! first, with where it is and what to do about it.

use std::ops::Range;

use serde::Serialize;

use crate::design::{takes_param, BAR_MAX_WIDTH};
use crate::values::{self, CATALOG};

use super::{field_of, words, Arm, Cmp, Def, Expr, Fun, Glow, Ink, Line, Op, Paint, Scale};
use super::{Script, Test, Unit, Val};

/// How many tests, brackets or signs can sit in each other.
const MAX_NEST: usize = 64;

/// Why a script does not read. `at` and `len` count UTF-16 units, as the
/// page counts the text of a field.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Problem {
    pub msg: String,
    pub at: usize,
    pub len: usize,
}

/// A problem at a byte range of the source.
struct Oops {
    msg: String,
    at: Range<usize>,
}

type Read<T> = Result<T, Oops>;

fn oops<T>(msg: impl Into<String>, at: Range<usize>) -> Read<T> {
    Err(Oops {
        msg: msg.into(),
        at,
    })
}

/// Read a script. `known` says whether something outside the catalog
/// supplies a name, such as `mud.set_prompt_var`. A name nothing knows is
/// a problem, so the page can point at a typo. The engine takes every
/// name, since the plugin that sets one may load later.
pub fn read(source: &str, known: &dyn Fn(&str) -> bool) -> Result<Script, Problem> {
    script(source, known).map_err(|e| {
        let units = |range: Range<usize>| source.get(range).map_or(0, |s| s.encode_utf16().count());
        Problem {
            at: units(0..e.at.start),
            len: units(e.at.clone()).max(1),
            msg: e.msg,
        }
    })
}

/// What a name can mean where it is read.
struct Scope<'a> {
    script: &'a Script,
    inputs: &'a [String],
    known: &'a dyn Fn(&str) -> bool,
}

impl Scope<'_> {
    fn has(&self, name: &str) -> bool {
        self.inputs.iter().any(|input| input == name)
            || self.script.block(name).is_some()
            || self.script.rule(name).is_some()
            || field_of(name)
                .is_some_and(|field| values::entry_for(&field).is_some() || (self.known)(name))
    }

    fn names(&self) -> impl Iterator<Item = &str> {
        CATALOG
            .iter()
            .filter(|e| !e.param)
            .map(|e| e.name)
            .chain(self.inputs.iter().map(String::as_str))
            .chain(self.script.defs.iter().filter_map(|def| match def {
                Def::Block { name, .. } | Def::Rule { name, .. } => Some(name.as_str()),
                Def::Note { .. } => None,
            }))
    }
}

/// " Did you mean hp?", or nothing when no word is close.
fn near<'a>(word: &str, words: impl Iterator<Item = &'a str>) -> String {
    let most = match word.chars().count() {
        0..=2 => 1,
        3..=6 => 2,
        _ => 3,
    };
    words
        .map(|known| (distance(word, known), known))
        .min_by_key(|(far, _)| *far)
        .filter(|(far, _)| *far <= most)
        .map_or(String::new(), |(_, known)| {
            format!(" Did you mean {known}?")
        })
}

/// How many letters to add, drop or change to make one word the other.
fn distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.chars().enumerate() {
        let mut corner = row[0];
        row[0] = i + 1;
        for (j, y) in b.iter().enumerate() {
            let change = corner + usize::from(x != *y);
            corner = row[j + 1];
            row[j + 1] = change.min(row[j] + 1).min(corner + 1);
        }
    }
    row[b.len()]
}

// ---------------------------------------------------------------------
// The words inside braces
// ---------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq)]
enum Tok {
    Str(String),
    Hex(Ink),
    Num(f64),
    Word(String),
    Sign(&'static str),
}

#[derive(Debug, Clone)]
struct Token {
    tok: Tok,
    at: Range<usize>,
}

const SIGNS: [&str; 12] = [
    "<=", ">=", "!=", "<", ">", "=", "+", "*", "/", "(", ")", "-",
];

/// Text with the place in the source each of its characters came from,
/// since a joined line leaves some out.
#[derive(Clone, Copy)]
struct Slice<'a> {
    chars: &'a [(char, usize)],
    end: usize,
}

impl Slice<'_> {
    fn part(self, range: Range<usize>) -> Self {
        let end = self.at(range.end);
        Self {
            chars: &self.chars[range],
            end,
        }
    }

    /// Where character `i` starts in the source.
    fn at(self, i: usize) -> usize {
        self.chars.get(i).map_or(self.end, |(_, at)| *at)
    }

    fn get(self, i: usize) -> Option<char> {
        self.chars.get(i).map(|(c, _)| *c)
    }

    fn range(self, range: Range<usize>) -> Range<usize> {
        self.at(range.start)..self.at(range.end)
    }

    fn text(self) -> String {
        self.chars.iter().map(|(c, _)| *c).collect()
    }

    fn len(self) -> usize {
        self.chars.len()
    }
}

fn word_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_' || c == '-'
}

fn lex(s: Slice<'_>) -> Read<Vec<Token>> {
    let mut out = Vec::new();
    let mut i = 0;
    let run = |from: usize, is: &dyn Fn(char) -> bool| {
        let mut j = from;
        while s.get(j).is_some_and(is) {
            j += 1;
        }
        j
    };
    while let Some(c) = s.get(i) {
        let start = i;
        let tok = if c.is_whitespace() {
            i += 1;
            continue;
        } else if c == '"' {
            let mut text = String::new();
            i += 1;
            loop {
                match s.get(i) {
                    None => return oops("This text has no closing quote.", s.range(start..i)),
                    Some('"') => break,
                    Some('\\') if s.get(i + 1).is_some() => {
                        text.extend(s.get(i + 1));
                        i += 2;
                    }
                    Some(c) => {
                        text.push(c);
                        i += 1;
                    }
                }
            }
            i += 1;
            Tok::Str(text)
        } else if c == '#' {
            i = run(i + 1, &|c| c.is_ascii_alphanumeric());
            match Ink::from_word(&s.part(start..i).text()) {
                Some(ink) => Tok::Hex(ink),
                None => {
                    return oops(
                        "Write a color as # and six digits, such as #d75f5f.",
                        s.range(start..i),
                    )
                }
            }
        } else if c.is_ascii_digit() {
            i = run(i, &|c| c.is_ascii_digit());
            if s.get(i) == Some('.') && s.get(i + 1).is_some_and(|c| c.is_ascii_digit()) {
                i = run(i + 1, &|c| c.is_ascii_digit());
            }
            Tok::Num(s.part(start..i).text().parse().unwrap_or(0.0))
        } else if c.is_ascii_alphabetic() || c == '_' {
            i = run(i, &word_char);
            if s.get(i) == Some(':') && s.get(i + 1).is_some_and(|c| word_char(c) && c != '-') {
                i = param_end(s, i + 1);
            }
            if s.get(i) == Some('%') {
                i += 1;
            }
            Tok::Word(s.part(start..i).text())
        } else {
            let here: String = (i..i + 2).filter_map(|j| s.get(j)).collect();
            let Some(sign) = SIGNS.iter().find(|sign| here.starts_with(**sign)) else {
                return oops(format!("Vosh can't read {c} here."), s.range(i..i + 1));
            };
            i += sign.len();
            Tok::Sign(sign)
        };
        out.push(Token {
            tok,
            at: s.range(start..i),
        });
    }
    Ok(out)
}

/// Where the name after a `:` ends. It holds letters, digits, `_` and `.`,
/// and a path of game data can pick from a list in square brackets.
fn param_end(s: Slice<'_>, mut i: usize) -> usize {
    while let Some(c) = s.get(i) {
        if c == '[' {
            let close = (i..s.len()).find(|j| s.get(*j) == Some(']'));
            match close {
                Some(close) => i = close + 1,
                None => break,
            }
        } else if c.is_ascii_alphanumeric() || c == '_' || c == '.' {
            i += 1;
        } else {
            break;
        }
    }
    i
}

struct Reader<'a> {
    toks: Vec<Token>,
    i: usize,
    end: usize,
    scope: &'a Scope<'a>,
    nest: usize,
}

impl<'a> Reader<'a> {
    fn new(s: Slice<'_>, scope: &'a Scope<'a>) -> Read<Self> {
        Ok(Self {
            toks: lex(s)?,
            i: 0,
            end: s.end,
            scope,
            nest: 0,
        })
    }

    fn peek(&self) -> Option<&Token> {
        self.toks.get(self.i)
    }

    fn next(&mut self) -> Option<Token> {
        let token = self.toks.get(self.i).cloned();
        self.i += 1;
        token
    }

    fn word(&self) -> Option<&str> {
        match self.peek() {
            Some(Token {
                tok: Tok::Word(word),
                ..
            }) => Some(word),
            _ => None,
        }
    }

    fn take_word(&mut self, word: &str) -> bool {
        let is = self.word() == Some(word);
        self.i += usize::from(is);
        is
    }

    fn sign(&self, among: &[&'static str]) -> Option<&'static str> {
        match self.peek() {
            Some(Token {
                tok: Tok::Sign(sign),
                ..
            }) if among.contains(sign) => Some(sign),
            _ => None,
        }
    }

    fn take_sign(&mut self, among: &[&'static str]) -> Option<&'static str> {
        let sign = self.sign(among);
        self.i += usize::from(sign.is_some());
        sign
    }

    /// Go one deeper, for as long as the stack holds.
    fn deeper(&mut self) -> Read<()> {
        self.nest += 1;
        if self.nest > MAX_NEST {
            return oops(
                "This is too long. Make a rule from part of it.",
                self.here(),
            );
        }
        Ok(())
    }

    fn here(&self) -> Range<usize> {
        self.peek().map_or(self.end..self.end, |t| t.at.clone())
    }

    /// The source of the token at the cursor, for a message.
    fn shown(&self) -> String {
        match self.peek().map(|t| &t.tok) {
            Some(Tok::Str(s)) => format!("\"{s}\""),
            Some(Tok::Hex(ink)) => ink.to_string(),
            Some(Tok::Num(n)) => n.to_string(),
            Some(Tok::Word(w)) => w.clone(),
            Some(Tok::Sign(s)) => (*s).to_string(),
            None => String::new(),
        }
    }

    // A value ----------------------------------------------------------

    fn atom(&mut self) -> Read<Expr> {
        let shown = self.shown();
        let Some(token) = self.next() else {
            return oops("Something is missing here.", self.end..self.end);
        };
        match token.tok {
            Tok::Str(s) => Ok(Expr::Str { s }),
            Tok::Num(v) => Ok(Expr::Num { v }),
            Tok::Sign("(") => {
                self.deeper()?;
                let e = self.math()?;
                if self.take_sign(&[")"]).is_none() {
                    return oops("This ( has no ).", token.at);
                }
                self.nest -= 1;
                Ok(e)
            }
            Tok::Word(word) => self.name(&word, token.at),
            _ => oops(format!("Write a value here, not {shown}."), token.at),
        }
    }

    /// A name, checked against what Vosh knows.
    fn name(&self, word: &str, at: Range<usize>) -> Read<Expr> {
        let (name, pct) = match word.strip_suffix('%') {
            Some(name) => (name, true),
            None => (word, false),
        };
        // A field is in small letters. What follows its `:` keeps its case.
        let n = match name.split_once(':') {
            Some((head, param)) => format!("{}:{param}", head.to_ascii_lowercase()),
            None => name.to_ascii_lowercase(),
        };
        if !n.contains(':') && takes_param(&n) {
            let sample = match n.as_str() {
                "aff" => "aff:armor",
                "queue" => "queue:bugs",
                "gmcp" => "gmcp:Char.Vitals.hp",
                _ => {
                    return oops(
                        format!("Write a number or a name after {n}, such as {n}:1."),
                        at,
                    )
                }
            };
            return oops(format!("Write a name after {n}, such as {sample}."), at);
        }
        if !self.scope.has(&n) {
            // `hp-5` is one word, so say what the sign needs.
            let glued = n
                .split_once('-')
                .is_some_and(|(left, _)| self.scope.has(left));
            let hint = if glued {
                " Put a space on each side of the minus.".to_string()
            } else {
                near(&n, self.scope.names())
            };
            return oops(format!("Vosh has no value named {n}.{hint}"), at);
        }
        Ok(Expr::Name { n, pct })
    }

    fn math(&mut self) -> Read<Expr> {
        let mut a = self.product()?;
        let nest = self.nest;
        while let Some(sign) = self.take_sign(&["+", "-"]) {
            self.deeper()?;
            let o = if sign == "+" { Op::Add } else { Op::Sub };
            a = Expr::Math {
                o,
                a: Box::new(a),
                b: Box::new(self.product()?),
            };
        }
        self.nest = nest;
        Ok(a)
    }

    fn product(&mut self) -> Read<Expr> {
        let mut a = self.atom()?;
        let nest = self.nest;
        while let Some(sign) = self.take_sign(&["*", "/"]) {
            self.deeper()?;
            let o = if sign == "*" { Op::Mul } else { Op::Div };
            a = Expr::Math {
                o,
                a: Box::new(a),
                b: Box::new(self.atom()?),
            };
        }
        self.nest = nest;
        Ok(a)
    }

    // A test -----------------------------------------------------------

    /// `or` binds least, then `xor`, then `and`.
    fn test(&mut self) -> Read<Test> {
        self.chain(
            "or",
            |r| {
                r.chain(
                    "xor",
                    |r| r.chain("and", Self::one, |l| Test::And { l }),
                    |l| Test::Xor { l },
                )
            },
            |l| Test::Or { l },
        )
    }

    fn chain(
        &mut self,
        word: &str,
        sub: impl Fn(&mut Self) -> Read<Test>,
        join: impl Fn(Vec<Test>) -> Test,
    ) -> Read<Test> {
        let first = sub(self)?;
        if self.word() != Some(word) {
            return Ok(first);
        }
        let mut l = vec![first];
        while self.take_word(word) {
            l.push(sub(self)?);
        }
        Ok(join(l))
    }

    fn one(&mut self) -> Read<Test> {
        const COMPARE: [&str; 6] = ["<", ">", "<=", ">=", "=", "!="];
        if self.take_word("not") {
            self.deeper()?;
            let c = Box::new(self.one()?);
            self.nest -= 1;
            return Ok(Test::Not { c });
        }
        // A bracket holds a test, or the start of some math.
        if self.sign(&["("]).is_some() {
            let (at, nest) = (self.i, self.nest);
            self.deeper()?;
            self.i += 1;
            if let Ok(test) = self.test() {
                if self.take_sign(&[")"]).is_some() {
                    self.nest = nest;
                    let math = self.sign(&COMPARE).is_some()
                        || self.sign(&["+", "-", "*", "/"]).is_some()
                        || matches!(self.word(), Some("is" | "has"));
                    if !math {
                        return Ok(test);
                    }
                }
            }
            (self.i, self.nest) = (at, nest);
        }
        let a = self.math()?;
        let o = if let Some(sign) = self.take_sign(&COMPARE) {
            match sign {
                "<" => Cmp::Under,
                ">" => Cmp::Over,
                "<=" => Cmp::AtMost,
                ">=" => Cmp::AtLeast,
                "=" => Cmp::Is,
                _ => Cmp::IsNot,
            }
        } else if self.take_word("is") {
            if self.take_word("not") {
                Cmp::IsNot
            } else {
                Cmp::Is
            }
        } else if self.take_word("has") {
            Cmp::Holds
        } else {
            return Ok(Test::Has { e: a });
        };
        Ok(Test::Cmp {
            o,
            a,
            b: self.math()?,
        })
    }

    fn whole_test(mut self) -> Read<Test> {
        let test = self.test()?;
        if self.peek().is_some() {
            return oops(
                format!(
                    "Vosh can't use {} here. Join two tests with and, or or xor.",
                    self.shown()
                ),
                self.here(),
            );
        }
        Ok(test)
    }

    // A value and its look ---------------------------------------------

    fn value(mut self) -> Read<Val> {
        let mut val = Val {
            e: self.math()?,
            fns: Vec::new(),
            st: Paint::default(),
        };
        while self.peek().is_some() {
            if self.style(&mut val.st)? {
                continue;
            }
            let f = self.fun()?;
            val.fns.push(f);
        }
        Ok(val)
    }

    /// The look of a right edge, which takes no function.
    fn look(mut self) -> Read<Paint> {
        let mut st = Paint::default();
        while self.peek().is_some() {
            if !self.style(&mut st)? {
                return oops(
                    format!("Vosh can't use {} here.", self.shown()),
                    self.here(),
                );
            }
        }
        Ok(st)
    }

    /// A color word or number at the cursor, `red` or `#d75f5f`.
    fn fixed_ink(&mut self) -> Option<Ink> {
        let ink = match &self.peek()?.tok {
            Tok::Hex(ink) => ink.clone(),
            Tok::Word(word) => Ink::from_word(word)?,
            _ => return None,
        };
        self.i += 1;
        Some(ink)
    }

    /// Any color at the cursor. One a value picks can name the value,
    /// `by-fullness hp`.
    fn ink(&mut self) -> Read<Option<Ink>> {
        if let Some(ink) = self.fixed_ink() {
            return Ok(Some(ink));
        }
        let Some(scale) = self.word().and_then(Scale::from_word) else {
            return Ok(None);
        };
        self.i += 1;
        let of = match self.word() {
            Some(word)
                if !words::reserved(word)
                    && !words::FORMATS.contains(&word)
                    && word != words::TO
                    && self.scope.script.block(word).is_none() =>
            {
                let word = word.to_string();
                let at = self.here();
                self.i += 1;
                match self.name(&word, at.clone())? {
                    Expr::Name { n, pct: false } => Some(n),
                    _ => return oops("Write the value with no % here.", at),
                }
            }
            _ => None,
        };
        Ok(Some(Ink::By(scale, of)))
    }

    /// The second color of a gradient at the cursor, `to #ffcc00`.
    fn second_ink(&mut self) -> Read<Option<Ink>> {
        if self.word() != Some(words::TO) || self.scope.script.block(words::TO).is_some() {
            return Ok(None);
        }
        let at = self.here();
        self.i += 1;
        match self.fixed_ink() {
            None => oops("Write a color after to, such as gold or #ffcc00.", at),
            ink => Ok(ink),
        }
    }

    /// Take a look no terminal has at the cursor, `tint`, `glow strong`.
    fn format(&mut self, st: &mut Paint) -> bool {
        let Some(word) = self.word().map(str::to_string) else {
            return false;
        };
        if !words::FORMATS.contains(&word.as_str()) || self.scope.script.block(&word).is_some() {
            return false;
        }
        self.i += 1;
        match word.as_str() {
            "tint" => st.tint = true,
            "pill" => st.pill = true,
            "flash" => st.flash = true,
            _ => {
                let strong = self.take_word(words::STRONG);
                st.glow = Some(if strong { Glow::Strong } else { Glow::Soft });
            }
        }
        true
    }

    /// Take a color or a style at the cursor.
    fn style(&mut self, st: &mut Paint) -> Read<bool> {
        let from = self.here();
        if !self.look_word(st)? {
            return Ok(false);
        }
        if usize::from(st.reverse) + usize::from(st.tint) + usize::from(st.pill) > 1 {
            return oops("Use only one of reverse, tint and pill.", from);
        }
        Ok(true)
    }

    fn look_word(&mut self, st: &mut Paint) -> Read<bool> {
        if let Some(ink) = self.ink()? {
            st.fg = Some(ink);
            st.fg_to = self.second_ink()?;
            return Ok(true);
        }
        if self.format(st) {
            return Ok(true);
        }
        let at = self.here();
        let Some(word) = self.word().map(str::to_string) else {
            return Ok(false);
        };
        let flag = match word.as_str() {
            "on" => {
                self.i += 1;
                let Some(ink) = self.ink()? else {
                    return oops("Write a color after on.", at);
                };
                st.bg = Some(ink);
                st.bg_to = self.second_ink()?;
                return Ok(true);
            }
            "underline" => {
                self.i += 1;
                let kind = self.word().and_then(|word| {
                    words::KINDS
                        .iter()
                        .find(|(known, _)| *known == word)
                        .map(|(_, kind)| *kind)
                });
                self.i += usize::from(kind.is_some());
                st.underline = Some(Line {
                    kind: kind.unwrap_or_default(),
                    ink: self.fixed_ink(),
                });
                return Ok(true);
            }
            "bold" => &mut st.bold,
            "italic" => &mut st.italic,
            "strike" => &mut st.strike,
            "blink" => &mut st.blink,
            "dim" => &mut st.dim,
            "reverse" => &mut st.reverse,
            _ => return Ok(false),
        };
        *flag = true;
        self.i += 1;
        Ok(true)
    }

    /// A whole number after `word`, from 1 to `most`.
    fn number(&mut self, word: &str, most: u16) -> Read<Option<u16>> {
        let Some(Token {
            tok: Tok::Num(n),
            at,
        }) = self.peek().cloned()
        else {
            return Ok(None);
        };
        self.i += 1;
        if n.fract() != 0.0 || n < 1.0 || n > f64::from(most) {
            return oops(format!("{word} takes a whole number from 1 to {most}."), at);
        }
        Ok(Some(n as u16))
    }

    fn fun(&mut self) -> Read<Fun> {
        let at = self.here();
        let Some(word) = self.word().map(str::to_string) else {
            return oops(format!("Vosh can't use {} here.", self.shown()), at);
        };
        self.i += 1;
        if let Some(f) = words::plain(&word) {
            return Ok(f);
        }
        let wide = u16::from(BAR_MAX_WIDTH);
        Ok(match word.as_str() {
            "bar" => {
                let width = self.number(&word, wide)?.map(|w| w as u8);
                let look = self.word().and_then(|word| {
                    words::LOOKS
                        .iter()
                        .find(|(known, _)| *known == word)
                        .map(|(_, look)| *look)
                });
                self.i += usize::from(look.is_some());
                Fun::Bar { width, look }
            }
            "spark" => Fun::Spark {
                width: self.number(&word, wide)?.map(|w| w as u8),
            },
            "inset" => Fun::Inset {
                width: self.number(&word, wide)?.map(|w| w as u8),
            },
            "classic" => Fun::Classic {
                width: self.number(&word, wide)?.map(|w| w as u8),
            },
            "numbers" => match self.ink()? {
                Some(ink) => Fun::Numbers { ink },
                None => return oops("Write a color after numbers.", at),
            },
            "trunc" | "pad" => {
                let Some(v) = self.number(&word, 500)? else {
                    return oops(format!("{word} needs a number after it."), at);
                };
                if word == "trunc" {
                    Fun::Trunc { v }
                } else {
                    Fun::Pad { v }
                }
            }
            "or" => match self.next().map(|t| t.tok) {
                Some(Tok::Str(s)) => Fun::Or { s },
                _ => return oops("Write the words to show in quotes after or.", at),
            },
            _ => return self.own_block(word, at),
        })
    }

    /// A block of yours after a value, with a value for each input after
    /// the first.
    fn own_block(&mut self, word: String, at: Range<usize>) -> Read<Fun> {
        let scope = self.scope;
        let Some((inputs, _)) = scope.script.block(&word) else {
            let blocks = scope.script.defs.iter().filter_map(|def| match def {
                Def::Block { name, .. } => Some(name.as_str()),
                _ => None,
            });
            let mut all: Vec<&str> = blocks.collect();
            for word in words::after_a_value().chain(words::FORMATS) {
                all.push(word);
            }
            let hint = near(&word, all.into_iter());
            return oops(format!("Vosh doesn't know the word {word}.{hint}"), at);
        };
        let mut args = Vec::new();
        for i in 1..inputs.len() {
            if self.peek().is_none() {
                let rest = inputs[i..].join(" and ");
                return oops(format!("{word} also needs {rest}."), at);
            }
            args.push(self.atom()?);
        }
        Ok(Fun::Block { name: word, args })
    }
}

// ---------------------------------------------------------------------
// The lines
// ---------------------------------------------------------------------

/// The first word inside braces, and where the rest starts.
fn head(inner: Slice<'_>) -> (String, usize) {
    let start = (0..inner.len())
        .find(|i| !inner.get(*i).is_some_and(char::is_whitespace))
        .unwrap_or(inner.len());
    let end = (start..inner.len())
        .find(|i| !inner.get(*i).is_some_and(word_char))
        .unwrap_or(inner.len());
    (inner.part(start..end).text(), end)
}

/// The inside of the only thing on a line, when that is an `if`, an
/// `else`, an `end` or a note.
fn alone(line: Slice<'_>) -> Option<Range<usize>> {
    let text = line.text();
    let body = text.trim();
    let inner = body.strip_prefix('{')?.strip_suffix('}')?;
    if inner.contains(['{', '}']) {
        return None;
    }
    let first = inner.trim_start();
    let word = first.split(|c| !word_char(c)).next().unwrap_or_default();
    let block = first.starts_with('#')
        || matches!(word, "if" | "else")
        || (word == "end" && first.trim_end() == "end");
    if !block {
        return None;
    }
    let from = line.chars.iter().position(|(c, _)| *c == '{')? + 1;
    Some(from..from + inner.chars().count())
}

/// An `if` being read.
struct Open {
    arms: Vec<Arm>,
    other: Option<Vec<Unit>>,
    /// The `{if …}` stood on a line of its own, so its lines sit deeper.
    alone: bool,
    at: Range<usize>,
}

struct Body<'a> {
    scope: &'a Scope<'a>,
    top: Vec<Unit>,
    open: Vec<Open>,
}

impl Body<'_> {
    fn list(&mut self) -> &mut Vec<Unit> {
        match self.open.last_mut() {
            None => &mut self.top,
            Some(open) => match &mut open.other {
                Some(other) => other,
                None => {
                    // An open `if` always has its first arm.
                    let last = open.arms.len() - 1;
                    &mut open.arms[last].units
                }
            },
        }
    }

    fn push(&mut self, unit: Unit) {
        push(self.list(), unit);
    }

    /// Read what sits in one pair of braces. `at` is the braces too.
    fn tag(&mut self, inner: Slice<'_>, at: Range<usize>, alone: bool) -> Read<()> {
        let text = inner.text();
        let text = text.trim();
        if text.is_empty() {
            return oops("Write a value between the braces.", at);
        }
        if let Some(note) = text.strip_prefix('#') {
            self.push(Unit::Note {
                s: note.trim().to_string(),
                own: alone,
            });
            return Ok(());
        }
        let (word, end) = head(inner);
        let rest = inner.part(end..inner.len());
        match word.as_str() {
            "if" => {
                if self.open.len() >= MAX_NEST {
                    return oops("There are too many ifs inside each other.", at);
                }
                let test = Reader::new(rest, self.scope)?.whole_test()?;
                self.open.push(Open {
                    arms: vec![Arm {
                        test,
                        units: Vec::new(),
                    }],
                    other: None,
                    alone,
                    at,
                });
            }
            "else" => {
                let (then, if_end) = head(rest);
                let test = if then == "if" {
                    let rest = rest.part(if_end..rest.len());
                    Some(Reader::new(rest, self.scope)?.whole_test()?)
                } else if rest.text().trim().is_empty() {
                    None
                } else {
                    return oops("Write else alone, or else if and a test.", at);
                };
                let Some(open) = self.open.last_mut() else {
                    return oops("This else has no if before it.", at);
                };
                if open.other.is_some() {
                    return oops("This if already has an else.", at);
                }
                match test {
                    Some(test) => open.arms.push(Arm {
                        test,
                        units: Vec::new(),
                    }),
                    None => open.other = Some(Vec::new()),
                }
            }
            "end" if rest.text().trim().is_empty() => {
                let Some(open) = self.open.pop() else {
                    return oops("This end has no if before it.", at);
                };
                self.push(Unit::If {
                    arms: open.arms,
                    other: open.other,
                });
            }
            "right" => {
                let st = Reader::new(rest, self.scope)?.look()?;
                self.push(Unit::Right { st });
            }
            "new-line" if rest.text().trim().is_empty() => self.push(Unit::Nl),
            _ => {
                let val = Reader::new(inner, self.scope)?.value()?;
                self.push(match val {
                    Val {
                        e: Expr::Str { s },
                        fns,
                        st,
                    } if fns.is_empty() => Unit::Text { s, st },
                    val => Unit::Val(val),
                });
            }
        }
        Ok(())
    }

    fn line(&mut self, line: Slice<'_>, last: bool) -> Read<()> {
        if let Some(inner) = alone(line) {
            let at = line.range(inner.start - 1..inner.end + 1);
            return self.tag(line.part(inner), at, true);
        }
        let cut = 2 * self.open.iter().filter(|open| open.alone).count();
        let mut i = (0..line.len().min(cut))
            .find(|i| line.get(*i) != Some(' '))
            .unwrap_or(line.len().min(cut));
        let mut text = String::new();
        while let Some(c) = line.get(i) {
            if matches!(c, '{' | '}') && line.get(i + 1) == Some(c) {
                text.push(c);
                i += 2;
                continue;
            }
            if c != '{' {
                text.push(c);
                i += 1;
                continue;
            }
            self.plain(&mut text);
            let mut close = i + 1;
            let mut quoted = false;
            while let Some(c) = line.get(close) {
                match c {
                    '\\' if quoted => close += 1,
                    '"' => quoted = !quoted,
                    '}' if !quoted => break,
                    _ => {}
                }
                close += 1;
            }
            if close >= line.len() {
                return oops(
                    "This { has no }. To show a {, type {{.",
                    line.range(i..line.len()),
                );
            }
            self.tag(line.part(i + 1..close), line.range(i..close + 1), false)?;
            i = close + 1;
        }
        self.plain(&mut text);
        if !last {
            self.push(Unit::Nl);
        }
        Ok(())
    }

    fn plain(&mut self, text: &mut String) {
        self.push(Unit::Text {
            s: std::mem::take(text),
            st: Paint::default(),
        });
    }
}

/// Add a unit, and join text to the text before it in the same look, unless
/// that look has ends of its own.
pub(super) fn push(list: &mut Vec<Unit>, unit: Unit) {
    if let Unit::Text { s, st } = &unit {
        if s.is_empty() {
            return;
        }
        if let Some(Unit::Text {
            s: before,
            st: look,
        }) = list.last_mut()
        {
            if look == st && !st.has_ends() {
                before.push_str(s);
                return;
            }
        }
    }
    list.push(unit);
}

/// The source with its joined lines put together, each character with
/// where it came from.
fn join(source: &str, range: Range<usize>) -> Vec<(char, usize)> {
    let mut out = Vec::new();
    let mut at = range.start;
    while at < range.end {
        let rest = &source[at..range.end];
        if let Some(next) = rest.strip_prefix("\\\n") {
            at += 2 + (next.len() - next.trim_start_matches([' ', '\t']).len());
            continue;
        }
        let Some(c) = rest.chars().next() else { break };
        // A file edited on Windows ends its lines with both.
        if c != '\r' {
            out.push((c, at));
        }
        at += c.len_utf8();
    }
    out
}

fn body(source: &str, range: Range<usize>, scope: &Scope<'_>) -> Read<Vec<Unit>> {
    let chars = join(source, range.clone());
    let all = Slice {
        chars: &chars,
        end: range.end,
    };
    let mut body = Body {
        scope,
        top: Vec::new(),
        open: Vec::new(),
    };
    let mut start = 0;
    loop {
        let end = (start..all.len()).find(|i| all.get(*i) == Some('\n'));
        body.line(all.part(start..end.unwrap_or(all.len())), end.is_none())?;
        match end {
            Some(end) => start = end + 1,
            None => break,
        }
    }
    match body.open.pop() {
        Some(open) => oops("This if has no {end}.", open.at),
        None => Ok(body.top),
    }
}

/// Where the line from `at` ends, with the lines a `\` joins to it.
fn line_end(source: &str, at: usize) -> usize {
    let mut from = at;
    loop {
        match source[from..].find('\n') {
            None => return source.len(),
            Some(end) if source[..from + end].trim_end_matches('\r').ends_with('\\') => {
                from += end + 1;
            }
            Some(end) => return from + end,
        }
    }
}

/// `block name(inputs) = ` or `rule name = ` at the start of a line.
struct Head<'a> {
    block: bool,
    name: &'a str,
    name_at: Range<usize>,
    inputs: Vec<String>,
    /// Where what follows the `=` starts.
    then: usize,
}

/// The word a line that names something starts with.
pub(super) fn names_something(line: &str) -> Option<&'static str> {
    ["block", "rule"].into_iter().find(|word| {
        line.strip_prefix(word)
            .is_some_and(|rest| rest.starts_with(' '))
    })
}

fn def_head(source: &str, at: usize, end: usize) -> Option<Head<'_>> {
    let line = &source[at..end];
    let word = names_something(line)?;
    let block = word == "block";
    let rest = line[word.len()..].trim_start();
    let name_at = at + (line.len() - rest.len());
    let len = rest.find(|c| !word_char(c)).unwrap_or(rest.len());
    let name = &rest[..len];
    if !name.starts_with(|c: char| c.is_ascii_alphabetic()) {
        return None;
    }
    let mut after = &rest[len..];
    let mut inputs = Vec::new();
    if block {
        if let Some(open) = after.strip_prefix('(') {
            let close = open.find(')')?;
            inputs = open[..close]
                .split(',')
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| !s.is_empty())
                .collect();
            after = &open[close + 1..];
        }
    }
    let then = after.trim_start().strip_prefix('=')?;
    let then = then.strip_prefix(' ').unwrap_or(then);
    Some(Head {
        block,
        name,
        name_at: name_at..name_at + len,
        inputs,
        then: end - then.len(),
    })
}

fn script(source: &str, known: &dyn Fn(&str) -> bool) -> Read<Script> {
    let mut script = Script::default();
    let mut at = 0;
    // Notes and empty lines count as part of the names above the prompt
    // only when another name follows.
    let mut notes = Vec::new();
    let mut from = 0;
    while from < source.len() {
        let end = line_end(source, from);
        let next = (end + 1).min(source.len());
        let line = source[from..end].trim();
        if let Some(head) = def_head(source, from, end) {
            script.defs.append(&mut notes);
            let def = define(source, &head, end, &script, known)?;
            script.defs.push(def);
            at = next;
        } else if let Some(note) = line
            .strip_prefix("{#")
            .and_then(|note| note.strip_suffix('}'))
            .filter(|note| !note.contains(['{', '}']))
        {
            notes.push(Def::Note {
                s: note.trim().to_string(),
            });
        } else if !line.is_empty() || script.defs.is_empty() && notes.is_empty() {
            break;
        } else if notes.is_empty() {
            // The empty line under the last name.
            at = next;
        }
        if next == from {
            break;
        }
        from = next;
    }
    let scope = Scope {
        script: &script,
        inputs: &[],
        known,
    };
    let units = body(source, at..source.len(), &scope)?;
    script.units = units;
    Ok(script)
}

fn define(
    source: &str,
    head: &Head<'_>,
    end: usize,
    script: &Script,
    known: &dyn Fn(&str) -> bool,
) -> Read<Def> {
    let name = head.name.to_ascii_lowercase();
    if words::reserved(&name)
        || values::entry(&name).is_some()
        || script.block(&name).is_some()
        || script.rule(&name).is_some()
    {
        return oops(
            format!("The name {name} is already in use. Choose another name."),
            head.name_at.clone(),
        );
    }
    // An input stands where a value does, so only the words that build a
    // test clash with one.
    if let Some(input) = head.inputs.iter().enumerate().find_map(|(i, input)| {
        let word = input.starts_with(|c: char| c.is_ascii_alphabetic())
            && !input.contains(|c| !word_char(c));
        let twice = head.inputs[..i].contains(input);
        (!word || twice || words::KEYWORDS.contains(&input.as_str())).then_some(input)
    }) {
        return oops(
            format!("An input can't be named {input}. Choose another name."),
            head.name_at.clone(),
        );
    }
    let scope = Scope {
        script,
        inputs: &head.inputs,
        known,
    };
    Ok(if head.block {
        Def::Block {
            name,
            inputs: head.inputs.clone(),
            units: body(source, head.then..end, &scope)?,
        }
    } else {
        let chars = join(source, head.then..end);
        let all = Slice { chars: &chars, end };
        Def::Rule {
            name,
            test: Reader::new(all, &scope)?.whole_test()?,
        }
    })
}
