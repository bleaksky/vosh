use serde_json::json;
use vosh_automation::alias::Alias;
use vosh_automation::trigger::{Trigger, TriggerAction};

use super::CopyItems;
use crate::profile::file::ProfileConfig;
use crate::profile::live::{Macro, Profile, Timer};

fn trigger(name: &str, pattern: &str, group: &str) -> Trigger {
    Trigger {
        group: Some(group.into()),
        ..Trigger::new(name, pattern, TriggerAction::Gag)
    }
}

fn mac(key: &str, command: &str, preset: Option<&str>) -> Macro {
    Macro {
        key: key.into(),
        command: command.into(),
        group: None,
        enabled: true,
        preset: preset.map(str::to_string),
    }
}

fn timer(id: u32, name: &str, secs: u32, command: &str) -> Timer {
    Timer {
        id,
        name: name.into(),
        interval_secs: secs,
        command: command.into(),
        enabled: true,
        group: None,
    }
}

fn triggers(list: &[Trigger]) -> CopyItems {
    CopyItems::parse("triggers", &serde_json::to_string(list).unwrap()).unwrap()
}

#[test]
fn a_copy_leaves_out_what_a_preset_brings_and_refuses_what_cannot_save() {
    let preset = Trigger {
        preset: Some("cures".into()),
        ..trigger("sick", "You feel sick", "health")
    };
    let items = triggers(&[preset, trigger("says", "says '", "chat")]);
    let CopyItems::Triggers(list) = &items else {
        panic!("triggers");
    };
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].name, "says");

    let bad = serde_json::to_string(&[trigger("broken", "(", "chat")]).unwrap();
    let err = CopyItems::parse("triggers", &bad).unwrap_err();
    assert!(
        err.starts_with("The trigger broken in chat can't be copied."),
        "{err}"
    );

    let macros =
        serde_json::to_string(&[mac("F1", "kick", Some("combat")), mac("F2", "bash", None)])
            .unwrap();
    let CopyItems::Macros(list) = CopyItems::parse("macros", &macros).unwrap() else {
        panic!("macros");
    };
    assert_eq!(
        list.iter().map(|m| m.key.as_str()).collect::<Vec<_>>(),
        ["F2"]
    );
    let empty = serde_json::to_string(&[mac("F3", "  ", None)]).unwrap();
    assert!(CopyItems::parse("macros", &empty).is_err());

    // The page sends a new timer with no id.
    let sent = json!([{ "id": null, "name": "", "interval_secs": 0, "command": " save ", "enabled": true, "group": " " }]);
    let CopyItems::Timers(list) = CopyItems::parse("timers", &sent.to_string()).unwrap() else {
        panic!("timers");
    };
    assert_eq!(list[0].interval_secs, 1);
    assert_eq!(list[0].command, "save");
    assert_eq!(list[0].group, None);

    assert!(CopyItems::parse("presets", "[]").is_err());
    assert!(CopyItems::parse("aliases", "{").is_err());
}

#[test]
fn a_live_profile_keeps_its_own_unless_you_use_the_copy() {
    let mut p = Profile::default();
    p.triggers.set(trigger("says", "whispers", "chat")).unwrap();
    p.triggers.set(trigger("says", "shouts", "loud")).unwrap();
    let items = triggers(&[
        trigger("says", "says '", "chat"),
        trigger("tells", "tells you", "chat"),
    ]);
    assert_eq!(items.taken_live(&p), [0]);

    assert_eq!(items.copy_live(&mut p, false), 1);
    assert_eq!(
        p.triggers
            .get_in(Some("chat"), "says")
            .unwrap()
            .first_pattern(),
        "whispers"
    );
    assert!(p.triggers.get_in(Some("chat"), "tells").is_some());

    assert_eq!(items.copy_live(&mut p, true), 2);
    assert_eq!(
        p.triggers
            .get_in(Some("chat"), "says")
            .unwrap()
            .first_pattern(),
        "says '"
    );
    // The trigger of the same name in another group is not the same one.
    assert_eq!(
        p.triggers
            .get_in(Some("loud"), "says")
            .unwrap()
            .first_pattern(),
        "shouts"
    );
    assert_eq!(p.triggers.len(), 3);
}

#[test]
fn a_profile_file_takes_aliases_in_their_groups() {
    let mut c = ProfileConfig::default();
    c.aliases
        .push(Alias::new("gg", "get gold").with_group("loot"));
    let sent = serde_json::to_string(&[
        Alias::new(" gg ", "get all.gold").with_group("loot"),
        Alias::new("gg", "give gold"),
    ])
    .unwrap();
    let items = CopyItems::parse("aliases", &sent).unwrap();
    assert_eq!(items.taken_file(&c), [0]);

    assert_eq!(items.copy_file(&mut c, false), 1);
    assert_eq!(c.aliases.len(), 2);
    assert_eq!(c.aliases[0].expansion, "get gold");

    assert_eq!(items.copy_file(&mut c, true), 2);
    assert_eq!(c.aliases.len(), 2);
    assert_eq!(c.aliases[0].expansion, "get all.gold");
    assert_eq!(c.aliases[1].expansion, "give gold");
}

#[test]
fn a_macro_copy_takes_your_key_and_holds_a_preset_macro_off() {
    let mut p = Profile::default();
    p.macros.push(mac("Numpad3", "down", Some("walking")));
    p.macros.push(mac("F2", "bash", None));
    let sent = serde_json::to_string(&[mac("Numpad3", "flee down", None), mac("F2", "kick", None)])
        .unwrap();
    let items = CopyItems::parse("macros", &sent).unwrap();
    // A preset's macro on the key is not one of yours to replace.
    assert_eq!(items.taken_live(&p), [1]);

    assert_eq!(items.copy_live(&mut p, false), 1);
    let on = |p: &Profile, key: &str, preset: bool| {
        p.macros
            .iter()
            .find(|m| m.key == key && m.preset.is_some() == preset)
            .map(|m| (m.command.clone(), m.enabled))
    };
    assert_eq!(on(&p, "F2", false), Some(("bash".into(), true)));
    assert_eq!(on(&p, "Numpad3", false), Some(("flee down".into(), true)));
    assert_eq!(on(&p, "Numpad3", true), Some(("down".into(), false)));

    let mut c = ProfileConfig::default();
    c.macros.push(mac("Numpad3", "down", Some("walking")));
    assert_eq!(items.copy_file(&mut c, true), 2);
    assert!(!c.macros.iter().any(|m| m.preset.is_some() && m.enabled));
}

#[test]
fn a_timer_copy_takes_a_new_id_and_a_replaced_one_keeps_its_own() {
    let mut c = ProfileConfig::default();
    c.timers.push(timer(4, "hunger", 600, "eat bread"));
    c.timers.push(timer(9, "", 300, "save"));
    let sent = serde_json::to_string(&[
        timer(1, "hunger", 900, "eat apple"),
        timer(2, "", 300, "save"),
        timer(3, "", 60, "save"),
    ])
    .unwrap();
    let items = CopyItems::parse("timers", &sent).unwrap();
    // A named timer goes by its name, and one with no name by its interval
    // and command.
    assert_eq!(items.taken_file(&c), [0, 1]);

    assert_eq!(items.copy_file(&mut c, false), 1);
    assert_eq!(
        c.timers.last().map(|t| (t.id, t.interval_secs)),
        Some((10, 60))
    );

    assert_eq!(items.copy_file(&mut c, true), 3);
    let hunger = c.timers.iter().find(|t| t.name == "hunger").unwrap();
    assert_eq!((hunger.id, hunger.command.as_str()), (4, "eat apple"));
    assert_eq!(c.timers.len(), 3);
}
