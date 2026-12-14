//! Color tokens in a trigger template. You write `{red}`, `{bold_red}`,
//! `{fg:244}`, `{bg:17}`, `{#ff8800}`, `{bg#102030}` and `{reset}`, and
//! the trigger saves the color codes they stand for. The Settings form
//! does the same (src/automation/colorTokens.ts), and both read their
//! cases from fixtures/color-tokens/cases.json, so a trigger you make
//! with `#trigger` saves what the form would.

use std::sync::OnceLock;

use regex::{Captures, Regex};

/// The named tokens and the codes they stand for.
const NAMED: &[(&str, &str)] = &[
    ("reset", "\x1b[0m"),
    ("bold", "\x1b[1m"),
    ("dim", "\x1b[2m"),
    ("underline", "\x1b[4m"),
    ("black", "\x1b[30m"),
    ("red", "\x1b[31m"),
    ("green", "\x1b[32m"),
    ("yellow", "\x1b[33m"),
    ("blue", "\x1b[34m"),
    ("magenta", "\x1b[35m"),
    ("cyan", "\x1b[36m"),
    ("white", "\x1b[37m"),
    ("bright_black", "\x1b[90m"),
    ("bright_red", "\x1b[91m"),
    ("bright_green", "\x1b[92m"),
    ("bright_yellow", "\x1b[93m"),
    ("bright_blue", "\x1b[94m"),
    ("bright_magenta", "\x1b[95m"),
    ("bright_cyan", "\x1b[96m"),
    ("bright_white", "\x1b[97m"),
    ("bold_red", "\x1b[1;31m"),
    ("bold_green", "\x1b[1;32m"),
    ("bold_yellow", "\x1b[1;33m"),
    ("bold_blue", "\x1b[1;34m"),
    ("bold_magenta", "\x1b[1;35m"),
    ("bold_cyan", "\x1b[1;36m"),
    ("bold_white", "\x1b[1;37m"),
];

fn regex(pattern: &str) -> Regex {
    Regex::new(pattern).unwrap_or_else(|e| panic!("token pattern {pattern} does not compile, {e}"))
}

fn fg_256() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| regex(r"\{fg:(\d+)\}"))
}
fn bg_256() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| regex(r"\{bg:(\d+)\}"))
}
fn fg_hex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| regex(r"\{#([0-9a-fA-F]{3,6})\}"))
}
fn bg_hex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| regex(r"\{bg#([0-9a-fA-F]{3,6})\}"))
}
fn name() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| regex(r"\{([a-z_]+)\}"))
}
fn sgr_fg_256() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| regex(r"\x1b\[38;5;(\d+)m"))
}
fn sgr_bg_256() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| regex(r"\x1b\[48;5;(\d+)m"))
}
fn sgr_fg_rgb() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| regex(r"\x1b\[38;2;(\d+);(\d+);(\d+)m"))
}
fn sgr_bg_rgb() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| regex(r"\x1b\[48;2;(\d+);(\d+);(\d+)m"))
}

/// The red, green and blue of a hex color of three or six digits.
fn hex_rgb(hex: &str) -> Option<(u8, u8, u8)> {
    let six: String = match hex.len() {
        3 => hex.chars().flat_map(|c| [c, c]).collect(),
        6 => hex.to_string(),
        _ => return None,
    };
    let n = u32::from_str_radix(&six, 16).ok()?;
    let [_, r, g, b] = n.to_be_bytes();
    Some((r, g, b))
}

/// A channel the codes name, held to 0 through 255.
fn channel(digits: &str) -> u8 {
    digits
        .parse::<u64>()
        .map_or(u8::MAX, |n| u8::try_from(n).unwrap_or(u8::MAX))
}

/// `template` with each token it holds turned into the color code it
/// stands for. Text that is no token, and codes already in it, stay.
pub fn colorize(template: &str) -> String {
    let out = fg_256().replace_all(template, "\x1b[38;5;${1}m");
    let out = bg_256().replace_all(&out, "\x1b[48;5;${1}m");
    let out = fg_hex().replace_all(&out, |c: &Captures| {
        hex_rgb(&c[1]).map_or_else(
            || c[0].to_string(),
            |(r, g, b)| format!("\x1b[38;2;{r};{g};{b}m"),
        )
    });
    let out = bg_hex().replace_all(&out, |c: &Captures| {
        hex_rgb(&c[1]).map_or_else(
            || c[0].to_string(),
            |(r, g, b)| format!("\x1b[48;2;{r};{g};{b}m"),
        )
    });
    let out = name().replace_all(&out, |c: &Captures| {
        NAMED
            .iter()
            .find(|(name, _)| *name == &c[1])
            .map_or_else(|| c[0].to_string(), |(_, code)| (*code).to_string())
    });
    out.into_owned()
}

/// `raw` with each color code a token stands for turned back into the
/// token, so a saved template reads as you wrote it. Codes no token
/// stands for stay.
pub fn decolorize(raw: &str) -> String {
    let mut out = raw.to_string();
    for (name, code) in NAMED {
        out = out.replace(code, &format!("{{{name}}}"));
    }
    let out = sgr_fg_256().replace_all(&out, "{fg:${1}}");
    let out = sgr_bg_256().replace_all(&out, "{bg:${1}}");
    let hex = |c: &Captures| {
        format!(
            "#{:02x}{:02x}{:02x}",
            channel(&c[1]),
            channel(&c[2]),
            channel(&c[3])
        )
    };
    let out = sgr_fg_rgb().replace_all(&out, |c: &Captures| format!("{{{}}}", hex(c)));
    let out = sgr_bg_rgb().replace_all(&out, |c: &Captures| format!("{{bg{}}}", hex(c)));
    out.into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(serde::Deserialize)]
    struct Cases {
        colorize: Vec<(String, String)>,
        decolorize: Vec<(String, String)>,
    }

    fn cases() -> Cases {
        serde_json::from_str(include_str!("../../../../fixtures/color-tokens/cases.json"))
            .expect("the token cases parse")
    }

    #[test]
    fn colorize_turns_each_token_into_its_code_as_the_form_does() {
        for (template, raw) in cases().colorize {
            assert_eq!(colorize(&template), raw, "{template:?}");
        }
    }

    #[test]
    fn decolorize_turns_each_code_back_into_its_token_as_the_form_does() {
        for (raw, template) in cases().decolorize {
            assert_eq!(decolorize(&raw), template, "{raw:?}");
        }
    }

    #[test]
    fn a_template_reads_back_as_you_wrote_it() {
        for template in [
            "flies {red}$1{reset}",
            "{#8fa7d9}$0{reset}",
            "{fg:244}a{bg#102030}b",
        ] {
            assert_eq!(decolorize(&colorize(template)), template);
        }
    }
}
