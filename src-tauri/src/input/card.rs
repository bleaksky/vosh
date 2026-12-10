//! A card, the raised block a command answers in. Each of its rows
//! carries the card signal as its background, a true color no theme
//! shows. Both renderers read it the way they read a wash and paint the
//! row in the theme's own card color (`card_field` in the trigger crate,
//! src/terminal/xterm/xtermWash.ts on xterm), so the bytes stay the same
//! on every theme, through reflow and in the scrollback.

use vosh_automation::trigger::CARD_TINT;

/// The widest a paragraph runs before it breaks, in cells.
const TEXT_WIDTH: usize = 74;

const BOLD_YELLOW: &str = "\x1b[1;33m";
const YELLOW: &str = "\x1b[33m";
const DIM: &str = "\x1b[2m";
/// Back to plain text, with the card's background kept.
const PLAIN: &str = "\x1b[22;39m";

/// The rows of one card, built top to bottom.
pub(crate) struct Card {
    rows: Vec<String>,
}

impl Card {
    /// A card titled `title`, with a quiet `note` beside it.
    pub(crate) fn new(title: &str, note: &str) -> Self {
        let head = if note.is_empty() {
            format!("{BOLD_YELLOW}{title}{PLAIN}")
        } else {
            format!("{BOLD_YELLOW}{title}{PLAIN}   {DIM}{note}{PLAIN}")
        };
        Self {
            rows: vec![String::new(), head, String::new()],
        }
    }

    /// An empty row.
    pub(crate) fn gap(mut self) -> Self {
        if self.rows.last().is_some_and(|row| !row.is_empty()) {
            self.rows.push(String::new());
        }
        self
    }

    /// One summary line, as `HELP_TEXT` lays it out: the usage, two or
    /// more spaces, then what it does. A line that carries on from the
    /// one above is all quiet.
    pub(crate) fn usage(mut self, line: &str) -> Self {
        let row = match line.trim_end().split_once("  ") {
            Some((left, right)) if !left.trim().is_empty() => {
                format!("{left}  {DIM}{right}{PLAIN}")
            }
            _ if line.starts_with(' ') => format!("{DIM}{line}{PLAIN}"),
            _ => line.to_string(),
        };
        self.rows.push(row);
        self
    }

    /// A paragraph in the quiet color, broken at words.
    pub(crate) fn text(mut self, text: &str) -> Self {
        let mut line = String::new();
        for word in text.split_whitespace() {
            if !line.is_empty() && line.chars().count() + 1 + word.chars().count() > TEXT_WIDTH {
                self.rows.push(format!("{DIM}{line}{PLAIN}"));
                line.clear();
            }
            if !line.is_empty() {
                line.push(' ');
            }
            line.push_str(word);
        }
        if !line.is_empty() {
            self.rows.push(format!("{DIM}{line}{PLAIN}"));
        }
        self
    }

    /// A labelled row at the foot, such as `Try` or `See also`. `lit`
    /// draws the value in the title's color.
    pub(crate) fn foot(mut self, label: &str, value: &str, lit: bool) -> Self {
        let value = if lit {
            format!("{YELLOW}{value}{PLAIN}")
        } else {
            value.to_string()
        };
        self.rows.push(format!("{DIM}{label:<10}{PLAIN}{value}"));
        self
    }

    /// The lines to echo: a plain empty line, the card, a plain empty
    /// line. An empty row of the card holds a no-break space, since a
    /// renderer paints a row only when it holds text.
    pub(crate) fn lines(self) -> Vec<String> {
        let (r, g, b) = CARD_TINT;
        let open = format!("\x1b[48;2;{r};{g};{b}m");
        let mut rows = self.rows;
        if rows.last().is_some_and(|row| !row.is_empty()) {
            rows.push(String::new());
        }
        let mut out = vec![String::new()];
        out.extend(rows.into_iter().map(|row| {
            if row.is_empty() {
                format!("{open}\u{a0}\x1b[0m")
            } else {
                format!("{open} {row}\x1b[0m")
            }
        }));
        out.push(String::new());
        out
    }
}

/// A list a command prints, as a card. `lines` holds the list as the
/// command built it, a heading and then one indented line for each
/// item. The card takes `title` and `note` in place of the heading, and
/// names the commands in `see` at its foot. What follows ` -> ` or ` = `
/// on a line goes quiet, so the names stand out.
pub(crate) fn list(title: &str, note: &str, lines: &[String], see: &str) -> Vec<String> {
    let rows = lines.get(1..).unwrap_or_default();
    let note = if note.is_empty() {
        rows.len().to_string()
    } else {
        format!("{}, {note}", rows.len())
    };
    let mut card = Card::new(title, &note);
    for line in rows {
        let line = line.strip_prefix("  ").unwrap_or(line);
        let cut = [" -> ", " = "]
            .iter()
            .filter_map(|sep| line.find(sep))
            .min();
        card.rows.push(match cut {
            Some(at) => format!("{}{DIM}{}{PLAIN}", &line[..at], &line[at..]),
            None => line.to_string(),
        });
    }
    card.gap().foot("See also", see, false).lines()
}

/// `line` without its escape sequences, for a test to read.
#[cfg(test)]
pub(crate) fn plain(line: &str) -> String {
    let mut out = String::new();
    let mut chars = line.chars();
    while let Some(c) = chars.next() {
        if c == '\x1b' {
            for e in chars.by_ref() {
                if e == 'm' {
                    break;
                }
            }
        } else if c != '\u{a0}' {
            out.push(c);
        }
    }
    out.trim().to_string()
}
