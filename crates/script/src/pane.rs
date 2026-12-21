//! `mud.pane`, the pane a plugin draws. Lua hands Vosh typed blocks,
//! never markup, and Rust checks each one and caps them before they
//! reach the page.

use mlua::{Lua, Result as LuaResult, Table, Value};

use crate::actions::{Action, GaugeMarks, GaugeText, PaneBlock, PaneButton};
use crate::api::{alloc_callback_id, hold};
use crate::api::{capped, with_state};
use crate::color::{pane_color, PaneColor, FORMS};
use crate::limits::{caller, NAME_BYTES, PANE_BLOCKS, PANE_BUTTONS, PANE_LINE_CHARS};
use crate::owner::Owner;
use crate::report::place;

/// A Lua error with `text`.
fn fail<T>(text: impl Into<String>) -> LuaResult<T> {
    Err(mlua::Error::RuntimeError(text.into()))
}

/// `mud.pane(id, title)`. Only a plugin's own `mud` table draws a pane,
/// so the pane belongs to the plugin and goes when the plugin turns off.
/// Returns a handle whose `set` and `meta` fill the pane.
pub(crate) fn mud_pane(
    lua: &Lua,
    owner: Option<&Owner>,
    (id, title): (mlua::String, mlua::String),
) -> LuaResult<Table> {
    let Some(Owner::Plugin(plugin)) = owner else {
        return fail("Only a plugin can draw a pane.");
    };
    let (Some(id), Some(title)) = (capped(&id, NAME_BYTES)?, capped(&title, NAME_BYTES)?) else {
        return fail(format!(
            "A pane id or title holds at most {NAME_BYTES} bytes."
        ));
    };
    if id.trim().is_empty() || title.trim().is_empty() {
        return fail("mud.pane needs an id and a title.");
    }
    with_state(lua, |s| {
        s.queue(Action::Pane {
            plugin: plugin.clone(),
            id: id.clone(),
            title,
        });
        Ok(())
    })?;
    handle(lua, plugin, &id)
}

/// The table `mud.pane` returns, whose `set` and `meta` fill the pane
/// `id` of `plugin`.
fn handle(lua: &Lua, plugin: &str, id: &str) -> LuaResult<Table> {
    let pane = lua.create_table()?;
    let (p, i) = (plugin.to_string(), id.to_string());
    pane.set(
        "set",
        lua.create_function(move |lua, (_, list): (Value, Value)| {
            let Value::Table(list) = list else {
                return fail("pane:set needs a list of blocks.");
            };
            // The functions the buttons of this set run. A set that
            // fails lets them go, so the pane keeps the ones it had.
            let mut held = Vec::new();
            // A color Vosh cannot read draws in its usual color, and the
            // set says so once for the pane.
            let mut notes = Vec::new();
            let blocks = match blocks(lua, &p, &list, &mut held, &mut notes) {
                Ok(blocks) => blocks,
                Err(err) => {
                    with_state(lua, |s| {
                        for id in &held {
                            s.callbacks.remove(id);
                        }
                        Ok(())
                    })?;
                    return Err(err);
                }
            };
            let at = (!notes.is_empty()).then(|| caller(lua)).flatten();
            with_state(lua, |s| {
                let said = s.color_notes.entry((p.clone(), i.clone())).or_default();
                let new: Vec<String> = notes
                    .into_iter()
                    .filter(|(what, _)| said.insert(what.clone()))
                    .map(|(_, note)| note)
                    .collect();
                for note in new {
                    let at = at.as_ref().map(place);
                    let text = match &at {
                        Some(at) => format!("{}:{}: {note}", at.source, at.line),
                        None => note,
                    };
                    s.queue(Action::Error {
                        owner: Owner::Plugin(p.clone()),
                        text,
                        at,
                    });
                }
                s.queue(Action::PaneSet {
                    plugin: p.clone(),
                    id: i.clone(),
                    blocks,
                });
                Ok(())
            })
        })?,
    )?;
    let (p, i) = (plugin.to_string(), id.to_string());
    pane.set(
        "meta",
        lua.create_function(move |lua, (_, text): (Value, Value)| {
            let text = text_of(lua, &text)?.unwrap_or_default();
            with_state(lua, |s| {
                s.queue(Action::PaneMeta {
                    plugin: p.clone(),
                    id: i.clone(),
                    text,
                });
                Ok(())
            })
        })?,
    )?;
    Ok(pane)
}

/// The first [`PANE_BLOCKS`] blocks of `list`, each checked. A longer
/// list notes the drop, so the call ends with a line that says so.
/// `notes` gains a line for each color Vosh could not read.
fn blocks(
    lua: &Lua,
    plugin: &str,
    list: &Table,
    held: &mut Vec<i64>,
    notes: &mut Vec<(String, String)>,
) -> LuaResult<Vec<PaneBlock>> {
    let len = list.raw_len();
    let blocks = (1..=len.min(PANE_BLOCKS))
        .map(|n| block(lua, plugin, n, list.raw_get(n)?, held, notes))
        .collect::<LuaResult<Vec<PaneBlock>>>()?;
    let buttons: usize = blocks
        .iter()
        .map(|block| match block {
            PaneBlock::Buttons(buttons) => buttons.len(),
            _ => 0,
        })
        .sum();
    if buttons > PANE_BUTTONS {
        return fail(format!("A pane holds at most {PANE_BUTTONS} buttons."));
    }
    if len > PANE_BLOCKS {
        with_state(lua, |s| {
            s.drop_blocks();
            Ok(())
        })?;
    }
    Ok(blocks)
}

/// The most values a chart draws. A longer list keeps its newest.
pub(crate) const CHART_VALUES: usize = 240;

/// Block `n` of a list, which holds one of `row`, `gauge`, `chart`,
/// `digits`, `line`, `buttons` or `rule`. `held` gains the function of
/// each button.
fn block(
    lua: &Lua,
    plugin: &str,
    n: usize,
    value: Value,
    held: &mut Vec<i64>,
    notes: &mut Vec<(String, String)>,
) -> LuaResult<PaneBlock> {
    let shape = || {
        format!("Pane block {n} needs one of row, gauge, chart, digits, line, buttons, or rule.")
    };
    let Value::Table(block) = value else {
        return fail(shape());
    };
    let mut pairs = block.pairs::<String, Value>();
    let (Some(pair), None) = (pairs.next(), pairs.next()) else {
        return fail(shape());
    };
    let (kind, value) = pair.map_err(|_| mlua::Error::RuntimeError(shape()))?;
    match (kind.as_str(), value) {
        ("row", Value::Table(row)) => {
            let label = label(lua, n, "row", &row)?;
            let value = text_of(lua, &row.raw_get(2)?)?.unwrap_or_default();
            let color = color_of(n, "color", "row", &row, notes)?;
            Ok(PaneBlock::Row {
                label,
                value,
                color,
            })
        }
        ("gauge", Value::Table(gauge)) => {
            let label = label(lua, n, "gauge", &gauge)?;
            let (Some(value), Some(max)) = (number(&gauge.raw_get(2)?), number(&gauge.raw_get(3)?))
            else {
                return fail(format!(
                    "The gauge in pane block {n} needs a number for its value and its max."
                ));
            };
            let style = gauge_style(lua, n, &gauge)?;
            Ok(PaneBlock::Gauge {
                label,
                value,
                max,
                color: color_of(n, "color", "gauge", &gauge, notes)?,
                track: color_of(n, "track", "gauge", &gauge, notes)?,
                text: gauge_text(lua, &gauge)?,
                bar: style == GaugeStyle::Bar,
                marks: match style {
                    GaugeStyle::Ticks => Some(GaugeMarks::Ticks),
                    GaugeStyle::Dashes => Some(GaugeMarks::Dashes),
                    _ => None,
                },
            })
        }
        ("chart", Value::Table(chart)) => {
            let label = label(lua, n, "chart", &chart)?;
            let needs = || {
                format!("The chart in pane block {n} needs a list of numbers and a max above 0.")
            };
            let (Value::Table(list), Some(max)) =
                (chart.raw_get::<Value>(2)?, number(&chart.raw_get(3)?))
            else {
                return fail(needs());
            };
            if max <= 0.0 {
                return fail(needs());
            }
            let len = list.raw_len();
            let from = len.saturating_sub(CHART_VALUES) + 1;
            let values = (from..=len)
                .map(|at| {
                    number(&list.raw_get(at)?).ok_or_else(|| mlua::Error::RuntimeError(needs()))
                })
                .collect::<LuaResult<Vec<f64>>>()?;
            Ok(PaneBlock::Chart {
                label,
                values,
                max,
                color: color_of(n, "color", "chart", &chart, notes)?,
            })
        }
        ("digits", Value::Table(digits)) => {
            let label = label(lua, n, "digits", &digits)?;
            let value = number(&digits.raw_get(2)?)
                .filter(|v| v.fract() == 0.0 && (-999.0..=9999.0).contains(v));
            let Some(value) = value else {
                return fail(format!(
                    "The digits in pane block {n} need a whole number from -999 to 9999."
                ));
            };
            Ok(PaneBlock::Digits {
                label,
                value: value as i64,
                color: color_of(n, "color", "digits", &digits, notes)?,
            })
        }
        ("line", line) => match text_of(lua, &line)? {
            Some(line) => Ok(PaneBlock::Line(line)),
            None => fail(format!("The line in pane block {n} needs text.")),
        },
        ("buttons", Value::Table(list)) => {
            let len = list.raw_len();
            if len == 0 {
                return fail(format!("The buttons in pane block {n} need a button."));
            }
            // Past the cap the set fails, so no more than one extra reads.
            (1..=len.min(PANE_BUTTONS + 1))
                .map(|at| button(lua, plugin, n, list.raw_get(at)?, held, notes))
                .collect::<LuaResult<_>>()
                .map(PaneBlock::Buttons)
        }
        ("rule", Value::Boolean(true)) => Ok(PaneBlock::Rule),
        _ => fail(shape()),
    }
}

/// The color `item` names under `key`, None when it names none. A value
/// that names no color is None too, so the part draws in its usual
/// color, and `notes` gains a line that says which value it was, under
/// the part and the value, once for each. `kind` says what `item` is,
/// for the line.
fn color_of(
    n: usize,
    key: &str,
    kind: &str,
    item: &Table,
    notes: &mut Vec<(String, String)>,
) -> LuaResult<Option<PaneColor>> {
    let value = item.raw_get::<Value>(key)?;
    if value.is_nil() {
        return Ok(None);
    }
    let color = pane_color(&value);
    if color.is_none() {
        // One line for each value, however many blocks give it.
        let shown = shown(&value);
        let what = format!("{kind} {key} {shown}");
        if !notes.iter().any(|(said, _)| *said == what) {
            notes.push((
                what,
                format!(
                    "The {key} of the {kind} in pane block {n} is {shown}, which is no color, \
                     so it draws in its usual color. A color is {FORMS}."
                ),
            ));
        }
    }
    Ok(color)
}

/// `value` as a line about it names it: text in quotes, a number as
/// written, and anything else by its kind.
fn shown(value: &Value) -> String {
    match value {
        Value::String(text) => format!("\"{}\"", text.to_string_lossy()),
        Value::Integer(n) => n.to_string(),
        Value::Number(n) => n.to_string(),
        Value::Boolean(on) => on.to_string(),
        other => format!("a {}", other.type_name()),
    }
}

/// One button of pane block `n`: its `label`, whether it draws
/// `pressed`, its `color`, and the function `on_click` runs, which Vosh
/// holds for `plugin` under a new click id that `held` gains.
fn button(
    lua: &Lua,
    plugin: &str,
    n: usize,
    value: Value,
    held: &mut Vec<i64>,
    notes: &mut Vec<(String, String)>,
) -> LuaResult<PaneButton> {
    let Value::Table(item) = value else {
        return fail(format!(
            "Each button in pane block {n} needs a table with a label."
        ));
    };
    let Some(label) = text_of(lua, &item.raw_get("label")?)?.filter(|l| !l.trim().is_empty())
    else {
        return fail(format!("A button in pane block {n} needs a label."));
    };
    let pressed = !matches!(
        item.raw_get::<Value>("pressed")?,
        Value::Nil | Value::Boolean(false)
    );
    let color = color_of(n, "color", "button", &item, notes)?;
    let click = match item.raw_get::<Value>("on_click")? {
        Value::Nil => None,
        Value::Function(run) => {
            let key = lua.create_registry_value(run)?;
            let id = alloc_callback_id();
            with_state(lua, |s| {
                hold(s, id, key, Owner::Plugin(plugin.to_string()));
                Ok(())
            })?;
            held.push(id);
            Some(id)
        }
        _ => {
            return fail(format!(
                "The on_click of a button in pane block {n} needs a function."
            ))
        }
    };
    Ok(PaneButton {
        label,
        pressed,
        color,
        click,
    })
}

/// How a gauge draws, from its `style`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum GaugeStyle {
    Line,
    Bar,
    Ticks,
    Dashes,
}

/// How a gauge draws, from its `style`: `bar`, `ticks`, `dashes`, or
/// `line` or nothing named for the thin meter.
fn gauge_style(lua: &Lua, n: usize, gauge: &Table) -> LuaResult<GaugeStyle> {
    match text_of(lua, &gauge.raw_get("style")?)?.as_deref() {
        None | Some("line") => Ok(GaugeStyle::Line),
        Some("bar") => Ok(GaugeStyle::Bar),
        Some("ticks") => Ok(GaugeStyle::Ticks),
        Some("dashes") => Ok(GaugeStyle::Dashes),
        Some(_) => fail(format!(
            "The style of the gauge in pane block {n} needs line, bar, ticks or dashes."
        )),
    }
}

/// What a gauge shows beside its meter, from its `text`: `percent`, or
/// nothing named, for its percent, `value` for its value over its max,
/// `none` for nothing, and any other text as it is.
fn gauge_text(lua: &Lua, gauge: &Table) -> LuaResult<GaugeText> {
    Ok(match text_of(lua, &gauge.raw_get("text")?)? {
        None => GaugeText::Percent,
        Some(text) => match text.as_str() {
            "percent" => GaugeText::Percent,
            "value" => GaugeText::Value,
            "none" => GaugeText::None,
            _ => GaugeText::Own(text),
        },
    })
}

/// The label of a row or gauge, the first item of its table.
fn label(lua: &Lua, n: usize, kind: &str, item: &Table) -> LuaResult<String> {
    match text_of(lua, &item.raw_get(1)?)? {
        Some(label) => Ok(label),
        None => fail(format!("The {kind} in pane block {n} needs a label.")),
    }
}

/// A finite number, from a Lua number. A meter has no use for the
/// precision an integer past 2^53 loses.
#[allow(clippy::cast_precision_loss)]
fn number(value: &Value) -> Option<f64> {
    let n = match value {
        Value::Integer(n) => *n as f64,
        Value::Number(n) => *n,
        _ => return None,
    };
    n.is_finite().then_some(n)
}

/// Text for a pane: a string, or a number as Lua writes it, cut to
/// [`PANE_LINE_CHARS`] characters. None for nil or false, which a row
/// shows as empty. Anything else is an error.
fn text_of(lua: &Lua, value: &Value) -> LuaResult<Option<String>> {
    let text = match value {
        Value::Nil | Value::Boolean(false) => return Ok(None),
        Value::String(text) => text.clone(),
        Value::Integer(_) | Value::Number(_) => match lua.coerce_string(value.clone())? {
            Some(text) => text,
            None => return Ok(None),
        },
        _ => return fail("A pane shows text or numbers."),
    };
    // A character holds four bytes at most, so the head holds the
    // characters the cut keeps, and Rust copies no more than that.
    let bytes = text.as_bytes();
    let head = &bytes[..bytes.len().min(PANE_LINE_CHARS * 4)];
    Ok(Some(
        String::from_utf8_lossy(head)
            .chars()
            .take(PANE_LINE_CHARS)
            .collect(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::error_lines;
    use crate::{ScriptEngine, ScriptOutcome};

    const WEATHER: &str = "weather_pane";

    fn weather() -> Owner {
        Owner::Plugin(WEATHER.into())
    }

    /// Load `code` as the plugin `weather_pane` in `e`.
    fn load(e: &mut ScriptEngine, code: &str) -> ScriptOutcome {
        e.load_script(weather(), "@weather_pane/main.lua", code)
    }

    /// What `blocks`, Lua for a list of blocks, sets on a new pane.
    fn set(blocks: &str) -> ScriptOutcome {
        let mut e = ScriptEngine::new().unwrap();
        load(
            &mut e,
            &format!("local pane = mud.pane('weather', 'Weather') pane:set({blocks})"),
        )
    }

    /// The blocks the one `PaneSet` in `outcome` holds.
    fn blocks_set(outcome: &ScriptOutcome) -> Vec<PaneBlock> {
        let sets: Vec<&Vec<PaneBlock>> = outcome
            .actions
            .iter()
            .filter_map(|action| match action {
                Action::PaneSet { blocks, .. } => Some(blocks),
                _ => None,
            })
            .collect();
        assert_eq!(sets.len(), 1, "{:?}", outcome.actions);
        sets[0].clone()
    }

    fn row(label: &str, value: &str) -> PaneBlock {
        PaneBlock::Row {
            label: label.into(),
            value: value.into(),
            color: None,
        }
    }

    #[test]
    fn a_plugin_draws_a_pane_and_fills_it_in_order() {
        let mut e = ScriptEngine::new().unwrap();
        let loaded = load(
            &mut e,
            "local pane = mud.pane('weather', 'Weather') \
             pane:set({ { row = { 'Sky', 'rainy' } }, { gauge = { 'Health', 1020, 1200 } }, \
                        { line = '{red}It is pitch black ...{reset}' }, { rule = true } }) \
             pane:meta('Coastal North')",
        );
        assert!(!loaded.failed, "{:?}", loaded.actions);
        let (plugin, id) = (WEATHER.to_string(), "weather".to_string());
        assert_eq!(
            loaded.actions,
            vec![
                Action::DropPlugin(plugin.clone()),
                Action::Pane {
                    plugin: plugin.clone(),
                    id: id.clone(),
                    title: "Weather".into(),
                },
                Action::PaneSet {
                    plugin: plugin.clone(),
                    id: id.clone(),
                    blocks: vec![
                        row("Sky", "rainy"),
                        PaneBlock::Gauge {
                            label: "Health".into(),
                            value: 1020.0,
                            max: 1200.0,
                            color: None,
                            track: None,
                            text: GaugeText::Percent,
                            bar: false,
                            marks: None,
                        },
                        PaneBlock::Line("{red}It is pitch black ...{reset}".into()),
                        PaneBlock::Rule,
                    ],
                },
                Action::PaneMeta {
                    plugin,
                    id,
                    text: "Coastal North".into(),
                },
            ]
        );
    }

    #[test]
    fn only_a_plugin_draws_a_pane() {
        const ONLY: &str = "Only a plugin can draw a pane.";
        let mut e = ScriptEngine::new().unwrap();
        let typed = e.eval("mud.pane('weather', 'Weather')", "=#lua");
        assert_eq!(error_lines(&typed), [format!("#lua:1: {ONLY}")]);
        let script = e.load_script(
            Owner::Script("weather.lua".into()),
            "@weather.lua",
            "mud.pane('weather', 'Weather')",
        );
        assert_eq!(error_lines(&script), [format!("weather.lua:1: {ONLY}")]);
        let body = e.run_body(
            &Owner::trigger("rain"),
            "mud.pane('weather', 'Weather')",
            &[],
        );
        assert!(body.failed);
        assert!(error_lines(&body)[0].ends_with(ONLY), "{body:?}");
        for outcome in [typed, script, body] {
            assert!(
                !outcome
                    .actions
                    .iter()
                    .any(|action| matches!(action, Action::Pane { .. })),
                "{:?}",
                outcome.actions
            );
        }
    }

    #[test]
    fn a_pane_needs_an_id_and_a_title() {
        let mut e = ScriptEngine::new().unwrap();
        let blank = load(&mut e, "mud.pane(' ', 'Weather')");
        assert_eq!(
            error_lines(&blank),
            ["weather_pane/main.lua:1: mud.pane needs an id and a title."]
        );
        let long = load(&mut e, "mud.pane(string.rep('w', 4097), 'Weather')");
        assert_eq!(
            error_lines(&long),
            ["weather_pane/main.lua:1: A pane id or title holds at most 4096 bytes."]
        );
    }

    #[test]
    fn a_block_of_the_wrong_shape_is_an_error() {
        for (blocks, line) in [
            (
                "{ { cell = 'x' } }",
                "Pane block 1 needs one of row, gauge, chart, digits, line, buttons, or rule.",
            ),
            (
                "{ { row = { 'Sky', 'rainy' }, line = 'x' } }",
                "Pane block 1 needs one of row, gauge, chart, digits, line, buttons, or rule.",
            ),
            (
                "{ { rule = true }, 'Sky' }",
                "Pane block 2 needs one of row, gauge, chart, digits, line, buttons, or rule.",
            ),
            (
                "{ { gauge = { 'Health', 1020 } } }",
                "The gauge in pane block 1 needs a number for its value and its max.",
            ),
            (
                "{ { gauge = { 'Health', 0/0, 1200 } } }",
                "The gauge in pane block 1 needs a number for its value and its max.",
            ),
            (
                "{ { row = { nil, 'rainy' } } }",
                "The row in pane block 1 needs a label.",
            ),
            (
                "{ { row = { 'Sky', {} } } }",
                "A pane shows text or numbers.",
            ),
            ("'rainy'", "pane:set needs a list of blocks."),
        ] {
            let outcome = set(blocks);
            assert!(outcome.failed, "{blocks}");
            assert_eq!(
                error_lines(&outcome),
                [format!("weather_pane/main.lua:1: {line}")],
                "{blocks}"
            );
        }
    }

    #[test]
    fn a_row_with_no_value_keeps_its_label_and_numbers_become_text() {
        let outcome = set(
            "{ { row = { 'Temperature', nil } }, { row = { 'Language', false } }, \
               { row = { 'Sky', 60 } }, { row = { 1.5, 60.0 } }, { line = 42 } }",
        );
        assert_eq!(
            blocks_set(&outcome),
            [
                row("Temperature", ""),
                row("Language", ""),
                row("Sky", "60"),
                row("1.5", "60.0"),
                PaneBlock::Line("42".into()),
            ]
        );
    }

    #[test]
    fn a_pane_shows_200_blocks_and_says_so_past_them() {
        let outcome = set("(function() local t = {} \
               for i = 1, 201 do t[i] = { line = 'Tolliver' } end return t end)()");
        assert!(!outcome.failed);
        assert_eq!(blocks_set(&outcome).len(), 200);
        assert_eq!(
            error_lines(&outcome),
            ["weather_pane gave a pane more than 200 blocks. Vosh shows the first 200."]
        );
        let full = set("(function() local t = {} \
               for i = 1, 200 do t[i] = { rule = true } end return t end)()");
        assert_eq!(blocks_set(&full).len(), 200);
        assert_eq!(error_lines(&full), Vec::<String>::new());
    }

    #[test]
    fn a_long_line_is_cut_to_500_characters() {
        let outcome = set(
            "{ { line = string.rep('a', 600) }, { line = string.rep('é', 600) }, \
               { row = { string.rep('ü', 501), string.rep('雨', 600) } } }",
        );
        assert_eq!(
            blocks_set(&outcome),
            [
                PaneBlock::Line("a".repeat(500)),
                PaneBlock::Line("é".repeat(500)),
                row(&"ü".repeat(500), &"雨".repeat(500)),
            ]
        );
    }

    #[test]
    fn a_pane_counts_toward_what_one_call_may_queue() {
        let outcome = set("(function() local t = {} \
               for i = 1, 200 do t[i] = { line = string.rep('雨', 500) } end return t end)()");
        // 200 lines of 1,500 bytes pass the 256 KB one call may queue.
        assert!(!outcome
            .actions
            .iter()
            .any(|action| matches!(action, Action::PaneSet { .. })));
        assert_eq!(
            error_lines(&outcome),
            ["weather_pane queued more text than one call may. Vosh dropped what went past the limit."]
        );
    }

    /// Where `DropPlugin` sits in `outcome`, after each timer cancel.
    #[track_caller]
    fn drops_after_release(outcome: &ScriptOutcome) {
        let at = |want: fn(&Action) -> bool| outcome.actions.iter().position(want);
        let drop = at(|a| matches!(a, Action::DropPlugin(name) if name == WEATHER))
            .unwrap_or_else(|| panic!("no DropPlugin in {:?}", outcome.actions));
        let cancel = at(|a| matches!(a, Action::CancelTimer(_)))
            .unwrap_or_else(|| panic!("no release in {:?}", outcome.actions));
        assert!(cancel < drop, "{:?}", outcome.actions);
    }

    #[test]
    fn a_plugin_s_panes_go_with_it_and_a_failed_load_keeps_them() {
        const CODE: &str = "pane = mud.pane('weather', 'Weather') mud.timer(60, function() end)";
        let mut e = ScriptEngine::new().unwrap();
        assert!(!load(&mut e, CODE).failed);
        // A reload that runs to its end ends the old pane first.
        let reloaded = load(&mut e, CODE);
        drops_after_release(&reloaded);
        // One that fails keeps the pane it had and draws none.
        let failed = load(&mut e, "mud.pane('worth', 'Worth') error('typo')");
        assert_eq!(error_lines(&failed), ["weather_pane/main.lua:1: typo"]);
        assert_eq!(failed.actions.len(), 1, "{:?}", failed.actions);
        drops_after_release(&e.unload(&weather()));
        // A stop ends it too.
        assert!(!load(&mut e, CODE).failed);
        let stopped = e.eval_in_plugin(WEATHER, "while true do end");
        assert_eq!(stopped.stopped, [weather()]);
        drops_after_release(&stopped);
    }
    #[test]
    fn a_gauge_draws_ticks_or_dashes_in_place_of_its_meter() {
        let marks: Vec<Option<GaugeMarks>> = gauges(
            "{ { gauge = { 'Hp', 3, 4, style = 'ticks' } }, \
               { gauge = { 'Mp', 3, 4, style = 'dashes' } }, \
               { gauge = { 'Mv', 3, 4 } } }",
        )
        .into_iter()
        .map(|block| match block {
            PaneBlock::Gauge { marks, bar, .. } => {
                assert!(!bar);
                marks
            }
            other => panic!("{other:?}"),
        })
        .collect();
        assert_eq!(
            marks,
            [Some(GaugeMarks::Ticks), Some(GaugeMarks::Dashes), None]
        );
    }

    #[test]
    fn a_chart_keeps_its_newest_values_and_digits_take_four_characters() {
        assert_eq!(
            gauges(
                "{ { chart = { 'Health', { 90, 80, 85 }, 100, color = 'red' } }, \
                      { digits = { 'Tick', 42 } } }"
            ),
            [
                PaneBlock::Chart {
                    label: "Health".into(),
                    values: vec![90.0, 80.0, 85.0],
                    max: 100.0,
                    color: Some(PaneColor::Index(1)),
                },
                PaneBlock::Digits {
                    label: "Tick".into(),
                    value: 42,
                    color: None,
                },
            ]
        );
        let long = gauges(
            "{ { chart = { 'Long', (function() local t = {} for i = 1, 300 do t[i] = i end \
               return t end)(), 300 } } }",
        );
        let PaneBlock::Chart { values, .. } = &long[0] else {
            panic!("{long:?}")
        };
        assert_eq!(values.len(), CHART_VALUES);
        assert_eq!(values[0], 61.0);
        for (code, want) in [
            (
                "{ { chart = { 'Bad', { 1, 'x' }, 10 } } }",
                "The chart in pane block 1 needs a list of numbers and a max above 0.",
            ),
            (
                "{ { chart = { 'Bad', { 1 }, 0 } } }",
                "The chart in pane block 1 needs a list of numbers and a max above 0.",
            ),
            (
                "{ { digits = { 'Big', 12345 } } }",
                "The digits in pane block 1 need a whole number from -999 to 9999.",
            ),
            (
                "{ { digits = { 'Part', 1.5 } } }",
                "The digits in pane block 1 need a whole number from -999 to 9999.",
            ),
        ] {
            let lines = error_lines(&set(code));
            assert!(lines.iter().any(|l| l.contains(want)), "{code}: {lines:?}");
        }
    }

    /// The gauges `code` sets on a pane, as the blocks Vosh queues.
    fn gauges(code: &str) -> Vec<PaneBlock> {
        let mut e = ScriptEngine::new().unwrap();
        let loaded = load(
            &mut e,
            &format!("mud.pane('weather', 'Weather'):set({code})"),
        );
        assert!(!loaded.failed, "{:?}", loaded.actions);
        loaded
            .actions
            .into_iter()
            .find_map(|action| match action {
                Action::PaneSet { blocks, .. } => Some(blocks),
                _ => None,
            })
            .expect("a pane set")
    }

    #[test]
    fn a_gauge_takes_a_color_a_track_and_its_text() {
        let gauge = |color, track, text| PaneBlock::Gauge {
            label: "Beast".into(),
            value: 25.0,
            max: 110.0,
            color,
            track,
            text,
            bar: false,
            marks: None,
        };
        assert_eq!(
            gauges(
                "{ { gauge = { 'Beast', 25, 110, color = '#3b6fd4', track = '#5b2a86', text = 'value' } },                    { gauge = { 'Beast', 25, 110, color = 'bright_blue', track = 208, text = 'novice' } },                    { gauge = { 'Beast', 25, 110, color = '#abc', text = 'none' } },                    { gauge = { 'Beast', 25, 110, text = 'percent' } },                    { gauge = { 'Beast', 25, 110, text = 12 } } }"
            ),
            vec![
                gauge(
                    Some(PaneColor::Rgb(0x3b, 0x6f, 0xd4)),
                    Some(PaneColor::Rgb(0x5b, 0x2a, 0x86)),
                    GaugeText::Value
                ),
                gauge(
                    Some(PaneColor::Index(12)),
                    Some(PaneColor::Index(208)),
                    GaugeText::Own("novice".into())
                ),
                gauge(
                    Some(PaneColor::Rgb(0xaa, 0xbb, 0xcc)),
                    None,
                    GaugeText::None
                ),
                gauge(None, None, GaugeText::Percent),
                gauge(None, None, GaugeText::Own("12".into())),
            ]
        );
    }

    #[test]
    fn a_color_that_names_no_color_draws_as_usual_and_says_so_once() {
        for (code, key, shown) in [
            ("color = 'purplish'", "color", "\"purplish\""),
            ("color = 'abcdeg'", "color", "\"abcdeg\""),
            ("color = '#30101'", "color", "\"#30101\""),
            ("track = '30101'", "track", "\"30101\""),
            ("track = 'bad'", "track", "\"bad\""),
            ("track = 256", "track", "256"),
            ("track = 1.5", "track", "1.5"),
            ("track = true", "track", "true"),
        ] {
            let mut e = ScriptEngine::new().unwrap();
            let out = load(
                &mut e,
                &format!(
                    "pane = mud.pane('weather', 'Weather')\n\
                     pane:set({{ {{ gauge = {{ 'Beast', 25, 110, {code} }} }} }})"
                ),
            );
            let want = format!(
                "weather_pane/main.lua:2: The {key} of the gauge in pane block 1 is {shown}, \
                 which is no color, so it draws in its usual color. A color is an ANSI name like \
                 red, #rrggbb hex, or a palette index from 0 to 255."
            );
            assert_eq!(error_lines(&out), [want], "{code}");
            // The pane still draws, with the part in its usual color.
            assert_eq!(
                gauges_of(&out.actions),
                vec![PaneBlock::Gauge {
                    label: "Beast".into(),
                    value: 25.0,
                    max: 110.0,
                    color: None,
                    track: None,
                    text: GaugeText::Percent,
                    bar: false,
                    marks: None,
                }],
                "{code}"
            );
            // It draws again without a word, and says it once more after a
            // load of the plugin.
            let again = e.eval_in_plugin(
                WEATHER,
                &format!("pane:set({{ {{ gauge = {{ 'Beast', 26, 110, {code} }} }} }})"),
            );
            assert!(
                error_lines(&again).is_empty(),
                "{code}: {:?}",
                error_lines(&again)
            );
            let reloaded = load(
                &mut e,
                &format!(
                    "pane = mud.pane('weather', 'Weather')\n\
                     pane:set({{ {{ gauge = {{ 'Beast', 25, 110, {code} }} }} }})"
                ),
            );
            assert_eq!(error_lines(&reloaded).len(), 1, "{code}");
        }
    }

    #[test]
    fn one_bad_value_in_many_blocks_says_so_once() {
        let out = set("{ { gauge = { 'Beast', 1, 100, track = '#102A1' } }, \
               { gauge = { 'Elf', 2, 100, track = '#102A1' } }, \
               { gauge = { 'Giant', 3, 100, track = '#30101' } } }");
        let lines = error_lines(&out);
        assert_eq!(lines.len(), 2, "{lines:?}");
        assert!(lines[0].contains("pane block 1 is \"#102A1\""), "{lines:?}");
        assert!(lines[1].contains("pane block 3 is \"#30101\""), "{lines:?}");
        assert_eq!(gauges_of(&out.actions).len(), 3);
    }

    #[test]
    fn a_row_and_a_button_with_no_color_still_draw() {
        let out = set("{ { row = { 'Chest', 'Damage', color = 'greenish' } }, \
               { buttons = { { label = 'Go', color = 'purplish' } } } }");
        let lines = error_lines(&out);
        assert_eq!(lines.len(), 2, "{lines:?}");
        assert!(lines[0].contains("The color of the row in pane block 1 is \"greenish\""));
        assert!(lines[1].contains("The color of the button in pane block 2 is \"purplish\""));
        let blocks = gauges_of(&out.actions);
        assert!(
            matches!(&blocks[0], PaneBlock::Row { color: None, .. }),
            "{blocks:?}"
        );
        assert!(
            matches!(&blocks[1], PaneBlock::Buttons(b) if b[0].color.is_none() && b[0].label == "Go"),
            "{blocks:?}"
        );
    }

    #[test]
    fn six_hex_digits_read_as_a_color_without_the_hash() {
        let out = set("{ { gauge = { 'Beast', 25, 110, color = '301016', track = '#30180D' } } }");
        assert!(error_lines(&out).is_empty(), "{:?}", error_lines(&out));
        assert_eq!(
            gauges_of(&out.actions),
            vec![PaneBlock::Gauge {
                label: "Beast".into(),
                value: 25.0,
                max: 110.0,
                color: Some(PaneColor::Rgb(0x30, 0x10, 0x16)),
                track: Some(PaneColor::Rgb(0x30, 0x18, 0x0d)),
                text: GaugeText::Percent,
                bar: false,
                marks: None,
            }]
        );
    }

    /// The blocks of the newest set among `actions`.
    fn gauges_of(actions: &[Action]) -> Vec<PaneBlock> {
        actions
            .iter()
            .rev()
            .find_map(|action| match action {
                Action::PaneSet { blocks, .. } => Some(blocks.clone()),
                _ => None,
            })
            .unwrap_or_default()
    }

    /// The buttons of the newest set among `actions`, in order.
    fn buttons_of(actions: &[Action]) -> Vec<PaneButton> {
        actions
            .iter()
            .rev()
            .find_map(|action| match action {
                Action::PaneSet { blocks, .. } => Some(
                    blocks
                        .iter()
                        .flat_map(|block| match block {
                            PaneBlock::Buttons(buttons) => buttons.clone(),
                            _ => Vec::new(),
                        })
                        .collect(),
                ),
                _ => None,
            })
            .unwrap_or_default()
    }

    /// What `actions` send to the game.
    fn sent(actions: &[Action]) -> Vec<String> {
        actions
            .iter()
            .filter_map(|action| match action {
                Action::Send(text) => Some(text.clone()),
                _ => None,
            })
            .collect()
    }

    /// A pane with a Sneak button that flips its state, sends a command
    /// for each way, and draws itself again.
    const SNEAK: &str = "local pane = mud.pane('weather', 'Weather') \
         local on = false \
         local function draw() \
           pane:set({ { buttons = { \
             { label = 'Sneak', pressed = on, color = '#3b6fd4', on_click = function() \
                 on = not on \
                 mud.send(on and 'sneak' or 'visible') \
                 draw() \
               end }, \
             { label = 'Idle' } } } }) \
         end \
         draw()";

    #[test]
    fn a_click_runs_the_function_of_its_button_and_the_pane_draws_again() {
        let mut e = ScriptEngine::new().unwrap();
        let loaded = load(&mut e, SNEAK);
        assert!(!loaded.failed, "{:?}", loaded.actions);
        let first = buttons_of(&loaded.actions);
        assert_eq!(first.len(), 2);
        assert_eq!(first[0].label, "Sneak");
        assert!(!first[0].pressed);
        assert_eq!(first[0].color, Some(PaneColor::Rgb(0x3b, 0x6f, 0xd4)));
        assert_eq!(first[1].click, None, "a button with no on_click rests");
        let click = first[0].click.expect("a click id");

        let out = e.click_button(click);
        assert_eq!(sent(&out.actions), ["sneak"]);
        let second = buttons_of(&out.actions);
        assert!(second[0].pressed);
        let again = second[0].click.expect("a click id");
        assert_ne!(again, click, "each set gives its buttons new ids");

        // The pane drew again, so the first id names no button now.
        let stale = e.click_button(click);
        assert!(stale.actions.is_empty(), "{:?}", stale.actions);
        let out = e.click_button(again);
        assert_eq!(sent(&out.actions), ["visible"]);
    }

    #[test]
    fn a_click_reaches_no_function_but_a_button_s() {
        let mut e = ScriptEngine::new().unwrap();
        let loaded = load(
            &mut e,
            "mud.timer(60, function() mud.send('from a timer') end) \
             mud.pane('weather', 'Weather'):set({ { buttons = { \
               { label = 'Go', on_click = function() mud.send('go') end } } } })",
        );
        let timer = loaded
            .actions
            .iter()
            .find_map(|action| match action {
                Action::Timer { callback_id, .. } => Some(*callback_id),
                _ => None,
            })
            .expect("a timer");
        assert_eq!(e.click_button(timer).actions, Vec::new());
        assert_eq!(e.click_button(i64::MAX).actions, Vec::new());
        let click = buttons_of(&loaded.actions)[0].click.unwrap();
        assert_eq!(sent(&e.click_button(click).actions), ["go"]);
    }

    #[test]
    fn a_set_that_fails_keeps_the_buttons_the_pane_had() {
        let mut e = ScriptEngine::new().unwrap();
        let loaded = load(
            &mut e,
            "pane = mud.pane('weather', 'Weather') \
             pane:set({ { buttons = { { label = 'Go', on_click = function() mud.send('go') end } } } })",
        );
        let click = buttons_of(&loaded.actions)[0].click.unwrap();
        let held = |e: &ScriptEngine| e.state.cell.lock().unwrap().callbacks.len();
        let before = held(&e);
        for (code, want) in [
            (
                "pane:set({ { buttons = { { label = 'A', on_click = function() end }, { label = '' } } } })",
                "A button in pane block 1 needs a label.",
            ),
            (
                "pane:set({ { buttons = { { label = 'A', on_click = 4 } } } })",
                "The on_click of a button in pane block 1 needs a function.",
            ),
            ("pane:set({ { buttons = {} } })", "The buttons in pane block 1 need a button."),
            (
                "local row = {} for i = 1, 61 do row[i] = { label = 'B', on_click = function() end } end \
                 pane:set({ { buttons = row } })",
                "A pane holds at most 60 buttons.",
            ),
        ] {
            let out = e.eval_in_plugin(WEATHER, code);
            let lines = error_lines(&out);
            assert!(lines.iter().any(|l| l.contains(want)), "{code}: {lines:?}");
            assert_eq!(held(&e), before, "{code} left a function behind");
        }
        assert_eq!(sent(&e.click_button(click).actions), ["go"]);
    }

    #[test]
    fn a_plugin_that_goes_takes_its_buttons_and_clicks_past_ten_a_second_drop() {
        let mut e = ScriptEngine::new().unwrap();
        let loaded = load(
            &mut e,
            "mud.pane('weather', 'Weather'):set({ { buttons = { \
               { label = 'Go', on_click = function() mud.send('go') end } } } })",
        );
        let click = buttons_of(&loaded.actions)[0].click.unwrap();
        let mut ran = 0;
        let mut lines = Vec::new();
        for _ in 0..15 {
            let out = e.click_button(click);
            ran += sent(&out.actions).len();
            lines.extend(error_lines(&out));
        }
        assert_eq!(ran, 10);
        assert_eq!(
            lines,
            ["Vosh runs 10 clicks on your buttons in a second and dropped the rest."]
        );

        e.unload(&weather());
        assert!(e.state.cell.lock().unwrap().pane_buttons.is_empty());
        assert_eq!(e.click_button(click).actions, Vec::new());
    }
    #[test]
    fn a_row_takes_a_color_and_a_gauge_a_bar_style() {
        assert_eq!(
            gauges(
                "{ { row = { 'Chest', 'Damage', color = '#2e7d32' } }, \
                   { row = { 'Legs', 'Dex' } }, \
                   { gauge = { 'Beast', 46, 110, style = 'bar', text = 'value' } }, \
                   { gauge = { 'Elf', 27, 110, style = 'line' } } }"
            ),
            vec![
                PaneBlock::Row {
                    label: "Chest".into(),
                    value: "Damage".into(),
                    color: Some(PaneColor::Rgb(0x2e, 0x7d, 0x32)),
                },
                row("Legs", "Dex"),
                PaneBlock::Gauge {
                    label: "Beast".into(),
                    value: 46.0,
                    max: 110.0,
                    color: None,
                    track: None,
                    text: GaugeText::Value,
                    bar: true,
                    marks: None,
                },
                PaneBlock::Gauge {
                    label: "Elf".into(),
                    value: 27.0,
                    max: 110.0,
                    color: None,
                    track: None,
                    text: GaugeText::Percent,
                    bar: false,
                    marks: None,
                },
            ]
        );
        let mut e = ScriptEngine::new().unwrap();
        let out = load(
            &mut e,
            "mud.pane('weather', 'Weather'):set({ { gauge = { 'Beast', 46, 110, style = 'pill' } } })",
        );
        let lines = error_lines(&out);
        let want = "The style of the gauge in pane block 1 needs line, bar, ticks or dashes.";
        assert!(lines.iter().any(|l| l.contains(want)), "{lines:?}");
    }
}
