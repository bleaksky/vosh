//! A trigger's Lua hides the line it matched with `mud.gag`, or shows
//! other text in its place with `mud.replace`, played through the
//! session's own line step. The lines are the game's own, from
//! `update.c` in the server source, and one made up for a plugin.

use vosh_automation::trigger::{Trigger, TriggerAction};
use vosh_script::Owner;

use super::*;
use crate::script;

const HUNGRY: &str = "You are hungry.";
const RAVEN: &str = "A raven flies west.";

/// A profile and a connection with the plugin `tidy` loaded from `code`.
fn with_plugin(code: &str) -> Live {
    let (mut p, mut c) = (Profile::default(), Connection::default());
    let loaded = c
        .script
        .load_script(Owner::Plugin("tidy".into()), "@tidy/main.lua", code);
    assert!(!loaded.failed, "{:?}", loaded.actions);
    script::apply_actions(&mut p, &mut c, loaded);
    (p, c)
}

/// What one line shows through the line step, with its codes.
fn shown(p: &mut Profile, c: &mut Connection, line: &str) -> String {
    let mut batch = ReadBatch::new(false);
    let _ = line_step(
        p,
        c,
        &mut batch,
        Line {
            bytes: line.as_bytes().to_vec(),
            painted: None,
        },
        vosh_protocol::ansi::plain_text(line.as_bytes()),
        Instant::now(),
        None,
    );
    String::from_utf8_lossy(&batch.out.bytes).into_owned()
}

/// A trigger you keep, on `pattern`, with these actions.
fn kept(name: &str, pattern: &str, actions: Vec<TriggerAction>) -> Trigger {
    let mut actions = actions.into_iter();
    let mut t = Trigger::new(name, pattern, actions.next().expect("an action"));
    t.actions.extend(actions);
    t
}

#[test]
fn a_plugin_shows_its_own_text_in_place_of_a_line_with_its_colors() {
    let (mut p, mut c) = with_plugin(
        r#"mud.trigger("fly", "^(.+) flies (\\w+)\\.$", function(c)
             mud.replace(c[2] .. " flies {red}" .. c[3] .. "{reset}.")
           end)"#,
    );
    let out = shown(&mut p, &mut c, RAVEN);
    assert!(
        out.contains("A raven flies \x1b[31mwest\x1b[0m."),
        "{out:?}"
    );
    assert_eq!(plain(out.as_bytes()).matches(RAVEN).count(), 1, "{out:?}");
}

#[test]
fn a_plugin_hides_a_line_and_the_next_shows() {
    let (mut p, mut c) = with_plugin(r#"mud.trigger("hush", "hungry", function() mud.gag() end)"#);
    let out = shown(&mut p, &mut c, HUNGRY);
    assert!(!plain(out.as_bytes()).contains("hungry"), "{out:?}");
    let out = shown(&mut p, &mut c, RAVEN);
    assert!(plain(out.as_bytes()).contains(RAVEN), "{out:?}");
}

#[test]
fn the_last_replace_wins_and_a_gag_keeps_the_line_hidden() {
    let (mut p, mut c) = with_plugin(
        r#"mud.trigger("one", "hungry", function() mud.replace("first") end)
           mud.trigger("two", "hungry", function() mud.replace("Eat soon.") end)"#,
    );
    let out = plain(shown(&mut p, &mut c, HUNGRY).as_bytes());
    assert!(
        out.contains("Eat soon.") && !out.contains("first"),
        "{out:?}"
    );
    // A trigger you keep hides the line, and no replace brings it back.
    p.triggers
        .set(kept("quiet", "hungry", vec![TriggerAction::Gag]))
        .expect("the trigger compiles");
    let out = plain(shown(&mut p, &mut c, HUNGRY).as_bytes());
    assert!(
        !out.contains("Eat soon.") && !out.contains("hungry"),
        "{out:?}"
    );
}

#[test]
fn the_lua_script_of_a_trigger_you_keep_changes_its_line() {
    let (mut p, mut c) = (Profile::default(), Connection::default());
    p.triggers
        .set(kept(
            "eat",
            r"You are (\w+)\.",
            vec![TriggerAction::Script {
                body: "mud.replace('You are ' .. captures[2] .. '. {yellow}Eat.{reset}')".into(),
            }],
        ))
        .expect("the trigger compiles");
    let out = shown(&mut p, &mut c, HUNGRY);
    assert!(
        out.contains("You are hungry. \x1b[33mEat.\x1b[0m"),
        "{out:?}"
    );
}

/// What one line shows and the rows it logs, through the line step.
fn shown_and_logged(p: &mut Profile, c: &mut Connection, line: &str) -> (String, Vec<String>) {
    let mut batch = ReadBatch::new(false);
    let _ = line_step(
        p,
        c,
        &mut batch,
        Line {
            bytes: line.as_bytes().to_vec(),
            painted: None,
        },
        vosh_protocol::ansi::plain_text(line.as_bytes()),
        Instant::now(),
        Some(1),
    );
    let shown = plain(&batch.out.bytes);
    (shown, batch.log.into_iter().map(|row| row.text).collect())
}

#[test]
fn skip_log_keeps_a_line_that_shows_out_of_the_log_and_only_that_line() {
    let (mut p, mut c) =
        with_plugin(r#"mud.trigger("quiet", "hungry", function() mud.skip_log() end)"#);
    let (out, log) = shown_and_logged(&mut p, &mut c, HUNGRY);
    assert!(out.contains(HUNGRY), "{out:?}");
    assert!(log.is_empty(), "{log:?}");
    let (_, log) = shown_and_logged(&mut p, &mut c, RAVEN);
    assert_eq!(log, [RAVEN]);
}

#[test]
fn pause_log_stops_the_rows_until_resume_log_and_says_so_once() {
    let (mut p, mut c) = (Profile::default(), Connection::default());
    let paused = c.script.eval("mud.pause_log() mud.pause_log()", "=#lua");
    let apply = script::apply_actions(&mut p, &mut c, paused);
    assert_eq!(apply.echoes, [crate::input::said("log paused")]);
    let (out, log) = shown_and_logged(&mut p, &mut c, RAVEN);
    assert!(
        out.contains(RAVEN),
        "a paused log still shows the line: {out:?}"
    );
    assert!(log.is_empty(), "{log:?}");
    let resumed = c.script.eval("mud.resume_log()", "=#lua");
    let apply = script::apply_actions(&mut p, &mut c, resumed);
    assert_eq!(apply.echoes, [crate::input::said("log resumed")]);
    let (_, log) = shown_and_logged(&mut p, &mut c, RAVEN);
    assert_eq!(log, [RAVEN]);
}
