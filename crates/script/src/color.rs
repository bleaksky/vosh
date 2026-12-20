//! Colors a plugin names: the color of a gauge and `mud.blend`.

use mlua::{Lua, Result as LuaResult, Value};
use vosh_automation::trigger::readable::{parse_hex, xterm256};

/// A color a plugin picked for part of its pane.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PaneColor {
    /// An exact color, drawn as given under every theme.
    Rgb(u8, u8, u8),
    /// A 256 palette index. The first sixteen follow your theme.
    Index(u8),
}

/// The sixteen ANSI names in slot order, as `{red}` spells them.
const NAMES: [&str; 16] = [
    "black",
    "red",
    "green",
    "yellow",
    "blue",
    "magenta",
    "cyan",
    "white",
    "bright_black",
    "bright_red",
    "bright_green",
    "bright_yellow",
    "bright_blue",
    "bright_magenta",
    "bright_cyan",
    "bright_white",
];

/// What a color may be, for an error to say.
pub(crate) const FORMS: &str =
    "an ANSI name like red, #rrggbb hex, or a palette index from 0 to 255";

/// A color from Lua: an ANSI name, `#rrggbb` or `#rgb` hex, six hex
/// digits with no `#`, or a whole number from 0 to 255. None for
/// anything else.
pub(crate) fn pane_color(value: &Value) -> Option<PaneColor> {
    match value {
        Value::Integer(n) => u8::try_from(*n).ok().map(PaneColor::Index),
        Value::String(text) => {
            let text = text.to_str().ok()?;
            let text = text.trim();
            if let Some(slot) = NAMES.iter().position(|name| *name == text) {
                return u8::try_from(slot).ok().map(PaneColor::Index);
            }
            // Six digits read as hex without the `#` too. Three do not,
            // since short words like `bad` spell hex.
            let hex = text
                .strip_prefix('#')
                .or_else(|| (text.len() == 6).then_some(text))?;
            parse_hex(hex).map(|(r, g, b)| PaneColor::Rgb(r, g, b))
        }
        _ => None,
    }
}

/// The exact color `value` names, for a blend: hex, or an index past the
/// sixteen your theme sets.
fn exact(value: &Value) -> Option<(u8, u8, u8)> {
    match pane_color(value)? {
        PaneColor::Rgb(r, g, b) => Some((r, g, b)),
        PaneColor::Index(n) => xterm256(n),
    }
}

/// `mud.blend(a, b, t)`. The color `t` of the way from `a` to `b`, as
/// `#rrggbb`, with `t` held between 0 and 1. It blends in Oklab, so red
/// to green passes through yellow and not through brown.
pub(crate) fn mud_blend(_: &Lua, (from, to, amount): (Value, Value, Value)) -> LuaResult<String> {
    let fail = |text: &str| Err(mlua::Error::RuntimeError(text.into()));
    let (Some(from), Some(to)) = (exact(&from), exact(&to)) else {
        return fail(
            "mud.blend needs two colors, each #rrggbb hex or a palette index from 16 to 255. \
             A theme color has no fixed value to blend.",
        );
    };
    #[allow(clippy::cast_precision_loss)]
    let amount = match amount {
        Value::Integer(n) => n as f64,
        Value::Number(n) if n.is_finite() => n,
        _ => return fail("mud.blend needs a number from 0 to 1 for how far to blend."),
    }
    .clamp(0.0, 1.0);
    let (from, to) = (to_oklab(from), to_oklab(to));
    let mix = [0, 1, 2].map(|i| from[i] + (to[i] - from[i]) * amount);
    let (red, green, blue) = from_oklab(mix);
    Ok(format!("#{red:02x}{green:02x}{blue:02x}"))
}

fn to_linear(c: u8) -> f64 {
    let v = f64::from(c) / 255.0;
    if v <= 0.04045 {
        v / 12.92
    } else {
        ((v + 0.055) / 1.055).powf(2.4)
    }
}

#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
fn from_linear(v: f64) -> u8 {
    let v = v.clamp(0.0, 1.0);
    let s = if v <= 0.003_130_8 {
        v * 12.92
    } else {
        1.055 * v.powf(1.0 / 2.4) - 0.055
    };
    (s * 255.0).round() as u8
}

/// Björn Ottosson's Oklab, from sRGB.
fn to_oklab((red, green, blue): (u8, u8, u8)) -> [f64; 3] {
    let (red, green, blue) = (to_linear(red), to_linear(green), to_linear(blue));
    let long = (0.412_221_470_8 * red + 0.536_332_536_3 * green + 0.051_445_992_9 * blue).cbrt();
    let mid = (0.211_903_498_2 * red + 0.680_699_545_1 * green + 0.107_396_956_6 * blue).cbrt();
    let short = (0.088_302_461_9 * red + 0.281_718_837_6 * green + 0.629_978_700_5 * blue).cbrt();
    [
        0.210_454_255_3 * long + 0.793_617_785_0 * mid - 0.004_072_046_8 * short,
        1.977_998_495_1 * long - 2.428_592_205_0 * mid + 0.450_593_709_9 * short,
        0.025_904_037_1 * long + 0.782_771_766_2 * mid - 0.808_675_766_0 * short,
    ]
}

fn from_oklab([light, green_red, blue_yellow]: [f64; 3]) -> (u8, u8, u8) {
    let long = (light + 0.396_337_777_4 * green_red + 0.215_803_757_3 * blue_yellow).powi(3);
    let mid = (light - 0.105_561_345_8 * green_red - 0.063_854_172_8 * blue_yellow).powi(3);
    let short = (light - 0.089_484_177_5 * green_red - 1.291_485_548_0 * blue_yellow).powi(3);
    (
        from_linear(4.076_741_662_1 * long - 3.307_711_591_3 * mid + 0.230_969_929_2 * short),
        from_linear(-1.268_438_004_6 * long + 2.609_757_401_1 * mid - 0.341_319_396_5 * short),
        from_linear(-0.004_196_086_3 * long - 0.703_418_614_7 * mid + 1.707_614_701_0 * short),
    )
}

#[cfg(test)]
mod tests {
    use crate::test_support::error_lines;
    use crate::ScriptEngine;

    fn eval(code: &str) -> Vec<String> {
        let mut e = ScriptEngine::new().unwrap();
        let out = e.eval(code, "#lua");
        error_lines(&out)
    }

    #[test]
    fn blend_gives_the_ends_and_a_yellow_middle_for_red_to_green() {
        assert_eq!(
            eval(
                "assert(mud.blend('#ff0000', '#00ff00', 0) == '#ff0000') \
             assert(mud.blend('#ff0000', '#00ff00', 1) == '#00ff00') \
             assert(mud.blend('#ff0000', '#00ff00', 7) == '#00ff00') \
             assert(mud.blend('#f00', 46, -1) == '#ff0000')"
            ),
            Vec::<String>::new()
        );
        // The middle is light and warm, with red and green both well up
        // and little blue, where a blend in sRGB gives #808000.
        assert_eq!(
            eval(
            "local mid = mud.blend('#ff0000', '#00ff00', 0.5) \
             local r, g, b = tonumber(mid:sub(2, 3), 16), tonumber(mid:sub(4, 5), 16), tonumber(mid:sub(6, 7), 16) \
             assert(r > 150 and g > 150 and b < 80, mid)"
        ),
            Vec::<String>::new()
        );
    }

    #[test]
    fn blend_refuses_a_theme_color_and_a_bad_amount() {
        for code in [
            "mud.blend('red', '#00ff00', 0.5)",
            "mud.blend(3, '#00ff00', 0.5)",
            "mud.blend('#ff0000', 'ff', 0.5)",
        ] {
            let lines = eval(code);
            assert!(
                lines
                    .iter()
                    .any(|l| l.contains("mud.blend needs two colors")),
                "{code}: {lines:?}"
            );
        }
        let lines = eval("mud.blend('#ff0000', '#00ff00', 'half')");
        assert!(
            lines.iter().any(|l| l.contains("number from 0 to 1")),
            "{lines:?}"
        );
    }
}
