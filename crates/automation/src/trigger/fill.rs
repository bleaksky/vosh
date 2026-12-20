//! Variables in a trigger's patterns and sends.
//!
//! A pattern that names a variable, as `$leader leaves north.`, matches
//! with the value the variable holds as each line comes in, so a change
//! to `$leader` moves the trigger with no edit. A list matches any of
//! its items. A value always matches as plain text, in every mode.
//!
//! A send fills in its variables when the trigger fires, before the
//! text the pattern captured goes in. So text from the game never turns
//! into the value of a variable, whatever `$` it holds.
//!
//! The names read as a line you type reads them (see
//! [`VarView::interpolate`]): `$name`, `${name}`, `$name[1]` for an item
//! of a list, `$name[-1]` for the last and `$name[#]` for the count.

use regex::Regex;

use crate::trigger::store::MatchMode;
use crate::vars::VarView;

/// Whether `s` is the name of a variable: a letter or `_`, then
/// letters, digits and `_`.
fn is_name(s: &str) -> bool {
    let mut chars = s.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// The variable `text` names at `at`, the byte of a `$`: the name, the
/// byte after it, and whether braces held it. A name in braces takes no
/// `[index]`, as a line you type reads it.
fn name_at(text: &str, at: usize) -> Option<(&str, usize, bool)> {
    let rest = &text[at + 1..];
    if let Some(inner) = rest.strip_prefix('{') {
        let close = inner.find('}')?;
        let name = &inner[..close];
        return is_name(name).then_some((name, at + 3 + close, true));
    }
    let len = rest
        .bytes()
        .take_while(|b| b.is_ascii_alphanumeric() || *b == b'_')
        .count();
    let name = &rest[..len];
    is_name(name).then_some((name, at + 1 + len, false))
}

/// The byte after the char at `at`.
fn char_end(text: &str, at: usize) -> usize {
    text[at..]
        .chars()
        .next()
        .map_or(at + 1, |c| at + c.len_utf8())
}

/// Whether `pattern` names a variable, read in `mode`.
#[cfg(test)]
fn names_vars(pattern: &str, mode: MatchMode) -> bool {
    fixed_source(pattern, mode).is_none()
}

/// The regex `pattern` compiles to in `mode` when it names no variable.
/// It is [`MatchMode::regex_source`] but for a `$$` in Text and Starts
/// with, which is one `$` of the line.
pub(crate) fn fixed_source(pattern: &str, mode: MatchMode) -> Option<String> {
    fill_with(pattern, mode, &mut |_, _| None).map(|(source, _)| source)
}

/// The regex `pattern` compiles to in `mode` with every variable filled
/// in from `vars`. None when a variable it names has no value, see
/// [`value_regex`].
pub(crate) fn fill_pattern(pattern: &str, mode: MatchMode, vars: VarView<'_>) -> Option<String> {
    fill_with(pattern, mode, &mut |name, after| {
        value_regex(vars, name, after)
    })
    .map(|(source, _)| source)
}

/// The regex `pattern` compiles to with each variable as a plain word,
/// to check the rest of it before any value is known.
pub(crate) fn shape_of(pattern: &str, mode: MatchMode) -> String {
    fill_with(pattern, mode, &mut |_, _| Some(("x".to_string(), 0)))
        .map(|(source, _)| source)
        .unwrap_or_default()
}

/// The regex a variable named in a pattern matches, and how many bytes
/// of `after` its `[index]` took. A variable matches its value, a list
/// any of its items, the longest first, and an item or a count of a list
/// that one text. None when it is unset or empty, or a list holds no
/// item, so the pattern matches nothing.
fn value_regex(vars: VarView<'_>, name: &str, after: &str) -> Option<(String, usize)> {
    if let Some((item, used)) = vars.list_item(name, after) {
        return (!item.is_empty()).then(|| (regex::escape(&item), used));
    }
    if let Some(value) = vars.get(name) {
        return (!value.is_empty()).then(|| (regex::escape(value), 0));
    }
    let (items, _) = vars.list(name)?;
    let mut items: Vec<&str> = items
        .iter()
        .map(String::as_str)
        .filter(|s| !s.is_empty())
        .collect();
    if items.is_empty() {
        return None;
    }
    items.sort_by_key(|s| std::cmp::Reverse(s.len()));
    items.dedup();
    let alts: Vec<String> = items.into_iter().map(regex::escape).collect();
    Some((format!("(?:{})", alts.join("|")), 0))
}

/// What gives the regex of a variable named in a pattern, from its name
/// and the text after it, with the bytes of that text its index took.
type Piece<'p> = dyn FnMut(&str, &str) -> Option<(String, usize)> + 'p;

/// Walk `pattern` as `mode` reads it and build its regex, with `piece`
/// giving the regex of each variable and the bytes its index took.
/// Returns the regex and whether the pattern named a variable, or None
/// when `piece` has no value for one.
///
/// - In Regex, a `$` before a letter, `_` or `{` names a variable, since
///   an end of line there could never match. Any other `$` is the end of
///   the line. A `\$` and a `$` inside `[ ]` stay as they are.
/// - In Text and Starts with, `$$` is one `$` of the line and any `$`
///   that names no variable is text, like every other character.
fn fill_with(pattern: &str, mode: MatchMode, piece: &mut Piece<'_>) -> Option<(String, bool)> {
    let mut named = false;
    if mode.is_regex() {
        let bytes = pattern.as_bytes();
        let mut out = String::with_capacity(pattern.len());
        let mut i = 0;
        // How deep in `[ ]` the walk is, and where the class opened.
        let mut depth = 0usize;
        let mut opened = 0usize;
        while i < bytes.len() {
            let end = char_end(pattern, i);
            match bytes[i] {
                b'\\' => {
                    let next = if end < bytes.len() {
                        char_end(pattern, end)
                    } else {
                        end
                    };
                    out.push_str(&pattern[i..next]);
                    i = next;
                    continue;
                }
                b'[' => {
                    if depth == 0 {
                        opened = i;
                    }
                    depth += 1;
                }
                // A `]` first in a class, or first after `^`, is a `]` of
                // the class.
                b']' if depth > 0
                    && !(depth == 1
                        && (i == opened + 1 || (i == opened + 2 && bytes[opened + 1] == b'^'))) =>
                {
                    depth -= 1;
                }
                b'$' if depth == 0 => {
                    if let Some((name, after, braced)) = name_at(pattern, i) {
                        let rest = if braced { "" } else { &pattern[after..] };
                        let (regex, used) = piece(name, rest)?;
                        out.push_str(&regex);
                        named = true;
                        i = after + used;
                        continue;
                    }
                }
                _ => {}
            }
            out.push_str(&pattern[i..end]);
            i = end;
        }
        return Some((out, named));
    }
    let text = match mode {
        MatchMode::Text => pattern.trim(),
        _ => pattern.trim_start(),
    };
    let mut body = String::with_capacity(text.len() + 8);
    let mut plain = String::new();
    let mut i = 0;
    while i < text.len() {
        if text[i..].starts_with("$$") {
            plain.push('$');
            i += 2;
            continue;
        }
        if text.as_bytes()[i] == b'$' {
            if let Some((name, after, braced)) = name_at(text, i) {
                let rest = if braced { "" } else { &text[after..] };
                let (regex, used) = piece(name, rest)?;
                body.push_str(&regex::escape(&plain));
                plain.clear();
                body.push_str(&regex);
                named = true;
                i = after + used;
                continue;
            }
        }
        let end = char_end(text, i);
        plain.push_str(&text[i..end]);
        i = end;
    }
    body.push_str(&regex::escape(&plain));
    let source = match mode {
        MatchMode::Text => format!(r"^\s*{body}\s*$"),
        _ => format!(r"^\s*{body}.*"),
    };
    Some((source, named))
}

/// `template`, a send of a trigger, with each variable it names filled
/// in from `vars`, ready for [`regex::Captures::expand`]. A group number
/// or the name of a group of `regex` stays for its capture, so a group
/// wins over a variable of its name. A value's own `$` doubles, so the
/// expand keeps it as text. A name that is no variable stays as you
/// wrote it, as in a line you type.
pub(crate) fn fill_send(template: &str, regex: &Regex, vars: Option<VarView<'_>>) -> String {
    if !template.contains('$') {
        return template.to_string();
    }
    let is_group = |name: &str| regex.capture_names().flatten().any(|n| n == name);
    let mut out = String::with_capacity(template.len());
    let bytes = template.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != b'$' {
            let end = char_end(template, i);
            out.push_str(&template[i..end]);
            i = end;
            continue;
        }
        if template[i..].starts_with("$$") {
            out.push_str("$$");
            i += 2;
            continue;
        }
        let Some((name, after, braced)) = name_at(template, i) else {
            // A group number, `${1}` or anything else stays for the expand.
            out.push('$');
            i += 1;
            continue;
        };
        if is_group(name) {
            out.push_str(&template[i..after]);
            i = after;
            continue;
        }
        let rest = if braced { "" } else { &template[after..] };
        let found = vars.and_then(|vars| {
            vars.list_item(name, rest)
                .or_else(|| vars.get(name).map(|v| (v.to_string(), 0)))
        });
        match found {
            Some((value, used)) => {
                out.push_str(&value.replace('$', "$$"));
                i = after + used;
            }
            None => {
                out.push('$');
                out.push_str(&template[i..after]);
                i = after;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vars::VariableStore;

    fn stores() -> (VariableStore, VariableStore) {
        let mut session = VariableStore::new();
        session.set("leader", "Maren");
        session.set("dot", "a.b");
        session.set("cash", "5$");
        session.set("blank", "");
        session.set_list(
            "foes",
            vec!["Orla".into(), "the guard".into(), "the".into()],
        );
        session.set_list("none", Vec::new());
        (session, VariableStore::new())
    }

    fn view(s: &(VariableStore, VariableStore)) -> VarView<'_> {
        VarView {
            session: &s.0,
            profile: &s.1,
        }
    }

    fn matches(pattern: &str, mode: MatchMode, line: &str) -> bool {
        let s = stores();
        fill_pattern(pattern, mode, view(&s))
            .is_some_and(|source| Regex::new(&source).unwrap().is_match(line))
    }

    #[test]
    fn a_variable_in_each_mode_matches_its_value_as_text() {
        for mode in [MatchMode::Text, MatchMode::StartsWith, MatchMode::Regex] {
            let p = if mode.is_regex() {
                r"^$leader leaves north\.$"
            } else {
                "$leader leaves north."
            };
            assert!(matches(p, mode, "Maren leaves north."), "{mode:?}");
            assert!(!matches(p, mode, "Orla leaves north."), "{mode:?}");
        }
        // A dot in a value is a dot, not any character.
        assert!(matches("$dot", MatchMode::Text, "a.b"));
        assert!(!matches("$dot", MatchMode::Text, "axb"));
        assert!(matches(r"^${leader}s\b", MatchMode::Regex, "Marens horse"));
    }

    #[test]
    fn a_list_matches_any_item_the_longest_first() {
        assert!(matches("$foes arrives.", MatchMode::Text, "Orla arrives."));
        assert!(matches(
            "$foes arrives.",
            MatchMode::Text,
            "the guard arrives."
        ));
        assert!(!matches(
            "$foes arrives.",
            MatchMode::Text,
            "Maren arrives."
        ));
        let s = stores();
        let source = fill_pattern(r"^($foes)", MatchMode::Regex, view(&s)).unwrap();
        let caps = Regex::new(&source)
            .unwrap()
            .captures("the guard waits")
            .unwrap();
        assert_eq!(&caps[1], "the guard");
        assert!(matches(
            "$foes[1] arrives.",
            MatchMode::Text,
            "Orla arrives."
        ));
        assert!(!matches(
            "$foes[1] arrives.",
            MatchMode::Text,
            "the arrives."
        ));
        assert!(matches(
            "$foes[-1] arrives.",
            MatchMode::Text,
            "the arrives."
        ));
        assert!(matches("$foes[#] foes", MatchMode::Text, "3 foes"));
    }

    #[test]
    fn an_unset_or_empty_variable_or_list_matches_nothing() {
        let s = stores();
        for p in [
            "$nobody leaves.",
            "$blank leaves.",
            "$none leaves.",
            "$foes[9] leaves.",
        ] {
            assert_eq!(fill_pattern(p, MatchMode::Text, view(&s)), None, "{p}");
        }
    }

    #[test]
    fn a_dollar_that_names_no_variable_keeps_its_meaning() {
        // The end of the line, an escaped dollar, a class and a group.
        assert!(matches(
            r"north\.$",
            MatchMode::Regex,
            "Maren leaves north."
        ));
        assert!(matches(
            r"costs \$leader",
            MatchMode::Regex,
            "costs $leader"
        ));
        assert!(matches(r"^[$]leader", MatchMode::Regex, "$leader"));
        assert!(matches(r"^[]$]leader", MatchMode::Regex, "$leader"));
        assert!(matches(r"(north|south)$", MatchMode::Regex, "go south"));
        // Text reads `$$` as one dollar and a lone `$` as text.
        assert!(matches("costs $$leader", MatchMode::Text, "costs $leader"));
        assert!(matches("costs $5", MatchMode::Text, "costs $5"));
        assert!(!names_vars("costs $5", MatchMode::Text));
        assert!(!names_vars(r"north\.$", MatchMode::Regex));
        assert!(!names_vars(r"\$leader", MatchMode::Regex));
        assert!(names_vars("${leader}", MatchMode::Text));
    }

    #[test]
    fn without_a_variable_the_regex_is_the_one_the_mode_builds() {
        let s = stores();
        for (p, mode) in [
            ("  The sun rises.  ", MatchMode::Text),
            (" You feel ", MatchMode::StartsWith),
            (r"^(\w+) says '(.*)'$", MatchMode::Regex),
        ] {
            assert_eq!(
                fill_pattern(p, mode, view(&s)).unwrap(),
                mode.regex_source(p),
                "{p:?}"
            );
        }
    }

    #[test]
    fn the_shape_checks_the_rest_of_a_regex() {
        assert!(Regex::new(&shape_of(r"^$leader (leaves|arrives)", MatchMode::Regex)).is_ok());
        assert!(Regex::new(&shape_of(r"^$leader (leaves", MatchMode::Regex)).is_err());
    }

    #[test]
    fn a_send_fills_variables_and_keeps_captures() {
        let s = stores();
        let re = Regex::new(r"^(?P<who>\w+) (\w+)").unwrap();
        let caps = re.captures("Orla waves").unwrap();
        let expand = |template: &str| {
            let mut out = String::new();
            caps.expand(&fill_send(template, &re, Some(view(&s))), &mut out);
            out
        };
        assert_eq!(expand("follow $leader"), "follow Maren");
        assert_eq!(expand("tell ${leader} $1 $2"), "tell Maren Orla waves");
        assert_eq!(expand("kill $foes[2]"), "kill the guard");
        assert_eq!(expand("say $cash"), "say 5$");
        // A group of the pattern wins over a variable of its name.
        assert_eq!(expand("nod $who"), "nod Orla");
        // A name that is no variable stays as written, and `$$` is a dollar.
        assert_eq!(expand("say $nobody $$5"), "say $nobody $5");
        // A whole list is no value, as in a line you type.
        assert_eq!(expand("say $foes"), "say $foes");
    }

    #[test]
    fn captured_text_never_fills_a_variable() {
        let s = stores();
        let re = Regex::new(r"^(\w+) tells you '(.*)'$").unwrap();
        let caps = re.captures("Orla tells you '$leader ${leader}'").unwrap();
        let mut out = String::new();
        caps.expand(&fill_send("say $2", &re, Some(view(&s))), &mut out);
        assert_eq!(out, "say $leader ${leader}");
    }

    /// No pattern a preset ships names a variable, so each still matches
    /// the lines it did, and each send sends what it did.
    #[test]
    fn no_shipped_preset_names_a_variable() {
        let json = include_str!("../../../../fixtures/presets/triggers.json");
        let presets: serde_json::Value = serde_json::from_str(json).unwrap();
        let mut seen = 0;
        let no_group = Regex::new("").unwrap();
        for preset in presets.as_array().unwrap() {
            for trigger in preset["triggers"].as_array().unwrap() {
                let t: crate::trigger::Trigger = serde_json::from_value(trigger.clone()).unwrap();
                for p in &t.patterns {
                    seen += 1;
                    assert!(
                        fixed_source(&p.pattern, p.mode).is_some(),
                        "{} names a variable in {:?}",
                        t.name,
                        p.pattern
                    );
                }
                for action in &t.actions {
                    if let crate::trigger::TriggerAction::Send { template } = action {
                        assert_eq!(
                            fill_send(template, &no_group, None),
                            *template,
                            "{}",
                            t.name
                        );
                    }
                }
            }
        }
        assert!(seen > 50, "{seen}");
    }
}
