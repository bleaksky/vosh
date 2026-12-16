//! The private marks that start a region and start and end a lift, and
//! the bytes of a region that carries a lift.

use super::blocks::OpenLift;
use super::output::{escape_end, trailing_line_ends};

/// The private OSC Vosh marks regions with.
pub const MARK_OSC: u32 = 7717;

/// The mark that starts region `gen`, `ESC ] 7717 ; o ; G BEL`.
pub fn mark(gen: u64) -> Vec<u8> {
    format!("\x1b]{MARK_OSC};o;{gen}\x07").into_bytes()
}

/// The mark that starts lift `id`, the prompt a band goes under while
/// your prompt shows lifted: `ESC ] 7717 ; l ; L BEL`.
pub fn lift_start(id: u64) -> Vec<u8> {
    format!("\x1b]{MARK_OSC};l;{id}\x07").into_bytes()
}

/// The mark that ends lift `id`, right after its last visible byte:
/// `ESC ] 7717 ; e ; L BEL`. A repaint writes it again, and a renderer
/// takes the latest one as where the lift ends.
pub fn lift_end(id: u64) -> Vec<u8> {
    format!("\x1b]{MARK_OSC};e;{id}\x07").into_bytes()
}

/// The longest name or group a line mark carries, in bytes.
const MARK_FIELD_BYTES: usize = 120;

/// What made a line mark, which the label beside it names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MarkKind {
    /// A trigger, with its group as the place.
    Trigger,
    /// A preset's trigger, with the preset's id as the place.
    Preset,
    /// The Lua of a trigger, with the trigger's group as the place.
    TriggerLua,
    /// A plugin's Lua, named by the plugin.
    Plugin,
    /// A script's Lua, named by the script.
    Script,
    /// Lua you typed with `#lua`.
    Typed,
}

impl MarkKind {
    fn letter(self) -> char {
        match self {
            Self::Trigger => 't',
            Self::Preset => 'p',
            Self::TriggerLua => 'l',
            Self::Plugin => 's',
            Self::Script => 'c',
            Self::Typed => 'y',
        }
    }
}

/// `text` as one field of a line mark: `%` and `;` and every control
/// character written as `%XX`, so the field never ends the mark or
/// splits it, cut at a character boundary after [`MARK_FIELD_BYTES`].
fn mark_field(text: &str) -> String {
    use std::fmt::Write;
    let mut out = String::new();
    for ch in text.chars() {
        let mut next = String::new();
        if ch == '%' || ch == ';' || ch.is_control() {
            let mut buf = [0u8; 4];
            for b in ch.encode_utf8(&mut buf).bytes() {
                let _ = write!(next, "%{b:02X}");
            }
        } else {
            next.push(ch);
        }
        if out.len() + next.len() > MARK_FIELD_BYTES {
            break;
        }
        out.push_str(&next);
    }
    out
}

/// The mark that starts a line mark, before the first byte of the line
/// it marks: `ESC ] 7717 ; m ; color ; kind ; name ; place BEL`. `color`
/// is `#rrggbb` or the name of one of the sixteen, which a renderer takes
/// from its theme. A line mark has no id. Its start and end come in the
/// bytes of one line, so an end closes the last start, and two lines the
/// same with the same mark stay the same bytes, which a collapsed run
/// needs.
pub fn line_mark_start(color: &str, kind: MarkKind, name: &str, place: &str) -> Vec<u8> {
    format!(
        "\x1b]{MARK_OSC};m;{};{};{};{}\x07",
        mark_field(color),
        kind.letter(),
        mark_field(name),
        mark_field(place)
    )
    .into_bytes()
}

/// The mark that ends the last line mark, right after the last visible
/// byte of the line: `ESC ] 7717 ; n BEL`.
pub fn line_mark_end() -> Vec<u8> {
    format!("\x1b]{MARK_OSC};n\x07").into_bytes()
}

/// `body` with the end mark of lift `id` after its last visible byte, so
/// before the line ends it finishes on. A body that finishes on no line
/// end and on a character other than a space gets one plain space after
/// the mark, so your echo starts a cell later and the band's 4 px reach
/// past the last glyph stays inside that cell instead of under your echo.
pub(crate) fn with_lift_end(body: &[u8], id: u64) -> Vec<u8> {
    let at = trailing_line_ends(body);
    let (shown, ends) = body.split_at(at);
    let mut out = shown.to_vec();
    out.extend(lift_end(id));
    if ends.is_empty() && last_shown_char(shown).is_some_and(|c| c != b' ') {
        out.push(b' ');
    }
    out.extend_from_slice(ends);
    out
}

/// The last byte of `bytes` that shows, escape sequences skipped.
fn last_shown_char(bytes: &[u8]) -> Option<u8> {
    let mut last = None;
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == 0x1b {
            i = escape_end(bytes, i);
            continue;
        }
        if !matches!(bytes[i], b'\r' | b'\n') {
            last = Some(bytes[i]);
        }
        i += 1;
    }
    last
}

/// Region `gen` holding `body`: its mark, then, while it carries a lift,
/// the lift's start when it sits inside the region, the body and the
/// lift's end.
pub(super) fn region_bytes(gen: u64, lift: Option<OpenLift>, body: &[u8]) -> Vec<u8> {
    let mut bytes = mark(gen);
    match lift {
        Some(lift) => {
            if lift.start_inside {
                bytes.extend(lift_start(lift.id));
            }
            bytes.extend(end_lift(body, lift));
        }
        None => bytes.extend_from_slice(body),
    }
    bytes
}

/// `body` with the end mark of `lift` and Lifted's space after it, right
/// before the line ends it finishes on.
pub(super) fn end_lift(body: &[u8], lift: OpenLift) -> Vec<u8> {
    with_lift_end(body, lift.id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_line_mark_carries_its_parts_and_no_field_breaks_it() {
        assert_eq!(
            line_mark_start("magenta", MarkKind::Trigger, "says", "chat"),
            b"\x1b]7717;m;magenta;t;says;chat\x07"
        );
        assert_eq!(line_mark_end(), b"\x1b]7717;n\x07");
        // A semicolon, a percent sign or a control character in a name
        // is written as %XX, so the mark keeps its five fields.
        let mark = line_mark_start("#e0a0ff", MarkKind::Preset, "a;b%c\x07", "");
        assert_eq!(mark, b"\x1b]7717;m;#e0a0ff;p;a%3Bb%25c%07;\x07");
        // A long name is cut, never in the middle of a character.
        let long = "é".repeat(100);
        let mark = String::from_utf8(line_mark_start("red", MarkKind::Plugin, &long, ""))
            .expect("whole characters");
        assert!(mark.len() < 160, "{}", mark.len());
    }
}
