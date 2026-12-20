//! The commands that change your aliases, triggers and groups, and
//! the macro recorder that saves what you type as an alias.

use vosh_automation::trigger::{
    HexColor, HighlightStyle, MatchMode, NamedColor, Trigger, TriggerAction, TriggerPattern,
};

use super::slash::parse_braced_pattern;
use super::target::is_target_keyword;
use super::{split_first_word, InputResult};
use crate::profile::live::Profile;
use crate::session::connection::{Connection, MacroRecorder};
use crate::session::switches::Hold;

pub(super) fn slash_alias(profile: &mut Profile, c: &Connection, args: &str) -> InputResult {
    let (name, expansion) = split_first_word(args);
    // Braces keep the commands in them for the alias, as in TinTin.
    let expansion = super::slash::unbrace(expansion);
    if name.is_empty() {
        return InputResult::error("usage #alias <name> <expansion>");
    }
    if expansion.is_empty() {
        return InputResult::error("usage #alias <name> <expansion>");
    }
    // Reserved target keywords and existing quick-keys can't be
    // shadowed — the input pipeline checks both before alias
    // expansion, so an alias with the same name would silently never
    // fire.
    if is_target_keyword(name) {
        return InputResult::error(format!("alias {name} rejected: a target keyword"));
    }
    if c.target.quick_keys.iter().any(|q| q.name == name) {
        return InputResult::error(format!("alias {name} rejected: quick key {name} exists"));
    }
    let label = crate::script::define_alias(profile, c.stop_key, name, expansion);
    InputResult::echo_line(format!("alias {label} set"))
}

/// `#unalias <name> [group]`. With a group it removes the alias of that
/// name in that group. Without one it removes the alias of that name in
/// no group, or the only alias of that name, and asks for the group
/// when more than one group holds the name.
pub(super) fn slash_unalias(profile: &mut Profile, args: &str) -> InputResult {
    let (name, group) = split_first_word(args.trim());
    if name.is_empty() {
        return InputResult::error("usage #unalias <name> [group]");
    }
    let group = Some(group.trim()).filter(|g| !g.is_empty());
    let found = profile.aliases.named(name);
    let target = match group {
        Some(group) => profile.aliases.get_in(Some(group), name),
        None => profile
            .aliases
            .get_in(None, name)
            .or_else(|| (found.len() == 1).then(|| &found[0])),
    };
    let Some(target) = target.cloned() else {
        if group.is_none() && found.len() > 1 {
            let groups: Vec<&str> = found.iter().filter_map(|a| a.group.as_deref()).collect();
            let example = groups.first().copied().unwrap_or_default();
            return InputResult::error(format!(
                "alias {name} is in {}, try #unalias {name} {example}",
                join_and(&groups)
            ));
        }
        let label = match group {
            Some(group) => format!("{name} in {group}"),
            None => name.to_string(),
        };
        return InputResult::error(format!("alias {label} not found"));
    };
    profile
        .aliases
        .remove(target.group.as_deref(), &target.name);
    InputResult::echo_line(format!("alias {} removed", target.label()))
}

/// `a`, `a and b`, or `a, b and c`.
fn join_and(items: &[&str]) -> String {
    match items {
        [] => String::new(),
        [one] => (*one).to_string(),
        [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
    }
}

pub(super) fn slash_aliases_list(profile: &Profile, c: &Connection) -> InputResult {
    let aliases = profile.aliases.list();
    let from_plugins = c.plugin_aliases.list();
    if aliases.is_empty() && from_plugins.is_empty() {
        return InputResult::echo_line("no aliases defined");
    }
    let count = aliases.len() + from_plugins.len();
    let mut lines = Vec::with_capacity(count + 1);
    lines.push(format!("{count} alias(es):"));
    for a in aliases {
        let mark = if a.enabled { ' ' } else { '*' };
        lines.push(format!("  {mark} {} -> {}", a.label(), a.expansion));
    }
    // A plugin's aliases last while it runs, and Vosh never saves them.
    for (plugin, a) in from_plugins {
        lines.push(format!(
            "    {} -> {} from plugin {plugin}",
            a.name, a.expansion
        ));
    }
    InputResult::shown(super::card::list(
        "Aliases",
        "* is off",
        &lines,
        "#alias   #unalias   #group",
    ))
}

/// `#trigger`. A switch says nothing while `quiet`, apart from an error.
pub(super) fn slash_trigger(
    profile: &mut Profile,
    c: &mut Connection,
    args: &str,
    quiet: bool,
) -> InputResult {
    if let Some((name, on, hold)) = switch_words(args) {
        return switch_trigger(profile, c, name, on, hold, quiet);
    }
    let (name, rest) = split_first_word(args);
    if name.is_empty() {
        return InputResult::error("usage #trigger <name> {pattern} <action> [args]");
    }
    let Some((pattern, after_pattern)) = parse_braced_pattern(rest) else {
        return InputResult::error("usage #trigger <name> {pattern} <action> [args]");
    };
    let action = match parse_action(after_pattern) {
        Ok(a) => a,
        Err(msg) => return InputResult::error(msg),
    };
    // When groups hold triggers of this name, the one Settings lists
    // first is replaced and stays in its group, as #alias keeps one.
    let mut trigger = Trigger::new(name, pattern, action);
    trigger.group = profile.triggers.get(name).and_then(|old| old.group.clone());
    let label = trigger.label();
    match profile.triggers.set(trigger) {
        Ok(()) => InputResult::echo_line(format!("trigger {label} set")),
        Err(e) => InputResult::error(format!("trigger {label} rejected: {e}")),
    }
}

/// `#untrigger <name> [group]`. With a group it removes the trigger of
/// that name in that group. Without one it removes the trigger of that
/// name in no group, or the only trigger of that name, and asks for the
/// group when more than one group holds the name. A trigger name may
/// hold spaces, so the whole line is read as a name first, then as a
/// name and a group after it.
pub(super) fn slash_untrigger(profile: &mut Profile, args: &str) -> InputResult {
    let args = args.trim();
    if args.is_empty() {
        return InputResult::error("usage #untrigger <name> [group]");
    }
    let target = match find_trigger(profile, args, "#untrigger") {
        Ok(target) => target,
        Err(msg) => return InputResult::error(msg),
    };
    profile
        .triggers
        .remove(target.group.as_deref(), &target.name);
    InputResult::echo_line(format!("trigger {} removed", target.label()))
}

/// What a line ends with when it turns something on or off: the words
/// before, `on` or `off`, and how long it holds, like `30` or `session`.
/// None for a line that defines a trigger, which holds a `{pattern}`, or
/// that ends another way.
fn switch_words(args: &str) -> Option<(&str, bool, Option<Hold>)> {
    if args.contains('{') {
        return None;
    }
    let state = |word: &str| match word {
        "on" => Some(true),
        "off" => Some(false),
        _ => None,
    };
    let (before, last) = args.trim().rsplit_once(char::is_whitespace)?;
    if let Some(on) = state(last) {
        return Some((before.trim(), on, None));
    }
    let (name, word) = before.trim().rsplit_once(char::is_whitespace)?;
    Some((name.trim(), state(word)?, Some(Hold::parse(last)?)))
}

/// `#trigger <name> [group] on|off [time]`. It says what it did unless
/// `quiet`, and says an error always.
fn switch_trigger(
    profile: &mut Profile,
    c: &mut Connection,
    name: &str,
    on: bool,
    hold: Option<Hold>,
    quiet: bool,
) -> InputResult {
    let mut trigger = match find_trigger(profile, name, "#trigger") {
        Ok(trigger) => trigger,
        Err(msg) => return InputResult::error(msg),
    };
    let label = trigger.label();
    let state = if on { "on" } else { "off" };
    let key = format!(
        "trigger:{}/{}",
        trigger.group.as_deref().unwrap_or_default(),
        trigger.name
    );
    let was = trigger.enabled;
    if hold.is_some() && was == on {
        return InputResult::reported(quiet, format!("trigger {label} is {state} already"));
    }
    trigger.enabled = on;
    let name = match &trigger.group {
        Some(group) => format!("{} {group}", trigger.name),
        None => trigger.name.clone(),
    };
    if let Err(e) = profile.triggers.set(trigger) {
        return InputResult::error(format!("trigger {label} rejected: {e}"));
    }
    let back = if was { "on" } else { "off" };
    match hold {
        Some(hold) => {
            c.switches.hold(
                &key,
                format!("#trigger {name} {back}"),
                hold,
                tokio::time::Instant::now(),
            );
            InputResult::reported(
                quiet,
                format!("trigger {label} is {state}, {}", hold.says(back)),
            )
        }
        None => {
            c.switches.forget(&key);
            InputResult::reported(quiet, format!("trigger {label} is {state}"))
        }
    }
}

/// The trigger `args` names, as a name, or as a name and a group after
/// it. `command` is the one to repeat with a group when two groups hold
/// the name.
fn find_trigger(profile: &Profile, args: &str, command: &str) -> Result<Trigger, String> {
    let found = profile.triggers.named(args);
    let target = if found.is_empty() {
        args.char_indices()
            .filter(|(_, c)| c.is_whitespace())
            .find_map(|(at, _)| {
                let (name, group) = args.split_at(at);
                profile.triggers.get_in(Some(group), name)
            })
    } else {
        profile
            .triggers
            .get_in(None, args)
            .or_else(|| (found.len() == 1).then(|| found[0]))
    };
    let Some(target) = target.cloned() else {
        if found.len() > 1 {
            let groups: Vec<&str> = found.iter().filter_map(|t| t.group.as_deref()).collect();
            let example = groups.first().copied().unwrap_or_default();
            return Err(format!(
                "trigger {args} is in {}, try {command} {args} {example}",
                join_and(&groups)
            ));
        }
        return Err(format!("trigger {args} not found"));
    };
    Ok(target)
}

pub(super) fn slash_triggers_list(profile: &Profile) -> InputResult {
    let triggers = profile.triggers.list();
    if triggers.is_empty() {
        return InputResult::echo_line("no triggers defined");
    }
    let mut lines = Vec::with_capacity(triggers.len() + 1);
    lines.push(format!("{} trigger(s) by priority:", triggers.len()));
    for t in triggers {
        let mark = if t.enabled { ' ' } else { '*' };
        let action = t
            .actions
            .iter()
            .map(describe_action)
            .collect::<Vec<_>>()
            .join(" + ");
        let pattern = t
            .patterns
            .first()
            .map_or_else(|| "//".to_string(), describe_pattern);
        lines.push(format!(
            "  {mark} [{:>3}] {} {pattern} -> {action}",
            t.priority,
            t.label(),
        ));
    }
    InputResult::shown(super::card::list(
        "Triggers",
        "by priority, * is off",
        &lines,
        "#trigger   #untrigger   #highlights   #gags   #group",
    ))
}

/// A pattern as `#triggers` lists it. A regex sits between slashes, and
/// Text and Starts with name their mode before the text in quotes, so a
/// dot in them never reads as a regex dot.
fn describe_pattern(row: &TriggerPattern) -> String {
    match row.mode {
        MatchMode::Regex => format!("/{}/", row.pattern),
        MatchMode::Text => format!("text \"{}\"", row.pattern),
        MatchMode::StartsWith => format!("starts with \"{}\"", row.pattern),
    }
}

fn parse_action(input: &str) -> Result<TriggerAction, String> {
    let (kind, rest) = split_first_word(input);
    match kind {
        "highlight" => parse_highlight_action(rest),
        "gag" => Ok(TriggerAction::Gag),
        "replace" => {
            if rest.is_empty() {
                Err("usage replace <template>".to_string())
            } else {
                // Color tokens such as {red} and {reset} save as the
                // colors they name, as the Settings form saves them.
                Ok(TriggerAction::Replace {
                    template: vosh_automation::trigger::tokens::colorize(rest),
                })
            }
        }
        "send" => {
            // Braces keep the commands in them for the trigger.
            let template = super::slash::unbrace(rest);
            if template.is_empty() {
                Err("usage send <template>".to_string())
            } else {
                Ok(TriggerAction::Send {
                    template: template.to_string(),
                })
            }
        }
        "route" => {
            if rest.is_empty() {
                Err("usage route <pane>".to_string())
            } else {
                Ok(TriggerAction::Route {
                    pane: rest.to_string(),
                })
            }
        }
        "" => Err("missing action keyword".to_string()),
        other => Err(format!("unknown action `{other}`")),
    }
}

fn parse_highlight_action(input: &str) -> Result<TriggerAction, String> {
    let mut style = HighlightStyle::default();
    for token in input.split_whitespace() {
        match token.to_ascii_lowercase().as_str() {
            "bold" => style.bold = true,
            "underline" => style.underline = true,
            "inverse" => style.inverse = true,
            "wash" => style.wash = true,
            other => {
                if let Some(name) = other.strip_prefix("bg:") {
                    if let Some(hex) = HexColor::parse(name) {
                        style.bg_hex = Some(hex);
                    } else {
                        let color = NamedColor::parse(name)
                            .ok_or_else(|| format!("unknown color `{name}`"))?;
                        style.bg = Some(color);
                    }
                } else if let Some(hex) = HexColor::parse(other) {
                    style.fg_hex = Some(hex);
                } else if let Some(color) = NamedColor::parse(other) {
                    style.fg = Some(color);
                } else {
                    return Err(format!("unknown highlight token `{other}`"));
                }
            }
        }
    }
    if style.is_empty() {
        return Err("highlight needs at least one color or attribute".to_string());
    }
    // The renderer knows a washed row by the field of one of the sixteen.
    if style.wash && (style.fg_hex.is_some() || style.bg_hex.is_some()) {
        return Err("a wash takes one of the sixteen color names, not a # color".to_string());
    }
    Ok(TriggerAction::Highlight { style })
}

/// The group `#highlight` keeps its triggers in.
pub(super) const HIGHLIGHT_GROUP: &str = "Highlights";

const HIGHLIGHT_USAGE: &str = "usage #highlight [color] [styles] <words>, like #highlight red Orla";

/// Whether `token` is a color or a style of a highlight action.
fn is_style_token(token: &str) -> bool {
    let token = token.to_ascii_lowercase();
    let color = |name: &str| HexColor::parse(name).is_some() || NamedColor::parse(name).is_some();
    matches!(token.as_str(), "bold" | "underline" | "inverse" | "wash")
        || token
            .strip_prefix("bg:")
            .map_or_else(|| color(&token), color)
}

/// The pattern that finds `words` in a line: as text and not a regex,
/// in the case you typed, and as whole words where it starts or ends on
/// a letter or a digit.
fn words_pattern(words: &str) -> String {
    let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_');
    let open = if word(words.chars().next()) {
        r"\b"
    } else {
        ""
    };
    let close = if word(words.chars().last()) {
        r"\b"
    } else {
        ""
    };
    format!("{open}{}{close}", regex::escape(words))
}

/// `#highlight [color] [styles] <words>`, or `#high`. It colors the
/// words wherever a line holds them, through a trigger named for the
/// words in the Highlights group, so it stays in the profile and shows
/// in Settings. The colors and styles come first and the words are the
/// rest of the line, with at least one word left for them, so
/// `#highlight red` marks the word red in the color a highlight starts
/// with, bright yellow.
pub(super) fn slash_highlight(profile: &mut Profile, args: &str) -> InputResult {
    let tokens: Vec<&str> = args.split_whitespace().collect();
    if tokens.is_empty() {
        return InputResult::error(HIGHLIGHT_USAGE);
    }
    let styled = tokens[..tokens.len() - 1]
        .iter()
        .take_while(|t| is_style_token(t))
        .count();
    let words = tokens[styled..].join(" ");
    let style = if styled == 0 {
        "bright_yellow".to_string()
    } else {
        tokens[..styled].join(" ")
    };
    let mut action = match parse_highlight_action(&style) {
        Ok(action) => action,
        Err(msg) => return InputResult::error(msg),
    };
    // Styles alone, like bold, still take the starting color.
    if let TriggerAction::Highlight { style } = &mut action {
        let colored = style.fg.is_some()
            || style.fg_hex.is_some()
            || style.bg.is_some()
            || style.bg_hex.is_some();
        if !colored {
            style.fg = Some(NamedColor::BrightYellow);
        }
    }
    let mut trigger = Trigger::new(words.clone(), words_pattern(&words), action);
    trigger.group = Some(HIGHLIGHT_GROUP.to_string());
    match profile.triggers.set(trigger) {
        Ok(()) => InputResult::echo_line(format!("highlight {{{words}}} set")),
        Err(e) => InputResult::error(format!("highlight {{{words}}} rejected: {e}")),
    }
}

/// `#unhighlight <words>`, or `#unhigh`.
pub(super) fn slash_unhighlight(profile: &mut Profile, args: &str) -> InputResult {
    let words = args.split_whitespace().collect::<Vec<_>>().join(" ");
    if words.is_empty() {
        return InputResult::error("usage #unhighlight <words>");
    }
    // A highlight made while highlights ignored case has its words in
    // lower case as its name.
    let removed = profile.triggers.remove(Some(HIGHLIGHT_GROUP), &words)
        || profile
            .triggers
            .remove(Some(HIGHLIGHT_GROUP), &words.to_lowercase());
    if removed {
        InputResult::echo_line(format!("highlight {{{words}}} removed"))
    } else {
        InputResult::error(format!("highlight {{{words}}} not found"))
    }
}

/// `#highlights`, the words `#highlight` colors.
pub(super) fn slash_highlights_list(profile: &Profile) -> InputResult {
    let mine: Vec<Trigger> = profile
        .triggers
        .list()
        .into_iter()
        .filter(|t| t.group.as_deref() == Some(HIGHLIGHT_GROUP))
        .collect();
    if mine.is_empty() {
        return InputResult::echo_line("no highlights defined");
    }
    let mut lines = vec![format!("{} highlight(s):", mine.len())];
    for t in mine {
        let mark = if t.enabled { ' ' } else { '*' };
        let action = t
            .actions
            .iter()
            .map(describe_action)
            .collect::<Vec<_>>()
            .join(" + ");
        lines.push(format!("  {mark} {} -> {action}", t.name));
    }
    InputResult::shown(super::card::list(
        "Highlights",
        "* is off",
        &lines,
        "#highlight   #unhighlight   #group Highlights off",
    ))
}

/// The group `#gag` keeps its triggers in.
pub(super) const GAG_GROUP: &str = "Gags";

/// `#gag <words>`. It hides each line that holds the words, through a
/// trigger named for the words in the Gags group, so it stays in the
/// profile and shows in Settings. The words match as `#highlight`
/// matches them, as text in the case you typed and as whole words.
pub(super) fn slash_gag(profile: &mut Profile, args: &str) -> InputResult {
    let words = args.split_whitespace().collect::<Vec<_>>().join(" ");
    if words.is_empty() {
        return InputResult::error("usage #gag <words>, like #gag You are hungry");
    }
    let mut trigger = Trigger::new(words.clone(), words_pattern(&words), TriggerAction::Gag);
    trigger.group = Some(GAG_GROUP.to_string());
    match profile.triggers.set(trigger) {
        Ok(()) => InputResult::echo_line(format!("gag {{{words}}} set")),
        Err(e) => InputResult::error(format!("gag {{{words}}} rejected: {e}")),
    }
}

/// `#ungag <words>`.
pub(super) fn slash_ungag(profile: &mut Profile, args: &str) -> InputResult {
    let words = args.split_whitespace().collect::<Vec<_>>().join(" ");
    if words.is_empty() {
        return InputResult::error("usage #ungag <words>");
    }
    if profile.triggers.remove(Some(GAG_GROUP), &words) {
        InputResult::echo_line(format!("gag {{{words}}} removed"))
    } else {
        InputResult::error(format!("gag {{{words}}} not found"))
    }
}

/// `#gags`, the words `#gag` hides lines by.
pub(super) fn slash_gags_list(profile: &Profile) -> InputResult {
    let mine: Vec<Trigger> = profile
        .triggers
        .list()
        .into_iter()
        .filter(|t| t.group.as_deref() == Some(GAG_GROUP))
        .collect();
    if mine.is_empty() {
        return InputResult::echo_line("no gags defined");
    }
    let mut lines = vec![format!("{} gag(s):", mine.len())];
    for t in mine {
        let mark = if t.enabled { ' ' } else { '*' };
        lines.push(format!("  {mark} {}", t.name));
    }
    InputResult::shown(super::card::list(
        "Gags",
        "* is off",
        &lines,
        "#gag   #ungag   #group Gags off",
    ))
}

/// A saved template as a list shows it: its colors as the tokens you
/// write them with, and any other code made visible, so no code in it
/// colors the list or cuts the card's ground.
fn readable_template(template: &str) -> String {
    vosh_automation::trigger::tokens::decolorize(template).replace('\x1b', "^[")
}

fn describe_action(action: &TriggerAction) -> String {
    match action {
        TriggerAction::Highlight { style } => {
            let mut parts = Vec::new();
            if let Some(c) = style.fg_hex {
                parts.push(format!("fg={c}"));
            } else if let Some(c) = style.fg {
                parts.push(format!("fg={c:?}"));
            }
            if let Some(c) = style.bg_hex {
                parts.push(format!("bg={c}"));
            } else if let Some(c) = style.bg {
                parts.push(format!("bg={c:?}"));
            }
            if style.bold {
                parts.push("bold".to_string());
            }
            if style.underline {
                parts.push("underline".to_string());
            }
            if style.inverse {
                parts.push("inverse".to_string());
            }
            if style.wash {
                parts.push("wash".to_string());
            }
            format!("highlight {}", parts.join(" "))
        }
        TriggerAction::Gag => "gag".to_string(),
        TriggerAction::Replace { template } => format!("replace `{}`", readable_template(template)),
        TriggerAction::Send { template } => format!("send `{}`", readable_template(template)),
        TriggerAction::Route { pane } => format!("route {pane}"),
        TriggerAction::Script { body } => {
            let preview: String = body.chars().take(40).collect();
            let ellipsis = if body.chars().count() > 40 { "…" } else { "" };
            format!("script `{preview}{ellipsis}`")
        }
    }
}

/// `#group <name> [on|off]` — flip a group's enabled state across
/// triggers, aliases, macros and timers in one call. With no on/off
/// arg, echo the current state in each store the group appears in.
pub(super) fn slash_group(
    profile: &mut Profile,
    c: &mut Connection,
    args: &str,
    quiet: bool,
) -> InputResult {
    const USAGE: &str = "usage #group <name> [on|off] [time], like #group fight off 30";
    let (name, rest) = split_first_word(args);
    if name.is_empty() {
        return InputResult::error(USAGE);
    }
    let (state, time) = split_first_word(rest);
    let hold = match time.trim() {
        "" => None,
        word => match Hold::parse(word) {
            Some(hold) => Some(hold),
            None => {
                return InputResult::error(format!(
                    "`{word}` is not a time. Use seconds, 0.5, 500ms, 5m, 2h or session"
                ))
            }
        },
    };
    match state {
        "" => slash_group_show(profile, name),
        "on" | "off" => {
            let enabled = state == "on";
            let key = format!("group:{name}");
            // A group counts as on while no part of it is off.
            let was = !crate::script::group_states(profile, name).iter().any(|s| {
                matches!(
                    s,
                    Some(crate::script::GroupState::Off | crate::script::GroupState::Mixed)
                )
            });
            if hold.is_some() && was == enabled {
                return InputResult::reported(quiet, format!("group `{name}` is {state} already"));
            }
            let report = crate::script::toggle_group(profile, name, enabled);
            if !report.touched() {
                return InputResult::error(format!(
                    "group `{name}` not found in triggers, aliases, macros, or timers"
                ));
            }
            let mut stores: Vec<&str> = Vec::with_capacity(4);
            if report.triggers {
                stores.push("triggers");
            }
            if report.aliases {
                stores.push("aliases");
            }
            if report.macros {
                stores.push("macros");
            }
            if report.timers {
                stores.push("timers");
            }
            let back = if was { "on" } else { "off" };
            let tail = match hold {
                Some(hold) => {
                    c.switches.hold(
                        &key,
                        format!("#group {name} {back}"),
                        hold,
                        tokio::time::Instant::now(),
                    );
                    format!(", {}", hold.says(back))
                }
                None => {
                    c.switches.forget(&key);
                    String::new()
                }
            };
            InputResult::reported(
                quiet,
                format!(
                    "group `{name}` {} for {}{tail}",
                    if enabled { "enabled" } else { "disabled" },
                    stores.join(" + "),
                ),
            )
        }
        other => InputResult::error(format!("unknown group state `{other}`. {USAGE}")),
    }
}

fn slash_group_show(profile: &Profile, name: &str) -> InputResult {
    use crate::script::GroupState;
    let states = crate::script::group_states(profile, name);
    let [trigger_state, alias_state, macro_state, timer_state] = states;
    if states.iter().all(Option::is_none) {
        return InputResult::error(format!(
            "group `{name}` not found in triggers, aliases, macros, or timers"
        ));
    }
    let mut lines = vec![format!("group `{name}`:")];
    let fmt = |store: &str, state: Option<GroupState>| match state {
        Some(GroupState::On) => format!("  {store}: on"),
        Some(GroupState::Off) => format!("  {store}: off"),
        Some(GroupState::Mixed) => format!("  {store}: partly on"),
        None => format!("  {store}: (none tagged)"),
    };
    lines.push(fmt("triggers", trigger_state));
    lines.push(fmt("aliases ", alias_state));
    lines.push(fmt("macros  ", macro_state));
    lines.push(fmt("timers  ", timer_state));
    InputResult::echo_lines(lines)
}

/// `#groups` — every group that any store, timers included, has at
/// least one entry tagged with, plus the current on/off state per store.
pub(super) fn slash_groups_list(profile: &Profile) -> InputResult {
    use std::collections::BTreeSet;
    let mut names: BTreeSet<String> = BTreeSet::new();
    let trigger_map: std::collections::BTreeMap<String, bool> =
        profile.triggers.groups().into_iter().collect();
    let alias_map: std::collections::BTreeMap<String, bool> =
        profile.aliases.groups().into_iter().collect();
    for g in trigger_map.keys() {
        names.insert(g.clone());
    }
    for g in alias_map.keys() {
        names.insert(g.clone());
    }
    for m in &profile.macros {
        if let Some(g) = &m.group {
            if !g.is_empty() {
                names.insert(g.clone());
            }
        }
    }
    let timer_groups = crate::script::timer_groups(profile);
    names.extend(timer_groups.iter().cloned());
    if names.is_empty() {
        return InputResult::echo_line("no groups defined");
    }
    let mut lines = vec![format!("{} group(s):", names.len())];
    for name in &names {
        let has_macros = profile
            .macros
            .iter()
            .any(|m| m.group.as_deref() == Some(name.as_str()));
        let parts: Vec<String> = [
            (
                "triggers",
                trigger_map
                    .get(name)
                    .copied()
                    .map(|e| if e { "on" } else { "off" }),
            ),
            (
                "aliases",
                alias_map
                    .get(name)
                    .copied()
                    .map(|e| if e { "on" } else { "off" }),
            ),
            (
                "macros",
                if has_macros {
                    Some(if profile.disabled_macro_groups.contains(name) {
                        "off"
                    } else {
                        "on"
                    })
                } else {
                    None
                },
            ),
            (
                "timers",
                timer_groups.contains(name).then(|| {
                    if profile.disabled_timer_groups.contains(name) {
                        "off"
                    } else {
                        "on"
                    }
                }),
            ),
        ]
        .into_iter()
        .filter_map(|(store, state)| state.map(|s| format!("{store}={s}")))
        .collect();
        lines.push(format!("  {name}: {}", parts.join(", ")));
    }
    InputResult::shown(super::card::list(
        "Groups",
        "",
        &lines,
        "#group <name> on|off   #triggers   #aliases",
    ))
}

pub(super) fn slash_record(c: &mut Connection, args: &str) -> InputResult {
    let trimmed = args.trim();
    // `#record` with no args prints status.
    if trimmed.is_empty() {
        return match &c.recording_macro {
            Some(r) => InputResult::echo_line(format!(
                "recording `{}` ({} command(s) captured) — `#endrec` to save, `#record cancel` to discard",
                r.name,
                r.commands.len(),
            )),
            None => InputResult::echo_line("not recording. usage: #record <name>"),
        };
    }
    // `#record cancel` aborts an in-progress recording.
    if trimmed == "cancel" {
        return match c.recording_macro.take() {
            Some(r) => InputResult::echo_line(format!(
                "recording cancelled — `{}` was at {} command(s)",
                r.name,
                r.commands.len(),
            )),
            None => InputResult::error("not recording — nothing to cancel"),
        };
    }
    if c.recording_macro.is_some() {
        return InputResult::error(
            "already recording — `#endrec` to save or `#record cancel` to discard",
        );
    }
    let name = trimmed.split_whitespace().next().unwrap_or("");
    if name.is_empty() {
        return InputResult::error("usage #record <name>");
    }
    c.recording_macro = Some(MacroRecorder {
        name: name.to_string(),
        commands: Vec::new(),
    });
    InputResult::echo_line(format!(
        "recording `{name}` — every command you type is captured until `#endrec`"
    ))
}

pub(super) fn slash_endrec(profile: &mut Profile, c: &mut Connection) -> InputResult {
    let Some(recorder) = c.recording_macro.take() else {
        return InputResult::error("not recording. start with `#record <name>`");
    };
    if recorder.commands.is_empty() {
        return InputResult::error(format!(
            "recording `{}` had no commands — discarded",
            recorder.name
        ));
    }
    let expansion = recorder.commands.join(";");
    let name = recorder.name.clone();
    let count = recorder.commands.len();
    crate::script::define_alias(profile, c.stop_key, name.clone(), expansion);
    InputResult::echo_line(format!(
        "saved macro `{name}` ({count} command(s)) — invoke by typing `{name}`"
    ))
}
