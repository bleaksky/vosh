//! The words of the language: the functions, the colors, the bar looks and
//! the styles, each with the name a script writes.

use crate::design::UnderlineStyle;

use super::{Fun, Ink, Look};

/// The words that are part of the language itself, which no block, rule or
/// input can take.
pub(super) const KEYWORDS: [&str; 14] = [
    "if", "else", "end", "right", "new-line", "block", "rule", "and", "or", "xor", "not", "is",
    "has", "on",
];

/// The colors. The first word for a color is the one Vosh writes.
pub(super) const COLORS: &[(&str, Ink)] = &[
    ("red", Ink::Theme(1)),
    ("orange", Ink::Orange),
    ("gold", Ink::Theme(3)),
    ("green", Ink::Theme(2)),
    ("cyan", Ink::Theme(6)),
    ("blue", Ink::Theme(4)),
    ("purple", Ink::Theme(5)),
    ("gray", Ink::Theme(8)),
    ("white", Ink::Theme(15)),
    ("plain", Ink::Plain),
    ("black", Ink::Theme(0)),
    ("light-gray", Ink::Theme(7)),
    ("bright-red", Ink::Theme(9)),
    ("bright-green", Ink::Theme(10)),
    ("bright-gold", Ink::Theme(11)),
    ("bright-blue", Ink::Theme(12)),
    ("bright-purple", Ink::Theme(13)),
    ("bright-cyan", Ink::Theme(14)),
    ("yellow", Ink::Theme(3)),
    ("magenta", Ink::Theme(5)),
    ("grey", Ink::Theme(8)),
];

/// The looks of a bar.
pub(super) const LOOKS: [(&str, Look); 10] = [
    ("blocks", Look::Blocks),
    ("ticks", Look::Ticks),
    ("dashes", Look::Dashes),
    ("braille", Look::Braille),
    ("slats", Look::Slats),
    ("line", Look::Line),
    ("smooth", Look::Smooth),
    ("shade", Look::Shade),
    ("medium", Look::Medium),
    ("braille-thick", Look::BrailleThick),
];

/// The styles, in the order a script writes them.
pub(super) const STYLES: [&str; 7] = [
    "bold",
    "italic",
    "underline",
    "strike",
    "blink",
    "dim",
    "reverse",
];

/// The looks no terminal has, in the order a script writes them. A block,
/// a rule or an input of yours can have one of these names, since scripts
/// from before them may, and then the word is yours.
pub(super) const FORMATS: [&str; 4] = ["tint", "pill", "glow", "flash"];

/// The word between the two colors of a gradient. A name of yours can be
/// this word too.
pub(super) const TO: &str = "to";

/// The word after `glow` for a strong one.
pub(super) const STRONG: &str = "strong";

/// The kinds of underline after `underline`. A single line has no word.
pub(super) const KINDS: [(&str, UnderlineStyle); 4] = [
    ("double", UnderlineStyle::Double),
    ("curly", UnderlineStyle::Curly),
    ("dotted", UnderlineStyle::Dotted),
    ("dashed", UnderlineStyle::Dashed),
];

pub(super) fn kind_word(kind: UnderlineStyle) -> Option<&'static str> {
    KINDS
        .iter()
        .find(|(_, known)| *known == kind)
        .map(|(word, _)| *word)
}

/// The functions with nothing after them.
pub(super) const PLAIN: [(&str, Fun); 25] = [
    ("flip", Fun::Flip),
    ("of-max", Fun::OfMax),
    ("max", Fun::Max),
    ("short", Fun::Short),
    ("thousands", Fun::Thousands),
    ("grouped", Fun::Grouped),
    ("rounded", Fun::Rounded),
    ("no-sign", Fun::NoSign),
    ("upper", Fun::Upper),
    ("cap", Fun::Cap),
    ("names", Fun::Names),
    ("seconds", Fun::Seconds),
    ("full", Fun::Full),
    ("unit", Fun::Unit),
    ("since", Fun::Since),
    ("word", Fun::Word),
    ("ampm", Fun::Ampm),
    ("name", Fun::Name),
    ("icon", Fun::Icon),
    ("game", Fun::Game),
    ("game-color", Fun::GameColor),
    ("label", Fun::Label),
    ("off", Fun::Off),
    ("zero", Fun::Zero),
    ("plus-minus", Fun::PlusMinus),
];

/// The functions with a number, a look, a color or text after them.
pub(super) const WITH: [&str; 8] = [
    "bar", "spark", "inset", "classic", "numbers", "trunc", "pad", "or",
];

/// The function a word names on its own.
pub(super) fn plain(word: &str) -> Option<Fun> {
    PLAIN
        .iter()
        .find(|(name, _)| *name == word)
        .map(|(_, f)| f.clone())
}

/// The word a function with nothing after it writes.
pub(super) fn plain_word(f: &Fun) -> Option<&'static str> {
    PLAIN
        .iter()
        .find(|(_, known)| known == f)
        .map(|(name, _)| *name)
}

/// Every word that can follow a value and that no name of yours can be.
pub(super) fn after_a_value() -> impl Iterator<Item = &'static str> {
    WITH.into_iter()
        .chain(PLAIN.iter().map(|(name, _)| *name))
        .chain(COLORS.iter().map(|(name, _)| *name))
        .chain(STYLES)
        .chain(["by-fullness", "by-tenths", "by-game", "on"])
}

/// A word a part, a rule or an input cannot take.
pub(super) fn reserved(word: &str) -> bool {
    KEYWORDS.contains(&word) || after_a_value().any(|known| known == word)
}

/// The kind of an underline, by its word.
pub(super) mod kind {
    use serde::{Deserialize, Deserializer, Serializer};

    use super::{kind_word, UnderlineStyle, KINDS};

    // Serde hands the field by reference.
    #[allow(clippy::trivially_copy_pass_by_ref)]
    pub(in crate::script) fn serialize<S: Serializer>(
        kind: &UnderlineStyle,
        s: S,
    ) -> Result<S::Ok, S::Error> {
        s.serialize_str(kind_word(*kind).unwrap_or("single"))
    }

    pub(in crate::script) fn deserialize<'de, D: Deserializer<'de>>(
        d: D,
    ) -> Result<UnderlineStyle, D::Error> {
        let word = String::deserialize(d)?;
        Ok(KINDS
            .iter()
            .find(|(known, _)| *known == word)
            .map_or(UnderlineStyle::Single, |(_, kind)| *kind))
    }
}
