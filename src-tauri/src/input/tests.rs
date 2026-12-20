use super::profile::{load_profile_file, slash_profile, PROFILE_SAVE_BUSY};
use super::script::slash_script;
use super::slash::{parse_braced_pattern, HELP_TEXT, SLASH_COMMANDS};
use super::target::{read_room_chars, set_room_chars};
use super::*;
use crate::profile::file::ProfileConfig;
use crate::prompt::take_config;
use crate::session::connection::{Connection, RoomChar};
use vosh_automation::alias::Alias;
use vosh_automation::trigger::{HexColor, HighlightStyle, NamedColor, TriggerAction};

fn regex_capture(c: &Connection) -> vosh_prompt::config::RegexCapture {
    match &c.prompt.config().capture {
        vosh_prompt::CaptureConfig::Regex(capture) => capture.clone(),
        other => panic!("a regex capture, got {other:?}"),
    }
}

#[test]
fn prompt_writes_a_regex_capture_to_the_profile() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig::from_legacy(true, "%hp"),
    );
    let ran = run_line(
        &state,
        &mut p,
        &mut c,
        r"#prompt {\[(?<hp>\d+)/(?<maxhp>\d+)hp (?<mana>\d+)m\]}",
    );
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "Vosh reads hp, maxhp, and mana from your prompt with this pattern."
        )]
    );
    let capture = regex_capture(&c);
    assert_eq!(
        capture.lines,
        [r"\[(?<hp>\d+)/(?<maxhp>\d+)hp (?<mana>\d+)m\]"]
    );
    assert!(
        !capture.settle,
        "an unanchored pattern waits for a line end"
    );
    assert_eq!(
        capture.source,
        Some(vosh_prompt::config::CaptureSource::Typed)
    );
    assert!(capture.seen_at.is_some());
    assert!(capture.names.is_empty());
    // The switch and the design stay, and no trigger is written.
    assert!(c.prompt.config().draw);
    assert_eq!(c.prompt.config().template, "%hp");
    assert!(p.triggers.get("prompt-capture").is_none());
    assert!(c.prompt.stage.has_recognizer());

    // An anchored pattern that ends in text settles.
    let ran = run_line(&state, &mut p, &mut c, r"#prompt {^<(?<hp>\d+)hp> $}");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "Vosh reads hp from your prompt with this pattern."
        )]
    );
    assert!(regex_capture(&c).settle);
    // A pattern with no groups only says where your prompt is.
    let ran = run_line(&state, &mut p, &mut c, "#prompt {^> $}");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "Vosh reads your prompt with this pattern."
        )]
    );
}

#[test]
fn prompt_with_a_bad_pattern_changes_nothing() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = run_line(&state, &mut p, &mut c, r"#prompt {^<(?<hp>\d+)hp> $}");
    let before = c.prompt.config().clone();
    let ran = run_line(&state, &mut p, &mut c, r"#prompt {\[(?<hp>\d+}");
    assert!(
        ran.result.echo[0].starts_with("\x1b[2m[Vosh cannot read that pattern."),
        "{:?}",
        ran.result.echo
    );
    assert_eq!(*c.prompt.config(), before);
    let ran = run_line(&state, &mut p, &mut c, "#prompt {");
    assert!(ran.result.echo[0].starts_with("\x1b[2m[usage #prompt"));
}

fn codes_of(c: &Connection) -> vosh_prompt::config::AabahranCapture {
    match &c.prompt.config().capture {
        vosh_prompt::CaptureConfig::Aabahran(codes) => codes.clone(),
        other => panic!("an aabahran capture, got {other:?}"),
    }
}

#[test]
fn prompt_game_stores_the_setting_as_the_game_does_and_says_what_it_reads() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig::from_legacy(true, "%hp"),
    );
    let ran = run_line(
        &state,
        &mut p,
        &mut c,
        "#prompt game {%n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c}",
    );
    assert_eq!(
        ran.result.echo,
        [crate::input::said("Vosh reads Health, Mana, and Moves with their maxes from this prompt. It also reads Tank and Tank health.")]
    );
    assert!(ran.result.bytes.is_empty(), "Vosh never sends it");
    let codes = codes_of(&c);
    assert_eq!(codes.prompt, "%n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c");
    assert_eq!(codes.fprompt, "");
    assert!(codes.follow_game);
    assert_eq!(
        codes.source,
        Some(vosh_prompt::config::CaptureSource::Typed)
    );
    assert!(codes.seen_at.is_some());
    assert!(c.prompt.stage.has_recognizer());
    assert_eq!(c.prompt.config().template, "%hp", "the design stays");

    // As do_prompt stores it: prompt all, and a space added.
    let _ = run_line(&state, &mut p, &mut c, "#prompt game {all}");
    assert_eq!(codes_of(&c).prompt, "%n%P%C<%hhp %mm %vmv> ");
    let _ = run_line(&state, &mut p, &mut c, "#prompt game {<%hhp>}");
    assert_eq!(codes_of(&c).prompt, "<%hhp> ");
    // No space around the setting reaches the game.
    let _ = run_line(&state, &mut p, &mut c, "#prompt game { <%hhp %mm> }");
    assert_eq!(codes_of(&c).prompt, "<%hhp %mm> ");
    let _ = run_line(&state, &mut p, &mut c, "#prompt game { all }");
    assert_eq!(codes_of(&c).prompt, "%n%P%C<%hhp %mm %vmv> ");
}

#[test]
fn prompt_game_says_every_warning_and_refuses_what_it_cannot_read() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line(&state, &mut p, &mut c, "#prompt game {<%h%m %vmv>}");
    assert_eq!(
        ran.result.echo,
        [
            crate::input::said("Vosh reads Moves from this prompt."),
            crate::input::said("Vosh cannot tell where Health ends and Mana begins. Put a space between them in the game.")
        ]
    );
    // The game keeps a typed backtick only from trust 55.
    trusted(&mut c);
    let before = c.prompt.config().clone();
    let ran = run_line(&state, &mut p, &mut c, "#prompt game {<`%h>}");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "A color code runs into %h. Put a space between them in the game."
        )]
    );
    assert_eq!(*c.prompt.config(), before);
    let ran = run_line(&state, &mut p, &mut c, "#prompt game {off}");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "That turns prompts off in the game. Type the prompt setting you use."
        )]
    );
    let ran = run_line(&state, &mut p, &mut c, "#prompt game");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "usage #prompt game {your PROMPT setting}"
        )]
    );
}

/// Char.Status for an immortal with trust 55, whose typed backticks
/// the game keeps.
fn trusted(c: &mut Connection) {
    c.prompt.observe(
        "Char.Status",
        serde_json::json!({"name": "Tester", "level": 60}),
        chrono::Local::now().fixed_offset(),
    );
}

#[test]
fn prompt_game_stores_what_the_game_keeps_of_your_backticks() {
    // A mortal, or anyone before Char.Status names a level, loses
    // each backtick and the character after it.
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = run_line(&state, &mut p, &mut c, "#prompt game {`(240)[%h/%Hhp]}");
    assert_eq!(codes_of(&c).prompt, "240)[%h/%Hhp] ");
    trusted(&mut c);
    let _ = run_line(&state, &mut p, &mut c, "#prompt game {`(240)[%h/%Hhp]}");
    assert_eq!(codes_of(&c).prompt, "`(240)[%h/%Hhp] ");
}

#[test]
fn prompt_fight_sets_the_fight_prompt_beside_your_prompt() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    trusted(&mut c);
    let ran = run_line(&state, &mut p, &mut c, "#prompt fight {`1%h``hp [%p] >}");
    assert_eq!(
        ran.result.echo,
        [crate::input::said("Vosh does not read your prompt in this profile. Type #prompt game and your prompt setting in braces to start.")]
    );
    assert!(c.prompt.config().capture.is_none());
    let _ = run_line(&state, &mut p, &mut c, "#prompt game {<%hhp>}");
    let ran = run_line(&state, &mut p, &mut c, "#prompt fight {`1%h``hp [%p] >}");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "Vosh reads Health from this fight prompt. It also reads Tank health."
        )]
    );
    let codes = codes_of(&c);
    assert_eq!(codes.prompt, "<%hhp> ");
    assert_eq!(codes.fprompt, "`1%h``hp [%p] > ");
    let _ = run_line(&state, &mut p, &mut c, "#prompt fight {off}");
    assert_eq!(codes_of(&c).fprompt, "");
    assert_eq!(codes_of(&c).prompt, "<%hhp> ");
}

#[test]
fn prompt_alone_says_how_vosh_reads_your_prompt() {
    let now = chrono::DateTime::parse_from_rfc3339("2026-09-29T17:30:00-05:00").unwrap();
    let status = |c: &Connection| super::prompt::prompt_status(c, now).echo;
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    assert_eq!(
        status(&c),
        [crate::input::said("Vosh does not read your prompt in this profile. Type #prompt game and your prompt setting in braces to start.")]
    );
    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig::from_legacy(true, "%hp"),
    );
    let _ = run_line(
        &state,
        &mut p,
        &mut c,
        "#prompt game {%n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c}",
    );
    assert_eq!(
        status(&c),
        [crate::input::said("Vosh reads your prompt from the codes %n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c. No prompt has matched since you connected. Drawing is on. It shows in the text.")]
    );
    c.prompt.connect(true);
    let matched = chrono::DateTime::parse_from_rfc3339("2026-09-29T05:04:00-05:00").unwrap();
    c.prompt.note_prompt(matched);
    assert_eq!(
        status(&c),
        [crate::input::said("Vosh reads your prompt from the codes %n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c. It last matched at 5:04. Drawing is on. It shows in the text.")]
    );
    // Three pulses with no prompt.
    for _ in 0..4 {
        c.prompt
            .observe("Char.Vitals", serde_json::json!({"hp": 1}), now);
    }
    assert_eq!(
        status(&c)[1],
        crate::input::said(
            "No prompt has matched since 5:04. If you changed it in the game, point at it again."
        )
    );
    let _ = run_line(&state, &mut p, &mut c, r"#prompt {^<(?<hp>\d+)hp> $}");
    let config = vosh_prompt::PromptConfig {
        draw: false,
        ..c.prompt.config().clone()
    };
    take_config(&mut p, &mut c, config);
    c.prompt.observe(
        "Char.Prompt",
        serde_json::json!({"enabled": false, "prompt": "%h ", "fprompt": ""}),
        now,
    );
    assert_eq!(
        status(&c),
        [
            crate::input::said("Vosh reads your prompt with a pattern you pointed at. It last matched at 5:04. Drawing is off. It shows in the text."),
            crate::input::said("You turned prompts off in the game. Type prompt in the game to turn them back on.")
        ]
    );
}

#[test]
fn prompt_show_picks_where_your_prompt_shows_and_the_status_says_it() {
    use vosh_prompt::PromptShow;
    let now = chrono::DateTime::parse_from_rfc3339("2026-09-30T09:00:00-05:00").unwrap();
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    // With nothing reading your prompt there is nothing to show.
    let ran = run_line(&state, &mut p, &mut c, "#prompt show pinned");
    assert_eq!(
        ran.result.echo,
        [crate::input::said("Vosh does not read your prompt in this profile. Type #prompt game and your prompt setting in braces to start.")]
    );
    assert_eq!(c.prompt.config().show, PromptShow::Text);

    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig::from_legacy(true, "%hp"),
    );
    let _ = run_line(
        &state,
        &mut p,
        &mut c,
        "#prompt game {%n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c}",
    );
    for (line, show, echo, status) in [
        (
            "#prompt show pinned",
            PromptShow::Pinned,
            "Your latest prompt shows pinned above the command line.",
            "It shows pinned above the command line.",
        ),
        (
            "#prompt show Lifted",
            PromptShow::Lifted,
            "Each prompt shows on a raised band in the text.",
            "It shows lifted in the text.",
        ),
        (
            "#prompt show text",
            PromptShow::Text,
            "Your prompt shows in the text.",
            "It shows in the text.",
        ),
    ] {
        let ran = run_line(&state, &mut p, &mut c, line);
        assert_eq!(ran.result.echo, [crate::input::said(echo)], "{line}");
        assert_eq!(c.prompt.config().show, show, "{line}");
        let said = super::prompt::prompt_status(&c, now).echo;
        assert!(
            said[0].ends_with(&format!("Drawing is on. {status}]\x1b[0m")),
            "{said:?}"
        );
    }
    // The design and the capture stay.
    assert_eq!(c.prompt.config().template, "%hp");
    assert!(c.prompt.config().capture.is_aabahran());

    for line in ["#prompt show", "#prompt show sideways"] {
        let ran = run_line(&state, &mut p, &mut c, line);
        assert_eq!(
            ran.result.echo,
            [crate::input::said(
                "usage #prompt show text | lifted | pinned"
            )],
            "{line}"
        );
    }
    assert_eq!(c.prompt.config().show, PromptShow::Text);
    // The help names it.
    assert!(super::slash::HELP_TEXT.contains("#prompt show text|lifted|pinned"));
}

#[test]
fn prompt_default_puts_the_default_design_in_place_and_keeps_yours() {
    use vosh_prompt::{PromptShow, DEFAULT_DESIGN};
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig {
            show: PromptShow::Pinned,
            ..vosh_prompt::PromptConfig::from_legacy(true, "%hp")
        },
    );
    let _ = run_line(
        &state,
        &mut p,
        &mut c,
        "#prompt game {%n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c}",
    );
    let capture = c.prompt.config().capture.clone();

    let ran = run_line(&state, &mut p, &mut c, "#prompt default");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "Your design is now Vosh's default. Vosh keeps the one you had as an earlier design."
        )]
    );
    let leftover = &ran.result.bytes;
    assert!(leftover.is_empty(), "{leftover:?}");
    let config = c.prompt.config();
    assert_eq!(config.template, DEFAULT_DESIGN);
    assert_eq!(config.previous_templates, ["%hp"]);
    // The switch, the place and the capture stay.
    assert!(config.draw);
    assert_eq!(config.show, PromptShow::Pinned);
    assert_eq!(config.capture, capture);
    // A save writes the [ui] copy from the table.
    let file = crate::profile::file::ProfileConfig::from_profile(&p);
    assert_eq!(file.ui.prompt_template, DEFAULT_DESIGN);

    let ran = run_line(&state, &mut p, &mut c, "#prompt default");
    assert_eq!(
        ran.result.echo,
        [crate::input::said("Your design is already Vosh's default.")]
    );
    assert_eq!(c.prompt.config().previous_templates, ["%hp"]);

    let ran = run_line(&state, &mut p, &mut c, "#prompt default please");
    assert_eq!(
        ran.result.echo,
        [crate::input::said("usage #prompt default")]
    );
    // The help names it.
    assert!(super::slash::HELP_TEXT.contains("#prompt default "));
}

/// Same as the game for the PROMPT these tests type, as the game stores
/// it, for a mortal.
fn same_as_the_game() -> String {
    vosh_prompt::card::presets::game(
        vosh_prompt::testkit::mud::PROMPT,
        "",
        vosh_prompt::aabahran::Who::default(),
    )
    .expect("the codes compile")
}

#[test]
fn prompt_draw_turns_drawing_on_and_off() {
    // No design and nothing reads the prompt yet.
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig::from_legacy(false, ""),
    );
    let ran = run_line(&state, &mut p, &mut c, "#prompt draw on");
    assert_eq!(
        ran.result.echo,
        [
            crate::input::said("Drawing is on. Vosh draws your design in place of your prompt."),
            crate::input::said("Vosh does not read your prompt in this profile. Type #prompt game and your prompt setting in braces to start."),
        ]
    );
    let leftover = &ran.result.bytes;
    assert!(leftover.is_empty(), "{leftover:?}");
    let config = c.prompt.config();
    assert!(config.draw);
    // Drawing with no design follows the game, as Settings does. With
    // no codes to follow you see the game's own prompt.
    assert!(config.mirror);
    assert_eq!(config.template, "");
    assert!(!c.prompt.draws());
    let file = crate::profile::file::ProfileConfig::from_profile(&p);
    assert!(file.ui.prompt_template_enabled);

    // Once Vosh reads your codes it draws them as the game does.
    let _ = run_line(
        &state,
        &mut p,
        &mut c,
        "#prompt game {%n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c}",
    );
    assert_eq!(c.prompt.config().template, same_as_the_game());
    assert!(c.prompt.draws());
    let ran = run_line(&state, &mut p, &mut c, "#prompt draw off");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "Drawing is off. You see the game's own prompt again."
        )]
    );
    assert!(!c.prompt.config().draw);
    assert_eq!(
        c.prompt.config().template,
        same_as_the_game(),
        "the design stays"
    );
    assert!(c.prompt.config().mirror);
    let ran = run_line(&state, &mut p, &mut c, "#prompt draw ON");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "Drawing is on. Vosh draws your design in place of your prompt."
        )]
    );
    for line in ["#prompt draw", "#prompt draw maybe"] {
        let ran = run_line(&state, &mut p, &mut c, line);
        assert_eq!(
            ran.result.echo,
            [crate::input::said("usage #prompt draw on | off")],
            "{line}"
        );
    }
    assert!(c.prompt.config().draw);
    // The help names it.
    assert!(super::slash::HELP_TEXT.contains("#prompt draw on|off"));

    // A pattern of another game gives no codes to follow, so drawing on
    // with no design still shows the game's own prompt, and says so.
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig::from_legacy(false, ""),
    );
    let _ = run_line(&state, &mut p, &mut c, r"#prompt {^<(?<hp>\d+)hp> $}");
    let ran = run_line(&state, &mut p, &mut c, "#prompt draw on");
    assert_eq!(
        ran.result.echo,
        [
            crate::input::said("Drawing is on. Vosh draws your design in place of your prompt."),
            crate::input::said("You have no design yet, so you see the game's own prompt. Pick one in the Edit the prompt card."),
        ]
    );
    assert!(c.prompt.config().draw);
    assert!(c.prompt.config().mirror);
    assert!(!c.prompt.draws());
    // So do codes the game sent that Vosh cannot draw, where a color
    // runs into a code.
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig {
            capture: vosh_prompt::CaptureConfig::Aabahran(vosh_prompt::config::AabahranCapture {
                prompt: "<`%h> ".into(),
                ..vosh_prompt::config::AabahranCapture::default()
            }),
            ..vosh_prompt::PromptConfig::from_legacy(false, "")
        },
    );
    let ran = run_line(&state, &mut p, &mut c, "#prompt draw on");
    assert_eq!(
        ran.result.echo[1],
        crate::input::said("You have no design yet, so you see the game's own prompt. Pick one in the Edit the prompt card.")
    );
    assert!(!c.prompt.draws());
}

#[test]
fn prompt_default_says_what_else_it_takes_to_see_the_design() {
    // Drawing off.
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig::from_legacy(false, "%hp"),
    );
    let _ = run_line(
        &state,
        &mut p,
        &mut c,
        "#prompt game {%n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c}",
    );
    let ran = run_line(&state, &mut p, &mut c, "#prompt default");
    assert_eq!(
        ran.result.echo,
        [
            crate::input::said("Your design is now Vosh's default. Vosh keeps the one you had as an earlier design."),
            crate::input::said("Turn on Draw your own prompt in Settings under Input, then Prompt, to see it.")
        ]
    );
    assert!(!c.prompt.config().draw);

    // Nothing reads your prompt yet, and there was no design to keep.
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line(&state, &mut p, &mut c, "#prompt default");
    assert_eq!(
        ran.result.echo,
        [
            crate::input::said("Your design is now Vosh's default."),
            crate::input::said("Vosh does not read your prompt in this profile. Type #prompt game and your prompt setting in braces to start."),
            crate::input::said("Turn on Draw your own prompt in Settings under Input, then Prompt, to see it.")
        ]
    );
    assert_eq!(c.prompt.config().template, vosh_prompt::DEFAULT_DESIGN);
    let leftover = &c.prompt.config().previous_templates;
    assert!(leftover.is_empty(), "{leftover:?}");

    // A fresh profile follows the game, so Vosh's default is a choice
    // that keeps nothing, and it still hears what else it takes.
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(&mut p, &mut c, vosh_prompt::PromptConfig::fresh());
    let _ = run_line(
        &state,
        &mut p,
        &mut c,
        "#prompt game {%n%P%C[%h/%Hhp %m/%Mmn %v/%Vmv]%c}",
    );
    assert_eq!(c.prompt.config().template, same_as_the_game());
    let ran = run_line(&state, &mut p, &mut c, "#prompt default");
    assert_eq!(
        ran.result.echo,
        [
            crate::input::said("Your design is now Vosh's default."),
            crate::input::said(
                "Turn on Draw your own prompt in Settings under Input, then Prompt, to see it."
            )
        ]
    );
    assert!(!c.prompt.config().mirror);
    // New codes leave the default you chose alone.
    let _ = run_line(
        &state,
        &mut p,
        &mut c,
        "#prompt game {%n%P%C<%hhp %mm %vmv> }",
    );
    assert_eq!(c.prompt.config().template, vosh_prompt::DEFAULT_DESIGN);
    let ran = run_line(&state, &mut p, &mut c, "#prompt default");
    assert_eq!(
        ran.result.echo,
        [
            crate::input::said("Your design is already Vosh's default."),
            crate::input::said(
                "Turn on Draw your own prompt in Settings under Input, then Prompt, to see it."
            )
        ]
    );
    assert_eq!(c.prompt.config().template, vosh_prompt::DEFAULT_DESIGN);
    let leftover = &c.prompt.config().previous_templates;
    assert!(leftover.is_empty(), "{leftover:?}");
}

/// A table with the pattern the move from a capture trigger wrote.
fn migrated() -> vosh_prompt::PromptConfig {
    vosh_prompt::PromptConfig {
        capture: vosh_prompt::CaptureConfig::Regex(vosh_prompt::config::RegexCapture {
            lines: vec![r"\[(?<hp>\d+)/(?<maxhp>\d+)hp\]".into()],
            source: Some(vosh_prompt::config::CaptureSource::Migrated),
            ..vosh_prompt::config::RegexCapture::default()
        }),
        ..vosh_prompt::PromptConfig::from_legacy(true, "%hp")
    }
}

#[test]
fn prompt_says_in_one_sentence_why_the_moved_pattern_stayed() {
    let now = chrono::DateTime::parse_from_rfc3339("2026-09-30T09:00:00-05:00").unwrap();
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(&mut p, &mut c, migrated());
    c.prompt.connect(true);
    c.prompt.observe(
        "Char.Prompt",
        serde_json::json!({"enabled": true, "prompt": "<`%h> ", "fprompt": ""}),
        now,
    );
    assert_eq!(*c.prompt.config(), migrated(), "the pattern stays");
    assert_eq!(
        super::prompt::prompt_status(&c, now).echo,
        [
            crate::input::said("Vosh reads your prompt with a pattern you pointed at. No prompt has matched since you connected. Drawing is on. It shows in the text."),
            crate::input::said("Vosh kept the pattern from your old capture trigger because a color code runs into %h in the prompt the game sent."),
        ]
    );
    // Once the game sends a prompt Vosh reads, the pattern switches
    // and the reason goes.
    c.prompt.observe(
        "Char.Prompt",
        serde_json::json!({"enabled": true, "prompt": "<%hhp> ", "fprompt": ""}),
        now,
    );
    assert_eq!(
        super::prompt::prompt_status(&c, now).echo,
        [crate::input::said("Vosh reads your prompt from the codes <%hhp>. No prompt has matched since you connected. Drawing is on. It shows in the text.")]
    );
}

#[test]
fn a_pattern_you_set_never_switches_to_the_codes_the_game_sends() {
    let now = chrono::DateTime::parse_from_rfc3339("2026-09-30T09:00:00-05:00").unwrap();
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(&mut p, &mut c, migrated());
    c.prompt.connect(true);
    let _ = run_line(
        &state,
        &mut p,
        &mut c,
        r"#prompt {\[(?<hp>\d+)/(?<maxhp>\d+)hp\]}",
    );
    let typed = c.prompt.config().clone();
    assert!(!typed.capture.is_migrated());
    c.prompt.observe(
        "Char.Prompt",
        serde_json::json!({"enabled": true, "prompt": "<%hhp> ", "fprompt": ""}),
        now,
    );
    assert_eq!(*c.prompt.config(), typed);

    // #unprompt leaves nothing to switch.
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(&mut p, &mut c, migrated());
    c.prompt.connect(true);
    let _ = run_line(&state, &mut p, &mut c, "#unprompt");
    c.prompt.observe(
        "Char.Prompt",
        serde_json::json!({"enabled": true, "prompt": "<%hhp> ", "fprompt": ""}),
        now,
    );
    assert!(c.prompt.config().capture.is_none());
}

#[test]
fn unprompt_stops_reading_and_keeps_the_design() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    take_config(
        &mut p,
        &mut c,
        vosh_prompt::PromptConfig::from_legacy(true, "%hp"),
    );
    let ran = run_line(&state, &mut p, &mut c, "#unprompt");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "Vosh does not read your prompt in this profile."
        )]
    );
    let _ = run_line(&state, &mut p, &mut c, r"#prompt {^<(?<hp>\d+)hp> $}");
    let ran = run_line(&state, &mut p, &mut c, "#unprompt");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(
            "Vosh stopped reading your prompt. Your design stays saved."
        )]
    );
    assert!(c.prompt.config().capture.is_none());
    assert!(!c.prompt.stage.has_recognizer());
    assert_eq!(c.prompt.config().template, "%hp");
    assert!(c.prompt.config().draw);
}

/// Run `lines` through the pipeline the way the typed path does and
/// note each one.
fn effects_of(lines: &[&str]) -> LineEffects {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let mut effects = LineEffects::default();
    for line in lines {
        let ran = run_line(&state, &mut p, &mut c, line);
        effects.note_ran(line, &ran);
    }
    effects
}

const DIRTY: LineEffects = LineEffects {
    replaced: false,
    dirty: true,
    tick_before: None,
    prompt: None,
    quick_keys: false,
};

const REPLACED: LineEffects = LineEffects {
    replaced: true,
    dirty: false,
    tick_before: None,
    prompt: None,
    quick_keys: false,
};

/// Whether `line` changed the tick settings of `p`.
fn changes_tick(p: &mut Profile, c: &mut Connection, line: &str) -> bool {
    run_line(&AppState::default(), p, c, line)
        .tick_before
        .is_some()
}

#[test]
fn a_tick_command_that_changes_a_setting_says_so() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    for line in [
        "#tick warn at 10",
        "#tick warn at 5",
        "#tick warn message duck",
        "#tick warn color red",
        "#tick warn off",
        "#tick interval 40",
        "#tick on {^The sun}",
        "#tick off",
        "#tick fire score",
        "#tick nofire",
        "#tick sound off",
        "#tick disable",
        "#tick enable",
    ] {
        assert!(changes_tick(&mut p, &mut c, line), "{line}");
    }
}

#[test]
fn a_line_that_leaves_the_tick_settings_alone_says_nothing() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = run_line(&state, &mut p, &mut c, "#tick warn at 10");
    for line in [
        "look",
        "#tick",
        "#tick warn",
        "#tick reset",
        "#tick warn at 10",
        "#tick warn at nonsense",
        "#tick interval 0",
        "#alias greet wave",
    ] {
        assert!(!changes_tick(&mut p, &mut c, line), "{line}");
    }
}

#[test]
fn the_effects_remember_a_tick_change_across_the_run() {
    let effects = effects_of(&["#tick warn at 10", "#tick warn at 5", "look"]);
    assert_eq!(effects.tick_before, Some(TickConfig::default()));
    assert!(effects.dirty);
    assert_eq!(effects_of(&["#tick", "look"]).tick_before, None);
}

#[test]
fn slash_commands_mark_the_profile_dirty() {
    for line in [
        "#alias greet wave",
        "#trigger flee {^You flee} send look",
        "  #var x 1",
    ] {
        assert_eq!(effects_of(&[line]), DIRTY, "{line}");
    }
    assert_eq!(effects_of(&["look", "greet"]), LineEffects::default());
}

#[test]
fn profile_save_load_and_reset_wait_for_the_relaunch_after_the_wizard() {
    let state = AppState::default();
    state
        .relaunch_pending
        .store(true, std::sync::atomic::Ordering::Release);
    let mut p = Profile::default();
    p.aliases
        .set(vosh_automation::alias::Alias::new("kk", "kick %1"));
    for sub in ["save", "load", "reset"] {
        let mut replaced = false;
        let result = slash_profile(
            &state,
            &mut p,
            &mut Connection::default(),
            sub,
            &mut replaced,
        );
        assert_eq!(
            result.echo,
            [crate::input::said(
                "Quit Vosh and open it again to finish the move to loadouts."
            )],
            "{sub}"
        );
        assert!(!replaced, "{sub}");
        assert!(p.aliases.get("kk").is_some(), "{sub}");
    }
}

/// `#profile save` in the app data folder of `state`, again while
/// another test holds the persist lock the save only tries. It
/// compares against the busy echo the save itself builds, so a new
/// wording or format cannot stop the retry, and it panics when the
/// lock stays held for 10 s, so a test that leaks a guard fails
/// instead of hanging.
fn save_profile_in(state: &AppState, p: &mut Profile) -> InputResult {
    let busy = InputResult::error(PROFILE_SAVE_BUSY).echo;
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
    loop {
        let result = slash_profile(state, p, &mut Connection::default(), "save", &mut false);
        if result.echo != busy {
            return result;
        }
        assert!(
            std::time::Instant::now() < deadline,
            "PERSIST_LOCK held too long"
        );
        std::thread::yield_now();
    }
}

#[test]
fn profile_and_script_commands_use_the_app_data_folder() {
    let dir = tempfile::tempdir().unwrap();
    let app_data = dir.path();
    let state = AppState::default();
    state.app_data.set(app_data.to_path_buf()).unwrap();
    let mut p = Profile::default();
    p.aliases
        .set(vosh_automation::alias::Alias::new("kk", "kick %1"));
    // A profile with no name, before any profile loads, has no file to
    // save to.
    let saved = save_profile_in(&state, &mut p);
    assert_eq!(
        saved.echo,
        [crate::input::said("could not resolve profile path")]
    );
    assert!(!app_data.join("profile.toml").exists());

    // A fresh profile. Its name names its file, and its first save
    // writes it.
    p.name = Some("Healer".into());
    let healer = app_data.join("profiles").join("Healer.toml");
    let saved = save_profile_in(&state, &mut p);
    assert_eq!(
        saved.echo,
        [crate::input::said(&format!(
            "profile saved to {}",
            healer.display()
        ))]
    );
    assert!(healer.exists());
    assert!(!app_data.join("profile.toml").exists());

    let mut fresh = Profile {
        name: Some("Healer".into()),
        ..Profile::default()
    };
    let mut replaced = false;
    let loaded = slash_profile(
        &state,
        &mut fresh,
        &mut Connection::default(),
        "load",
        &mut replaced,
    );
    assert_eq!(
        loaded.echo[0],
        crate::input::said(&format!("profile loaded from {}", healer.display()))
    );
    assert!(replaced);
    assert!(fresh.aliases.get("kk").is_some());

    let script = app_data.join("scripts").join("greet.lua");
    std::fs::create_dir_all(script.parent().unwrap()).unwrap();
    std::fs::write(&script, "local greeting = 'hi'\n").unwrap();
    let loaded = slash_script(
        &state,
        &mut fresh,
        &mut Connection::default(),
        "load greet",
        &mut ApplyResult::default(),
    );
    assert_eq!(
        loaded.echo,
        [crate::input::said(&format!("loaded {}", script.display()))]
    );
}

#[test]
fn a_reset_replaces_the_profile_and_saves_nothing() {
    for line in ["#profile reset", "#profile  reset", "# profile reset"] {
        assert_eq!(effects_of(&[line]), REPLACED, "{line}");
    }
    // An edit before the reset is gone with it. An edit after it
    // says the live state is wanted.
    assert_eq!(effects_of(&["#alias a b", "#profile reset"]), REPLACED);
    assert_eq!(
        effects_of(&["#profile reset", "#alias a b"]),
        LineEffects {
            replaced: true,
            dirty: true,
            tick_before: None,
            prompt: None,
            quick_keys: false,
        }
    );
}

#[test]
fn a_load_replaces_the_profile_only_when_its_file_reads() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Healer.toml");
    std::fs::write(&path, "tracked = = [\n").unwrap();
    let mut p = Profile::default();
    let _ = process(&mut p, "#alias greet wave");

    let mut replaced = false;
    let r = load_profile_file(&mut p, &mut Connection::default(), &path, &mut replaced);
    assert!(!replaced);
    assert!(r.echo[0].contains("load failed"), "{:?}", r.echo);
    assert!(p.aliases.get("greet").is_some());
    // So the alias still saves, and a reset before it stays unsaved.
    let mut effects = LineEffects::default();
    effects.note("#alias greet wave", false);
    effects.note("#profile load", replaced);
    assert_eq!(effects, DIRTY);
    let mut effects = REPLACED;
    effects.note("#profile load", replaced);
    assert_eq!(effects, REPLACED);

    ProfileConfig::default().save(&path).unwrap();
    let _ = load_profile_file(&mut p, &mut Connection::default(), &path, &mut replaced);
    assert!(replaced);
    assert!(p.aliases.get("greet").is_none());
    let mut effects = DIRTY;
    effects.note("#profile load", replaced);
    assert_eq!(effects, REPLACED);
}

#[test]
fn a_reset_or_load_that_echoes_saves_nothing() {
    // Loadout mode turns the pair into echoes, and an echo is no
    // change to save.
    let mut effects = LineEffects::default();
    effects.note("#profile reset", false);
    effects.note("#profile load", false);
    assert_eq!(effects, LineEffects::default());
}

#[test]
fn a_lua_alias_body_that_changes_durable_state_marks_the_profile_dirty() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    p.aliases
        .set(Alias::new("kk", "ignored").with_script("mud.send('kick')"));
    p.aliases
        .set(Alias::new("keep", "ignored").with_script("mud.alias('greet', 'wave')"));
    let mut effects = LineEffects::default();
    for line in ["kk", "look"] {
        let ran = run_line(&state, &mut p, &mut c, line);
        effects.note_ran(line, &ran);
    }
    assert_eq!(effects, LineEffects::default());
    let ran = run_line(&state, &mut p, &mut c, "keep");
    effects.note_ran("keep", &ran);
    assert_eq!(effects, DIRTY);
}

#[test]
fn lua_a_line_runs_hands_on_all_it_asks_for() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line(
        &state,
        &mut p,
        &mut c,
        "#lua mud.echo('hi') mud.send('look') mud.timer(1, function() end) \
         mud.input('#echo again') mud.set_prompt_var('mark', 'on')",
    );
    let leftover = &ran.result.echo;
    assert!(leftover.is_empty(), "{leftover:?}");
    let leftover = &ran.result.bytes;
    assert!(leftover.is_empty(), "{leftover:?}");
    assert_eq!(ran.lua.echoes, ["hi"]);
    assert_eq!(ran.lua.send_bytes, b"look\r\n");
    assert_eq!(ran.lua.new_timers.len(), 1);
    assert_eq!(
        ran.lua.inputs,
        [(LineFrom::YourLua, "#echo again".to_string())]
    );
    assert!(ran.lua.prompt_vars_changed);
}

/// A state whose app data folder is a new temporary folder, and its
/// scripts folder.
fn state_with_scripts() -> (tempfile::TempDir, AppState, std::path::PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let state = AppState::default();
    state.app_data.set(dir.path().to_path_buf()).unwrap();
    let scripts = dir.path().join("scripts");
    std::fs::create_dir_all(&scripts).unwrap();
    (dir, state, scripts)
}

/// The text of each `[lua]` error line in `echoes`.
fn lua_errors(echoes: &[String]) -> Vec<String> {
    echoes
        .iter()
        .filter_map(|line| {
            line.strip_prefix("\x1b[90m[lua]\x1b[0m \x1b[31m")?
                .strip_suffix("\x1b[0m")
                .map(str::to_string)
        })
        .collect()
}

#[test]
fn script_reload_reads_each_file_again_in_load_order() {
    let (_dir, state, scripts) = state_with_scripts();
    let mut p = Profile::default();
    let mut c = Connection::default();
    std::fs::write(
        scripts.join("b.lua"),
        "mud.echo('b one') mud.timer(60, function() end)",
    )
    .unwrap();
    std::fs::write(scripts.join("a.lua"), "mud.echo('a one')").unwrap();
    let first = [
        run_line(&state, &mut p, &mut c, "#script load b"),
        run_line(&state, &mut p, &mut c, "#script load a"),
    ];
    assert_eq!(first[0].lua.new_timers.len(), 1);
    // You edit both, and b now has a typo.
    std::fs::write(scripts.join("b.lua"), "mud.echo('b two')\nmud.ech('x')").unwrap();
    std::fs::write(scripts.join("a.lua"), "mud.echo('a two')").unwrap();
    let ran = run_line(&state, &mut p, &mut c, "#script reload");
    assert_eq!(ran.result.echo, [crate::input::said("scripts reloaded")]);
    // In load order, and the error in b stops nothing after it.
    assert_eq!(
        ran.lua.echoes,
        [
            "b two",
            "\x1b[90m[lua]\x1b[0m \x1b[31mb.lua:2: attempt to call a nil value (field 'ech')\x1b[0m",
            "a two",
        ]
    );
    // b failed, so it keeps the timer it had.
    let leftover = &ran.lua.cancel_timers;
    assert!(leftover.is_empty(), "{leftover:?}");
    // A file that went away leaves its script as it was.
    std::fs::remove_file(scripts.join("a.lua")).unwrap();
    std::fs::write(
        scripts.join("b.lua"),
        "mud.echo('b three') mud.timer(60, function() end)",
    )
    .unwrap();
    let ran = run_line(&state, &mut p, &mut c, "#script reload");
    assert_eq!(
        lua_errors(&ran.lua.echoes),
        ["Vosh could not read a.lua and left it as it was."]
    );
    assert_eq!(ran.lua.echoes[0], "b three");
    // The timer the last good run of b started goes, and a new one starts.
    assert_eq!(ran.lua.cancel_timers.len(), 1);
    assert_eq!(ran.lua.new_timers.len(), 1);
    assert_eq!(c.script.loaded_script_names(), ["a.lua", "b.lua"]);
}

#[test]
fn script_reload_reads_a_plugin_again_too() {
    let (dir, state, _scripts) = state_with_scripts();
    let plugin = dir.path().join("plugins").join("meals");
    std::fs::create_dir_all(&plugin).unwrap();
    std::fs::write(plugin.join("manifest.toml"), "[plugin]\nname = \"meals\"\n").unwrap();
    std::fs::write(
        plugin.join("main.lua"),
        "mud.trigger('hunger', 'You are hungry', function() mud.echo('eat') end)",
    )
    .unwrap();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let outcome = c.script.load_script(
        vosh_script::Owner::Plugin("meals".into()),
        "@meals/main.lua",
        &std::fs::read_to_string(plugin.join("main.lua")).unwrap(),
    );
    assert!(!outcome.failed);
    std::fs::write(
        plugin.join("main.lua"),
        "mud.trigger('hunger', 'You are hungry', function() mud.echo('eat now') end)",
    )
    .unwrap();
    run_line(&state, &mut p, &mut c, "#script reload");
    let fired = c.script.match_line("You are hungry.");
    let apply = crate::script::apply_actions(&mut p, &mut c, fired);
    assert_eq!(apply.echoes, ["eat now"]);
}

#[test]
fn script_reload_tries_again_a_plugin_whose_first_load_failed() {
    let (dir, state, _scripts) = state_with_scripts();
    let plugin = dir.path().join("plugins").join("meals");
    std::fs::create_dir_all(&plugin).unwrap();
    std::fs::write(plugin.join("manifest.toml"), "[plugin]\nname = \"meals\"\n").unwrap();
    std::fs::write(
        plugin.join("main.lua"),
        "mud.trigger('hunger', 'You are hungry')",
    )
    .unwrap();
    let mut p = Profile::default();
    let mut c = Connection::default();
    p.plugins.enabled = vec!["meals".into()];
    let launch =
        crate::app::plugins::follow_profile_plugins(&mut p, &mut c, &dir.path().join("plugins"));
    assert_eq!(lua_errors(&launch.echoes).len(), 1, "{:?}", launch.echoes);
    // You fix the file, and a reload loads it.
    std::fs::write(
        plugin.join("main.lua"),
        "mud.trigger('hunger', 'You are hungry', function() mud.echo('eat') end)",
    )
    .unwrap();
    let ran = run_line(&state, &mut p, &mut c, "#script reload");
    assert_eq!(ran.result.echo, [crate::input::said("scripts reloaded")]);
    let fired = c.script.match_line("You are hungry.");
    let apply = crate::script::apply_actions(&mut p, &mut c, fired);
    assert_eq!(apply.echoes, ["eat"]);
}

#[test]
fn a_plugin_vosh_could_not_read_says_so_and_a_reload_tries_it_again() {
    let (dir, state, _scripts) = state_with_scripts();
    let plugins = dir.path().join("plugins");
    let mut p = Profile::default();
    let mut c = Connection::default();
    p.plugins.enabled = vec!["meals".into()];
    let launch = crate::app::plugins::follow_profile_plugins(&mut p, &mut c, &plugins);
    assert_eq!(
        lua_errors(&launch.echoes),
        ["Vosh could not read plugin meals and left it off."]
    );
    // You add its files, and a reload loads it.
    let plugin = plugins.join("meals");
    std::fs::create_dir_all(&plugin).unwrap();
    std::fs::write(plugin.join("manifest.toml"), "[plugin]\nname = \"meals\"\n").unwrap();
    std::fs::write(
        plugin.join("main.lua"),
        "mud.trigger('hunger', 'You are hungry', function() mud.echo('eat') end)",
    )
    .unwrap();
    let ran = run_line(&state, &mut p, &mut c, "#script reload");
    let leftover = &ran.lua.echoes;
    assert!(leftover.is_empty(), "{leftover:?}");
    let fired = c.script.match_line("You are hungry.");
    let apply = crate::script::apply_actions(&mut p, &mut c, fired);
    assert_eq!(apply.echoes, ["eat"]);
}

#[test]
fn lua_you_type_reads_the_variables_with_no_other_lua_loaded() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    run_line(&state, &mut p, &mut c, "#var mark on");
    let ran = run_line(
        &state,
        &mut p,
        &mut c,
        "#lua mud.echo(tostring(mud.var('mark')))",
    );
    assert_eq!(ran.lua.echoes, ["on"]);
}

#[test]
fn lua_errors_and_print_reach_the_terminal_as_lua_lines() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line(&state, &mut p, &mut c, "#lua print('hp', 80)");
    assert_eq!(ran.lua.echoes, ["\x1b[90m[lua]\x1b[0m hp\t80"]);
    let ran = run_line(&state, &mut p, &mut c, "#lua mud.echo('one') error('boom')");
    assert_eq!(
        ran.lua.echoes,
        ["one", "\x1b[90m[lua]\x1b[0m \x1b[31m#lua:1: boom\x1b[0m",]
    );
    // A line of text from print with a break in it shows as two lines.
    let ran = run_line(&state, &mut p, &mut c, "#lua print('a\\nb')");
    assert_eq!(
        ran.lua.echoes,
        ["\x1b[90m[lua]\x1b[0m a", "\x1b[90m[lua]\x1b[0m b"]
    );
    let ran = run_line(&state, &mut p, &mut c, "#lua while true do end");
    assert_eq!(
        ran.lua.echoes,
        ["\x1b[90m[lua]\x1b[0m \x1b[31mVosh stopped your #lua line after 100 ms.\x1b[0m"]
    );
}

#[test]
fn a_loose_script_runs_as_its_file_and_stops_until_a_reload() {
    let dir = tempfile::tempdir().unwrap();
    let state = AppState::default();
    state.app_data.set(dir.path().to_path_buf()).unwrap();
    let scripts = dir.path().join("scripts");
    std::fs::create_dir_all(&scripts).unwrap();
    std::fs::write(
        scripts.join("combat.lua"),
        "mud.trigger('hunger', 'You are hungry', function() while true do end end)\n",
    )
    .unwrap();
    let mut p = Profile::default();
    let mut c = Connection::default();
    // A bare name and the name with .lua load as one script.
    let ran = run_line(&state, &mut p, &mut c, "#script load combat");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(&format!(
            "loaded {}",
            scripts.join("combat.lua").display()
        ))]
    );
    run_line(&state, &mut p, &mut c, "#script load combat.lua");
    assert_eq!(c.script.loaded_script_names(), ["combat.lua"]);
    let outcome = c.script.match_line("You are hungry.");
    let apply = crate::script::apply_actions(&mut p, &mut c, outcome);
    assert_eq!(
        apply.echoes,
        ["\x1b[90m[lua]\x1b[0m \x1b[31mVosh stopped combat.lua after 100 ms. It stays off until #script reload.\x1b[0m"]
    );
    let leftover = &c.script.lua_triggers();
    assert!(leftover.is_empty(), "{leftover:?}");
    // A reload runs it again.
    run_line(&state, &mut p, &mut c, "#script reload");
    assert_eq!(c.script.lua_triggers().len(), 1);
    // A script with an error says so, and no loaded line shows.
    std::fs::write(
        scripts.join("typo.lua"),
        "mud.echo('one')\nmud.ech('two')\n",
    )
    .unwrap();
    let ran = run_line(&state, &mut p, &mut c, "#script load typo");
    let leftover = &ran.result.echo;
    assert!(leftover.is_empty(), "{leftover:?}");
    assert_eq!(
        ran.lua.echoes,
        [
            "one",
            "\x1b[90m[lua]\x1b[0m \x1b[31mtypo.lua:2: attempt to call a nil value (field 'ech')\x1b[0m",
        ]
    );
}

#[test]
fn a_script_loads_as_one_whatever_case_you_type() {
    let (_dir, state, scripts) = state_with_scripts();
    std::fs::write(
        scripts.join("Combat.lua"),
        "mud.trigger('hunger', 'You are hungry', function() mud.echo('eat') end)",
    )
    .unwrap();
    // Only a disk that ignores case opens the file for another case.
    if !scripts.join("combat.lua").exists() {
        return;
    }
    let mut p = Profile::default();
    let mut c = Connection::default();
    run_line(&state, &mut p, &mut c, "#script load Combat");
    let ran = run_line(&state, &mut p, &mut c, "#script load combat");
    assert_eq!(
        ran.result.echo,
        [crate::input::said(&format!(
            "loaded {}",
            scripts.join("Combat.lua").display()
        ))]
    );
    assert_eq!(c.script.loaded_script_names(), ["Combat.lua"]);
    let fired = c.script.match_line("You are hungry.");
    let apply = crate::script::apply_actions(&mut p, &mut c, fired);
    assert_eq!(apply.echoes, ["eat"]);
}

#[test]
fn script_load_stays_inside_the_scripts_folder() {
    let dir = tempfile::tempdir().unwrap();
    let state = AppState::default();
    state.app_data.set(dir.path().join("vosh")).unwrap();
    let scripts = dir.path().join("vosh").join("scripts");
    std::fs::create_dir_all(scripts.join("combat")).unwrap();
    // A file beside the app data folder, which no load may reach.
    std::fs::write(dir.path().join("outside.lua"), "mud.send('look')\n").unwrap();
    std::fs::write(
        scripts.join("combat").join("bash.lua"),
        "mud.echo('bash')\n",
    )
    .unwrap();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let outside = dir.path().join("outside.lua");
    for line in [
        "#script load ../../outside".to_string(),
        "#script load combat/../../../outside.lua".to_string(),
        format!("#script load {}", outside.display()),
    ] {
        let ran = run_line(&state, &mut p, &mut c, &line);
        assert_eq!(
            ran.result.echo,
            [crate::input::said(
                "Vosh loads scripts from your scripts folder only."
            )],
            "{line}"
        );
        let leftover = &ran.lua.send_bytes;
        assert!(leftover.is_empty(), "{line}");
    }
    let leftover = &c.script.loaded_script_names();
    assert!(leftover.is_empty(), "{leftover:?}");
    // A folder inside the scripts folder is fine.
    let ran = run_line(&state, &mut p, &mut c, "#script load ./combat/bash");
    assert_eq!(ran.lua.echoes, ["bash"]);
    assert_eq!(c.script.loaded_script_names(), ["combat/bash.lua"]);
}

/// The `[lua]` line that says why Vosh did not run a line Lua asked for.
fn refused(why: &str) -> Vec<String> {
    vec![format!("\x1b[90m[lua]\x1b[0m \x1b[31m{why}\x1b[0m")]
}

#[test]
fn lua_cannot_blank_your_profile_through_mud_input() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    p.aliases
        .set(vosh_automation::alias::Alias::new("kk", "kick %1"));
    let ran = run_line(&state, &mut p, &mut c, "#lua mud.input('#profile reset')");
    assert_eq!(
        ran.lua.inputs,
        [(LineFrom::YourLua, "#profile reset".to_string())]
    );
    let ran = run_line_from(&state, &mut p, &mut c, "#profile reset", LineFrom::YourLua);
    assert_eq!(
        ran.result.echo,
        refused("Vosh runs #profile only when you type it.")
    );
    assert!(!ran.replaced);
    assert!(p.aliases.get("kk").is_some());
}

#[test]
fn mud_input_keeps_file_and_profile_commands_to_you() {
    let (_dir, state, scripts) = state_with_scripts();
    std::fs::write(scripts.join("combat.lua"), "mud.echo('loaded')").unwrap();
    let mut p = Profile::default();
    let mut c = Connection::default();
    for (line, command) in [
        ("#profile reset", "#profile"),
        ("  #profile load", "#profile"),
        ("#import-tintin combat.tt", "#import-tintin"),
        ("#script  load combat", "#script load"),
        ("#script reload", "#script reload"),
    ] {
        let ran = run_line_from(&state, &mut p, &mut c, line, LineFrom::YourLua);
        assert_eq!(
            ran.result.echo,
            refused(&format!("Vosh runs {command} only when you type it.")),
            "{line}"
        );
        let leftover = &ran.lua.echoes;
        assert!(leftover.is_empty(), "{line} {leftover:?}");
    }
    let leftover = &c.script.loaded_script_names();
    assert!(leftover.is_empty(), "{leftover:?}");
    let ran = run_line_from(&state, &mut p, &mut c, "#scripts", LineFrom::YourLua);
    assert_eq!(ran.result.echo, [crate::input::said("no scripts loaded")]);
    let ran = run_line_from(&state, &mut p, &mut c, "look", LineFrom::YourLua);
    assert_eq!(ran.result.bytes, b"look\r\n");
}

#[test]
fn a_script_that_asks_for_a_reload_cannot_run_one() {
    let (_dir, state, scripts) = state_with_scripts();
    std::fs::write(
        scripts.join("again.lua"),
        "mud.echo('ran') for i = 1, 50 do mud.input('#script reload') end",
    )
    .unwrap();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line(&state, &mut p, &mut c, "#script load again");
    assert_eq!(ran.lua.echoes, ["ran"]);
    assert_eq!(ran.lua.inputs.len(), 50);
    let (from, line) = &ran.lua.inputs[0];
    let ran = run_line_from(&state, &mut p, &mut c, line, *from);
    assert_eq!(
        ran.result.echo,
        refused("Vosh runs #script reload only when you type it.")
    );
    let leftover = &ran.lua.echoes;
    assert!(leftover.is_empty(), "the script ran again {leftover:?}");
}

#[test]
fn a_plugin_runs_no_slash_command_but_echo_through_mud_input() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let outcome = c.script.load_script(
        vosh_script::Owner::Plugin("helpers".into()),
        "@helpers/main.lua",
        "mud.input('#lua x = 1') mud.input('#alias a b') mud.input('#echo hello')",
    );
    let apply = crate::script::apply_actions(&mut p, &mut c, outcome);
    let mut echoes = Vec::new();
    for (from, line) in &apply.inputs {
        assert_eq!(*from, LineFrom::Plugin, "{line}");
        let ran = run_line_from(&state, &mut p, &mut c, line, *from);
        echoes.extend(ran.result.echo);
        echoes.extend(ran.lua.echoes);
    }
    let mut expected = refused("Vosh never runs #lua for a plugin.");
    expected.extend(refused("Vosh never runs #alias for a plugin."));
    expected.push("hello".to_string());
    assert_eq!(echoes, expected);
    // Neither your globals nor your aliases changed.
    let read = c.script.eval("mud.echo(tostring(x))", "=#lua");
    assert_eq!(read.actions, [vosh_script::Action::Echo("nil".into())]);
    assert!(p.aliases.get("a").is_none());
}

#[test]
fn a_quick_key_cannot_carry_lua_to_a_slash_command() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    p.aliases.set(Alias::new("kk", "kick %1"));
    // Lua cannot make the quick key.
    let ran = run_line_from(
        &state,
        &mut p,
        &mut c,
        "#qkey zq #profile",
        LineFrom::YourLua,
    );
    assert_eq!(
        ran.result.echo,
        refused("Vosh sets a quick key to a # command only when you type it.")
    );
    assert!(c.target.quick_keys.iter().all(|q| q.name != "zq"));
    // Nor can it run one you made, here or from a plugin.
    run_line(&state, &mut p, &mut c, "#qkey zq #profile");
    run_line_from(&state, &mut p, &mut c, "tar reset", LineFrom::YourLua);
    let ran = run_line_from(&state, &mut p, &mut c, "zq", LineFrom::YourLua);
    assert_eq!(
        ran.result.echo[1..],
        refused("Vosh runs #profile only when you type it.")
    );
    assert!(!ran.replaced);
    let ran = run_line_from(&state, &mut p, &mut c, "zq", LineFrom::Plugin);
    assert_eq!(
        ran.result.echo[1..],
        refused("Vosh never runs #profile for a plugin.")
    );
    assert!(!ran.replaced);
    assert!(p.aliases.get("kk").is_some());
    // A quick key that sends to the game is fine.
    let ran = run_line_from(&state, &mut p, &mut c, "#qkey zk kick", LineFrom::YourLua);
    assert_eq!(
        ran.result.echo,
        [crate::input::said("quick-key `zk` -> kick")]
    );
}

#[test]
fn lua_cannot_set_the_tick_command_to_a_slash_command() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line_from(
        &state,
        &mut p,
        &mut c,
        "#tick fire  #profile reset",
        LineFrom::YourLua,
    );
    assert_eq!(
        ran.result.echo,
        refused("Vosh sets the tick command to a # command only when you type it.")
    );
    assert_eq!(p.tick.config.auto_fire, None);
    let ran = run_line_from(
        &state,
        &mut p,
        &mut c,
        "#tick fire stand",
        LineFrom::YourLua,
    );
    assert_eq!(
        ran.result.echo,
        [crate::input::said("tick auto-fire set to: stand")]
    );
    assert_eq!(p.tick.config.auto_fire.as_deref(), Some("stand"));
}

#[test]
fn a_plugin_alias_lasts_for_the_session_and_is_never_saved() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    p.aliases.set(Alias::new("hl", "cast heal"));
    let healer = vosh_script::Owner::Plugin("healer".into());
    let outcome = c.script.load_script(
        healer.clone(),
        "@healer/main.lua",
        "mud.alias('hl', 'cast cure') mud.alias('bt', 'bash %1')",
    );
    let apply = crate::script::apply_actions(&mut p, &mut c, outcome);
    assert!(!apply.durable_changed);
    // It takes the place of your own alias of its name.
    assert_eq!(
        run_line(&state, &mut p, &mut c, "hl").result.bytes,
        b"cast cure\r\n"
    );
    // No profile file holds it, and laying one over the profile, as a
    // switch does, leaves it be.
    let config = ProfileConfig::from_profile(&p);
    let saved: Vec<(&str, &str)> = config
        .aliases
        .iter()
        .map(|a| (a.name.as_str(), a.expansion.as_str()))
        .collect();
    assert_eq!(saved, [("hl", "cast heal")]);
    config.apply_to(&mut p);
    assert_eq!(
        run_line(&state, &mut p, &mut c, "bt Orla").result.bytes,
        b"bash Orla\r\n"
    );
    assert_eq!(
        card_rows(&run_line(&state, &mut p, &mut c, "#aliases").result.echo),
        [
            "Aliases   3, * is off",
            "hl -> cast heal",
            "bt -> bash %1 from plugin healer",
            "hl -> cast cure from plugin healer",
            "See also  #alias   #unalias   #group",
        ]
    );
    // Turning the plugin off takes its aliases and gives you yours back.
    let outcome = c.script.unload(&healer);
    crate::script::apply_actions(&mut p, &mut c, outcome);
    assert_eq!(
        run_line(&state, &mut p, &mut c, "hl").result.bytes,
        b"cast heal\r\n"
    );
    assert_eq!(
        run_line(&state, &mut p, &mut c, "bt Orla").result.bytes,
        b"bt Orla\r\n"
    );
}

#[test]
fn scripts_lists_lua_triggers_by_name() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    run_line(
        &state,
        &mut p,
        &mut c,
        "#lua mud.trigger('zeta', 'z', function() end) \
         mud.trigger('alpha', 'a', function() end)",
    );
    let r = run_line(&state, &mut p, &mut c, "#scripts").result;
    assert_eq!(
        r.echo,
        [
            crate::input::said("no scripts loaded"),
            crate::input::said("2 lua trigger(s):"),
            crate::input::said("    [  0] alpha /a/ from #lua"),
            crate::input::said("    [  0] zeta /z/ from #lua"),
        ]
    );
}

#[test]
fn plain_input_appends_crlf() {
    let mut p = Profile::default();
    let r = process(&mut p, "look");
    assert_eq!(r.bytes, b"look\r\n");
    let leftover = &r.echo;
    assert!(leftover.is_empty(), "{leftover:?}");
}

#[test]
fn empty_input_sends_bare_crlf() {
    let mut p = Profile::default();
    let r = process(&mut p, "");
    assert_eq!(r.bytes, b"\r\n");
    let leftover = &r.echo;
    assert!(leftover.is_empty(), "{leftover:?}");
}

#[test]
fn whitespace_only_input_sends_bare_crlf() {
    let mut p = Profile::default();
    let r = process(&mut p, "   ");
    assert_eq!(r.bytes, b"\r\n");
}

#[test]
fn alias_expansion_runs_through_pipeline() {
    let mut p = Profile::default();
    p.aliases.set(Alias::new("greet", "wave;bow"));
    let r = process(&mut p, "greet");
    assert_eq!(r.bytes, b"wave\r\nbow\r\n");
}

#[test]
fn a_lua_alias_runs_its_body_in_the_order_you_typed() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    c.vars.set("target", "goblin");
    p.aliases.set(
        Alias::new("kk", "ignored")
            .with_script("mud.send('kick ' .. captures[1])\nmud.echo('kicked')"),
    );
    // The body runs where you typed the alias, with the words after
    // its name, so what it sends goes out between the commands
    // around it.
    let r = process_on(&mut p, &mut c, "look;kk $target;wave");
    assert_eq!(r.bytes, b"look\r\nkick goblin\r\nwave\r\n");
    assert_eq!(r.echo, ["kicked"]);
    let r = process_on(&mut p, &mut c, "kk dragon;wave");
    assert_eq!(r.bytes, b"kick dragon\r\nwave\r\n");
    assert_eq!(r.echo, ["kicked"]);
}

#[test]
fn a_lua_alias_body_reads_the_variables_as_they_are_now() {
    // No script is loaded and no Lua trigger is set, so nothing else
    // gives Lua the variables before the body runs.
    let mut p = Profile::default();
    let mut c = Connection::default();
    p.aliases
        .set(Alias::new("kt", "ignored").with_script("mud.send('kick ' .. mud.var('target'))"));
    let _ = process_on(&mut p, &mut c, "#var target goblin");
    assert_eq!(process_on(&mut p, &mut c, "kt").bytes, b"kick goblin\r\n");
    let _ = process_on(&mut p, &mut c, "#var target orc");
    assert_eq!(process_on(&mut p, &mut c, "kt").bytes, b"kick orc\r\n");
}

#[test]
fn what_else_a_lua_alias_body_asks_for_comes_back_with_the_line() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    p.aliases.set(Alias::new("later", "ignored").with_script(
        "mud.timer(1, function() end)\nmud.input('#echo again')\n\
         mud.set_prompt_var('mark', 'on')\nmud.send('now')",
    ));
    let ran = run_line(&state, &mut p, &mut c, "later;look");
    assert_eq!(ran.result.bytes, b"now\r\nlook\r\n");
    let leftover = &ran.lua.send_bytes;
    assert!(leftover.is_empty(), "{leftover:?}");
    let leftover = &ran.lua.echoes;
    assert!(leftover.is_empty(), "{leftover:?}");
    assert_eq!(ran.lua.new_timers.len(), 1);
    assert_eq!(
        ran.lua.inputs,
        [(LineFrom::YourLua, "#echo again".to_string())]
    );
    assert!(ran.lua.prompt_vars_changed);
    assert!(!ran.lua.durable_changed);
}

#[test]
fn variables_substitute_before_alias_expansion() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    c.vars.set("target", "goblin");
    p.aliases.set(Alias::new("hit", "kick %0"));
    let r = process_on(&mut p, &mut c, "hit $target");
    assert_eq!(r.bytes, b"kick goblin\r\n");
}

#[test]
fn a_profile_variable_saves_while_a_session_variable_of_its_name_hides_it() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line(
        &state,
        &mut p,
        &mut c,
        "#lua mud.set_profile_var('home', 'Hollow')",
    );
    assert!(ran.lua.durable_changed);
    let _ = process_on(&mut p, &mut c, "#var home inn");
    assert_eq!(
        process_on(&mut p, &mut c, "recall $home").bytes,
        b"recall inn\r\n"
    );
    let saved = ProfileConfig::from_profile(&p).profile_vars;
    assert_eq!(saved.get("home").map(String::as_str), Some("Hollow"));
}

#[test]
fn semicolon_in_user_input_splits_into_two_sends() {
    let mut p = Profile::default();
    let r = process(&mut p, "look;sip water");
    assert_eq!(r.bytes, b"look\r\nsip water\r\n");
}

#[test]
fn slash_alias_replaces_an_alias_in_its_group() {
    let mut p = Profile::default();
    let mut heal = Alias::new("hl", "cast heal");
    heal.group = Some("healing".into());
    p.aliases.set(heal);
    let _ = process(&mut p, "#alias hl cast 'cure light'");
    let hl = p.aliases.get("hl").unwrap();
    assert_eq!(hl.expansion, "cast 'cure light'");
    assert_eq!(hl.group.as_deref(), Some("healing"));
}

#[test]
fn slash_alias_sets_and_lists() {
    let mut p = Profile::default();
    let _ = process(&mut p, "#alias greet wave;bow");
    let r = process(&mut p, "#aliases");
    assert!(card_rows(&r.echo)
        .iter()
        .any(|l| l.contains("greet -> wave;bow")));
}

/// The rows of a card that hold text, without their colors.
fn card_rows(echo: &[String]) -> Vec<String> {
    echo.iter()
        .map(|l| super::card::plain(l))
        .filter(|l| !l.is_empty())
        .collect()
}

/// Run `line` as you type it, with your target and quick keys on `c`.
fn process_on(p: &mut Profile, c: &mut Connection, line: &str) -> InputResult {
    run_line(&AppState::default(), p, c, line).result
}

fn rc(name: &str, npc: bool) -> RoomChar {
    RoomChar {
        name: name.to_string(),
        npc,
    }
}

#[test]
fn room_chars_need_a_name_and_read_npc_in_each_form() {
    let entries = serde_json::json!([
        {"name": "Bob", "npc": false},
        {"name": "ogre", "npc": true},
        {"name": "rat", "npc": "1"},
        {"name": "Ann", "npc": "0"},
        {"name": "troll", "npc": 1},
        {"name": "Cal"},
        {"name": "", "npc": true},
        {"npc": true},
        "Dee"
    ]);
    let chars = read_room_chars(entries.as_array().unwrap());
    assert_eq!(
        chars,
        vec![
            rc("Bob", false),
            rc("ogre", true),
            rc("rat", true),
            rc("Ann", false),
            rc("troll", true),
            rc("Cal", false),
        ]
    );
}

#[test]
fn tar_by_index_sets_target_and_idx() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    set_room_chars(&mut c, vec![rc("Bob", false), rc("ogre", true)]);
    let r = process_on(&mut p, &mut c, "tar 2");
    assert_eq!(c.target.name.as_deref(), Some("ogre"));
    assert_eq!(c.target.room_idx, Some(2));
    assert!(r.echo.iter().any(|l| l.contains("ogre")));
}

#[test]
fn tar_string_keeps_literal_resolves_idx_via_substring() {
    // Non-numeric `tar <string>` stores the user's literal keyword
    // (so `kill ${target}` sends `kill gris`, which the MUD's
    // keyword matcher handles), but still resolves room_idx via
    // case-insensitive substring so the `>` marker lands on the
    // matching chip.
    let mut p = Profile::default();
    let mut c = Connection::default();
    set_room_chars(
        &mut c,
        vec![rc("The Baron Grisvald", true), rc("ogre", true)],
    );
    let _ = process_on(&mut p, &mut c, "tar gris");
    assert_eq!(c.target.name.as_deref(), Some("gris"));
    assert_eq!(c.target.room_idx, Some(1));
}

#[test]
fn tar_unknown_keeps_literal_with_no_idx() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    set_room_chars(&mut c, vec![rc("Bob", false)]);
    let _ = process_on(&mut p, &mut c, "tar Alice");
    assert_eq!(c.target.name.as_deref(), Some("Alice"));
    assert_eq!(c.target.room_idx, None);
}

#[test]
fn target_syncs_to_var_store_for_interpolation() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    set_room_chars(&mut c, vec![rc("Bob", false)]);
    let _ = process_on(&mut p, &mut c, "tar 1");
    // `${target}` should now interpolate to "Bob".
    let r = process_on(&mut p, &mut c, "cast 'bless' ${target}");
    assert_eq!(r.bytes, b"cast 'bless' Bob\r\n");
}

#[test]
fn tarn_cycles_forward_and_wraps() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    set_room_chars(&mut c, vec![rc("A", true), rc("B", true), rc("C", true)]);
    let _ = process_on(&mut p, &mut c, "tarn");
    assert_eq!(c.target.name.as_deref(), Some("A"));
    let _ = process_on(&mut p, &mut c, "tarn");
    assert_eq!(c.target.name.as_deref(), Some("B"));
    let _ = process_on(&mut p, &mut c, "tarn");
    let _ = process_on(&mut p, &mut c, "tarn");
    assert_eq!(c.target.name.as_deref(), Some("A"));
}

#[test]
fn tarclear_drops_target_and_var() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    set_room_chars(&mut c, vec![rc("Bob", false)]);
    let _ = process_on(&mut p, &mut c, "tar 1");
    let _ = process_on(&mut p, &mut c, "tarclear");
    assert!(c.target.name.is_none());
    assert!(c.vars.get("target").is_none());
}

#[test]
fn quick_key_expands_to_verb_plus_target() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    set_room_chars(&mut c, vec![rc("ogre", true)]);
    let _ = process_on(&mut p, &mut c, "tar 1");
    let _ = process_on(&mut p, &mut c, "#qkey gg kick");
    let r = process_on(&mut p, &mut c, "gg");
    assert_eq!(r.bytes, b"kick ogre\r\n");
}

#[test]
fn a_quick_key_echoes_like_a_typed_command() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    set_room_chars(&mut c, vec![rc("ogre", true)]);
    let _ = process_on(&mut p, &mut c, "tar 1");
    let _ = process_on(&mut p, &mut c, "#qkey gg kick");
    // The chevron is on by default, before the command in the
    // terminal's own color.
    assert_eq!(
        process_on(&mut p, &mut c, "gg").echo,
        vec!["\x1b[90m\u{203a} \x1b[0mkick ogre".to_string()]
    );
    // The Command color wraps the command, never the mark.
    p.ui.input_echo_color = Some("#88AAff".into());
    assert_eq!(
        process_on(&mut p, &mut c, "gg").echo,
        vec!["\x1b[90m\u{203a} \x1b[0m\x1b[38;2;136;170;255mkick ogre\x1b[0m".to_string()]
    );
    p.ui.input_echo_color = None;
    // The greater than sign, and your own text in the Mark color.
    crate::profile::ui::set_input_echo_mark(&mut p.ui, "gt".into());
    assert_eq!(
        process_on(&mut p, &mut c, "gg").echo,
        vec!["\x1b[90m> \x1b[0mkick ogre".to_string()]
    );
    crate::profile::ui::set_input_echo_mark(&mut p.ui, "own".into());
    p.ui.input_echo_mark_text = "you:".into();
    p.ui.input_echo_mark_color = Some("#c6a46a".into());
    assert_eq!(
        process_on(&mut p, &mut c, "gg").echo,
        vec!["\x1b[38;2;198;164;106myou: \x1b[0mkick ogre".to_string()]
    );
    // Dim sent commands dims the command and leaves the mark.
    p.ui.input_echo_dim = true;
    assert_eq!(
        process_on(&mut p, &mut c, "gg").echo,
        vec!["\x1b[38;2;198;164;106myou: \x1b[0m\x1b[2mkick ogre\x1b[0m".to_string()]
    );
    // With the mark off the command echoes bare.
    crate::profile::ui::set_input_echo_mark(&mut p.ui, "off".into());
    p.ui.input_echo_dim = false;
    assert_eq!(
        process_on(&mut p, &mut c, "gg").echo,
        vec!["kick ogre".to_string()]
    );
}

#[test]
fn a_typed_line_fires_a_quick_key_as_the_pipeline_reads_it() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    // A quick key with no verb set fires nothing.
    assert!(!fires_quick_key(&c.target.quick_keys, "gg"));
    let _ = process_on(&mut p, &mut c, "#qkey gg kick");
    for line in ["gg", "  gg", "gg now"] {
        assert!(fires_quick_key(&c.target.quick_keys, line), "{line}");
    }
    for line in ["#gg", "ggg", "look", "tar 1", ""] {
        assert!(!fires_quick_key(&c.target.quick_keys, line), "{line}");
    }
}

/// The cases in fixtures/input/echo-marks.json.
#[derive(serde::Deserialize)]
struct EchoMarks {
    cases: Vec<EchoMarkCase>,
}

#[derive(serde::Deserialize)]
struct EchoMarkCase {
    about: String,
    ui: crate::profile::ui::UiConfig,
    command: String,
    echo: String,
}

#[test]
fn each_mark_echoes_the_bytes_the_shared_cases_give() {
    let file: EchoMarks =
        serde_json::from_str(include_str!("../../../fixtures/input/echo-marks.json")).unwrap();
    assert!(!file.cases.is_empty());
    for case in file.cases {
        // Your own text as a file read or a Settings save keeps it.
        let mut ui = case.ui;
        ui.input_echo_mark_text =
            crate::profile::ui::coerce_input_echo_mark_text(ui.input_echo_mark_text);
        assert_eq!(
            command_echo(&case.command, &ui),
            case.echo,
            "{}",
            case.about
        );
    }
}

#[test]
fn a_command_color_that_does_not_read_leaves_the_command_plain() {
    let mut ui = crate::profile::ui::UiConfig::default();
    crate::profile::ui::set_input_echo_mark(&mut ui, "off".into());
    for color in ["", "red", "#12345", "#12g456", "rgb(1,2,3)"] {
        ui.input_echo_color = Some(color.into());
        assert_eq!(command_echo("look", &ui), "look", "{color}");
    }
    ui.input_echo_color = Some(" ff8800 ".into());
    assert_eq!(command_echo("look", &ui), "\x1b[38;2;255;136;0mlook\x1b[0m");
    assert_eq!(command_echo("", &ui), "");
}

#[test]
fn quick_key_uses_literal_keyword_not_full_name() {
    // `tar gris` keeps "gris" as the target. Quick-keys should
    // expand to `<verb> gris` so the MUD's keyword matcher
    // resolves it on its side rather than getting the full
    // descriptor "The Baron Grisvald".
    let mut p = Profile::default();
    let mut c = Connection::default();
    set_room_chars(&mut c, vec![rc("The Baron Grisvald", true)]);
    let _ = process_on(&mut p, &mut c, "tar gris");
    let _ = process_on(&mut p, &mut c, "#qkey gg cast 'fireball'");
    let r = process_on(&mut p, &mut c, "gg");
    assert_eq!(r.bytes, b"cast 'fireball' gris\r\n");
}

#[test]
fn quick_key_without_target_errors() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = process_on(&mut p, &mut c, "#qkey gg kick");
    let r = process_on(&mut p, &mut c, "gg");
    let leftover = &r.bytes;
    assert!(leftover.is_empty(), "{leftover:?}");
    assert!(r.echo.iter().any(|l| l.contains("no target")));
}

#[test]
fn alias_cannot_shadow_quick_key() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = process_on(&mut p, &mut c, "#qkey gg kick");
    let r = process_on(&mut p, &mut c, "#alias gg cast 'fireball'");
    assert!(r
        .echo
        .iter()
        .any(|l| l.contains("rejected: quick key gg exists")));
    assert!(p.aliases.get("gg").is_none());
}

#[test]
fn qkey_cannot_shadow_alias() {
    // Use a name that isn't a default quick-key slot so the alias
    // can register first, then verify qkey refuses to shadow it.
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = process_on(&mut p, &mut c, "#alias kk kick");
    let r = process_on(&mut p, &mut c, "#qkey kk kick");
    assert!(r.echo.iter().any(|l| l.contains("alias")));
    assert!(c.target.quick_keys.iter().all(|q| q.name != "kk"));
}

#[test]
fn qkey_cannot_use_reserved_target_keyword() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let r = process_on(&mut p, &mut c, "#qkey tar foo");
    assert!(r.echo.iter().any(|l| l.contains("target keyword")));
}

#[test]
fn default_quick_keys_are_present_but_empty() {
    let c = Connection::default();
    let names: Vec<&str> = c
        .target
        .quick_keys
        .iter()
        .map(|q| q.name.as_str())
        .collect();
    assert_eq!(names, ["gg", "xx", "zz", "tt"]);
    assert!(c.target.quick_keys.iter().all(|q| q.verb.is_empty()));
}

#[test]
fn record_captures_then_saves_alias() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = run_line(&state, &mut p, &mut c, "#record buff");
    let _ = run_line(&state, &mut p, &mut c, "cast 'sanctuary' self");
    let _ = run_line(&state, &mut p, &mut c, "cast 'haste' self");
    let _ = run_line(&state, &mut p, &mut c, "cast 'bless' self");
    let _ = run_line(&state, &mut p, &mut c, "#endrec");
    let alias = p.aliases.list();
    let buff = alias
        .iter()
        .find(|a| a.name == "buff")
        .expect("alias saved");
    assert_eq!(
        buff.expansion,
        "cast 'sanctuary' self;cast 'haste' self;cast 'bless' self"
    );
}

#[test]
fn a_recording_replaces_an_alias_in_its_group() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let mut buff = Alias::new("buff", "cast 'armor' self");
    buff.group = Some("buffs".into());
    p.aliases.set(buff);
    let _ = run_line(&state, &mut p, &mut c, "#record buff");
    let _ = run_line(&state, &mut p, &mut c, "cast 'haste' self");
    let _ = run_line(&state, &mut p, &mut c, "#endrec");
    let buff = p.aliases.get("buff").unwrap();
    assert_eq!(buff.expansion, "cast 'haste' self");
    assert_eq!(buff.group.as_deref(), Some("buffs"));
}

#[test]
fn record_skips_slash_lines() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = run_line(&state, &mut p, &mut c, "#record probe");
    let _ = run_line(&state, &mut p, &mut c, "look");
    // A slash command shouldn't be captured.
    let _ = run_line(&state, &mut p, &mut c, "#aliases");
    let _ = run_line(&state, &mut p, &mut c, "score");
    let _ = run_line(&state, &mut p, &mut c, "#endrec");
    let buff = p
        .aliases
        .list()
        .into_iter()
        .find(|a| a.name == "probe")
        .expect("alias saved");
    assert_eq!(buff.expansion, "look;score");
}

#[test]
fn record_cancel_discards() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = run_line(&state, &mut p, &mut c, "#record nope");
    let _ = run_line(&state, &mut p, &mut c, "kill rabbit");
    let _ = run_line(&state, &mut p, &mut c, "#record cancel");
    assert!(c.recording_macro.is_none());
    assert!(p.aliases.list().iter().all(|a| a.name != "nope"));
}

#[test]
fn slash_unalias_removes() {
    let mut p = Profile::default();
    let _ = process(&mut p, "#alias greet wave");
    let _ = process(&mut p, "#unalias greet");
    let r = process(&mut p, "greet");
    assert_eq!(r.bytes, b"greet\r\n");
}

/// A profile with `ds` in the groups Maren and Tolliver.
fn ds_in_two_groups() -> Profile {
    let mut p = Profile::default();
    for (expansion, group) in [("look", "Maren"), ("ponder", "Tolliver")] {
        p.aliases.set(Alias {
            group: Some(group.into()),
            ..Alias::new("ds", expansion)
        });
    }
    p
}

#[test]
fn unalias_asks_which_group_when_two_hold_the_name() {
    let mut p = ds_in_two_groups();
    let r = process(&mut p, "#unalias ds");
    assert!(
        r.echo
            .iter()
            .any(|l| l.contains("alias ds is in Maren and Tolliver, try #unalias ds Maren")),
        "{:?}",
        r.echo
    );
    assert_eq!(p.aliases.named("ds").len(), 2);
    let r = process(&mut p, "#unalias ds Orla");
    assert!(
        r.echo
            .iter()
            .any(|l| l.contains("alias ds in Orla not found")),
        "{:?}",
        r.echo
    );
    let r = process(&mut p, "#unalias ds Maren");
    assert!(
        r.echo
            .iter()
            .any(|l| *l == crate::input::said("alias ds in Maren removed")),
        "{:?}",
        r.echo
    );
    assert_eq!(process(&mut p, "ds").bytes, b"ponder\r\n");
    // With one left, the name alone is enough.
    let r = process(&mut p, "#unalias ds");
    assert!(
        r.echo
            .iter()
            .any(|l| *l == crate::input::said("alias ds in Tolliver removed")),
        "{:?}",
        r.echo
    );
    let leftover = p.aliases.named("ds");
    assert!(leftover.is_empty(), "{leftover:?}");
}

#[test]
fn alias_again_replaces_the_one_that_fires_in_its_group() {
    let mut p = ds_in_two_groups();
    p.aliases.set_group_enabled("Maren", false);
    let r = process(&mut p, "#alias ds glance");
    assert!(
        r.echo
            .iter()
            .any(|l| *l == crate::input::said("alias ds in Tolliver set")),
        "{:?}",
        r.echo
    );
    assert_eq!(
        p.aliases.get_in(Some("Tolliver"), "ds").unwrap().expansion,
        "glance"
    );
    assert_eq!(
        p.aliases.get_in(Some("Maren"), "ds").unwrap().expansion,
        "look"
    );
    let r = process(&mut p, "#aliases");
    assert!(
        card_rows(&r.echo)
            .iter()
            .any(|l| l.contains("ds in Maren -> look")),
        "{:?}",
        r.echo
    );
}

#[test]
fn slash_var_set_and_show() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let r = process_on(&mut p, &mut c, "#var hp 100");
    assert!(r
        .echo
        .iter()
        .any(|l| *l == crate::input::said("var hp set")));
    let r = process_on(&mut p, &mut c, "#var hp");
    assert!(r.echo.iter().any(|l| *l == crate::input::said("hp = 100")));
}

#[test]
fn slash_help_lists_commands() {
    let mut p = Profile::default();
    let r = process(&mut p, "#help");
    assert!(r.echo.iter().any(|l| l.contains("#alias")));
    assert!(r.echo.iter().any(|l| l.contains("#var")));
}

#[test]
fn unknown_slash_returns_error_echo() {
    let mut p = Profile::default();
    let r = process(&mut p, "#nope");
    let leftover = &r.bytes;
    assert!(leftover.is_empty(), "{leftover:?}");
    assert!(r.echo.iter().any(|l| l.contains("unknown slash command")));
}

#[test]
fn slash_commands_list_every_name_the_dispatcher_runs() {
    for name in SLASH_COMMANDS {
        let mut p = Profile::default();
        let r = process(&mut p, &format!("#{name}"));
        assert!(
            !r.echo.iter().any(|l| l.contains("unknown slash command")),
            "#{name}: {:?}",
            r.echo
        );
    }
}

#[test]
fn slash_a_word_outside_the_list_is_unknown() {
    assert!(!SLASH_COMMANDS.contains(&"walkies"));
    let mut p = Profile::default();
    let r = process(&mut p, "#walkies");
    assert!(r.echo.iter().any(|l| l.contains("unknown slash command")));
}

#[test]
fn slash_commands_list_every_arm_of_the_dispatcher() {
    // Each `"name" =>` arm of the match, plus `#walk`, which runs first.
    let source = include_str!("slash.rs");
    let start = source.find("match cmd {").expect("the dispatcher match");
    let end = start + source[start..].find("other =>").expect("the unknown arm");
    let mut arms: Vec<&str> = vec!["walk"];
    for line in source[start..end].lines() {
        let Some((names, _)) = line.trim().split_once("=>") else {
            continue;
        };
        for name in names.split('|') {
            if let Some(name) = name
                .trim()
                .strip_prefix('"')
                .and_then(|n| n.strip_suffix('"'))
            {
                if !name.is_empty() {
                    arms.push(name);
                }
            }
        }
    }
    let mut listed = SLASH_COMMANDS.to_vec();
    arms.sort_unstable();
    listed.sort_unstable();
    assert_eq!(arms, listed);
}

#[test]
fn alias_recursion_returns_error_echo_not_panic() {
    let mut p = Profile::default();
    p.aliases.set(Alias::new("loop", "loop"));
    let r = process(&mut p, "loop");
    let leftover = &r.bytes;
    assert!(leftover.is_empty(), "{leftover:?}");
    assert!(
        r.echo
            .iter()
            .any(|l| l.contains("alias loop calls itself, so Vosh stopped it after 16 steps")),
        "{:?}",
        r.echo
    );
}

#[test]
fn slash_trigger_highlight_registers() {
    let mut p = Profile::default();
    let r = process(&mut p, "#trigger tells {tells you} highlight cyan bold");
    assert!(r
        .echo
        .iter()
        .any(|l| *l == crate::input::said("trigger tells set")));
    assert_eq!(p.triggers.len(), 1);
    let trig = p.triggers.get("tells").unwrap();
    match trig.actions.first() {
        Some(TriggerAction::Highlight { style }) => {
            assert_eq!(style.fg, Some(NamedColor::Cyan));
            assert!(style.bold);
        }
        _ => panic!("expected highlight action"),
    }
}

#[test]
fn slash_trigger_replace_saves_the_colors_its_tokens_name() {
    let mut p = Profile::default();
    let r = process(
        &mut p,
        r"#trigger fly {flies (\w+)} replace flies {red}$1{reset}",
    );
    assert!(r
        .echo
        .iter()
        .any(|l| *l == crate::input::said("trigger fly set")));
    match p.triggers.get("fly").unwrap().actions.first() {
        Some(TriggerAction::Replace { template }) => {
            // As the Settings form saves it.
            assert_eq!(template, "flies \x1b[31m$1\x1b[0m");
        }
        _ => panic!("expected replace action"),
    }
    // The list shows the tokens you wrote, and no code in it ends the
    // card's ground early.
    let r = process(&mut p, "#triggers");
    let row = r
        .echo
        .iter()
        .find(|l| l.contains("fly"))
        .expect("the list has the trigger");
    assert!(row.contains("replace `flies {red}$1{reset}`"), "{row:?}");
    assert_eq!(row.matches("\x1b[0m").count(), 1, "{row:?}");
}

#[test]
fn slash_trigger_replace_saves_hex_and_256_colors() {
    let mut p = Profile::default();
    let r = process(
        &mut p,
        "#trigger glow {blah} replace {#123456}blah{reset} {fg:244}{bg#F80}x{reset}",
    );
    assert!(
        r.echo.iter().any(|l| l.contains("[trigger glow set]")),
        "{:?}",
        r.echo
    );
    match p.triggers.get("glow").unwrap().actions.first() {
        Some(TriggerAction::Replace { template }) => assert_eq!(
            template,
            "\x1b[38;2;18;52;86mblah\x1b[0m \x1b[38;5;244m\x1b[48;2;255;136;0mx\x1b[0m"
        ),
        _ => panic!("expected replace action"),
    }
    let r = process(&mut p, "#triggers");
    let row = r.echo.iter().find(|l| l.contains("glow")).expect("listed");
    assert!(
        row.contains("replace `{#123456}blah{reset} {fg:244}{bg#ff8800}x{reset}`"),
        "{row:?}"
    );
}

#[test]
fn slash_trigger_gag_registers() {
    let mut p = Profile::default();
    let r = process(&mut p, "#trigger spam {tingle} gag");
    assert!(r
        .echo
        .iter()
        .any(|l| *l == crate::input::said("trigger spam set")));
    assert!(matches!(
        p.triggers.get("spam").unwrap().actions.first(),
        Some(TriggerAction::Gag)
    ));
}

#[test]
fn slash_trigger_send_with_capture() {
    let mut p = Profile::default();
    let r = process(
        &mut p,
        r"#trigger loot {The (\w+) is DEAD} send loot $1 from corpse",
    );
    assert!(r
        .echo
        .iter()
        .any(|l| *l == crate::input::said("trigger loot set")));
    match p.triggers.get("loot").unwrap().actions.first() {
        Some(TriggerAction::Send { template }) => {
            assert_eq!(template, "loot $1 from corpse");
        }
        _ => panic!("expected send action"),
    }
}

#[test]
fn slash_trigger_invalid_regex_rejected() {
    let mut p = Profile::default();
    let r = process(&mut p, "#trigger bad {[unclosed} gag");
    assert!(r.echo.iter().any(|l| l.contains("rejected")));
    assert_eq!(p.triggers.len(), 0);
}

#[test]
fn slash_triggers_lists_each_first_pattern_in_its_mode() {
    use vosh_automation::trigger::{MatchMode, Trigger, TriggerPattern};
    let mut p = Profile::default();
    let _ = process(&mut p, r"#trigger hungry {^You are hungry\.$} gag");
    for (name, pattern, mode) in [
        ("thirsty", "You are thirsty.", MatchMode::Text),
        ("tells", "Tolliver tells you", MatchMode::StartsWith),
    ] {
        p.triggers
            .set(Trigger {
                patterns: vec![TriggerPattern {
                    mode,
                    ..TriggerPattern::regex(pattern)
                }],
                ..Trigger::new(name, "", TriggerAction::Gag)
            })
            .unwrap();
    }
    let r = process(&mut p, "#triggers");
    assert_eq!(
        card_rows(&r.echo),
        [
            "Triggers   3, by priority, * is off",
            r"[  0] hungry /^You are hungry\.$/ -> gag",
            "[  0] thirsty text \"You are thirsty.\" -> gag",
            "[  0] tells starts with \"Tolliver tells you\" -> gag",
            "See also  #trigger   #untrigger   #highlights   #gags   #group",
        ]
    );
}

#[test]
fn slash_untrigger_removes() {
    let mut p = Profile::default();
    let _ = process(&mut p, "#trigger spam {tingle} gag");
    let _ = process(&mut p, "#untrigger spam");
    assert_eq!(p.triggers.len(), 0);
}

/// A profile with a trigger named `greet` in the Maren and Tolliver
/// groups, and `hp watch` in the Orla group.
fn triggers_in_groups() -> Profile {
    use vosh_automation::trigger::Trigger;
    let mut p = Profile::default();
    for (name, group, command) in [
        ("greet", "Tolliver", "bow"),
        ("greet", "Maren", "wave"),
        ("hp watch", "Orla", "quaff"),
    ] {
        p.triggers
            .set(Trigger {
                group: Some(group.into()),
                ..Trigger::new(
                    name,
                    "^Orla arrives",
                    TriggerAction::Send {
                        template: command.into(),
                    },
                )
            })
            .unwrap();
    }
    p
}

#[test]
fn untrigger_asks_which_group_when_two_hold_the_name() {
    let mut p = triggers_in_groups();
    let r = process(&mut p, "#untrigger greet");
    assert_eq!(
        r.echo,
        [crate::input::said(
            "trigger greet is in Maren and Tolliver, try #untrigger greet Maren"
        )]
    );
    assert_eq!(p.triggers.len(), 3);
    let r = process(&mut p, "#untrigger greet Orla");
    assert_eq!(r.echo, [crate::input::said("trigger greet Orla not found")]);
    let r = process(&mut p, "#untrigger greet Maren");
    assert_eq!(
        r.echo,
        [crate::input::said("trigger greet in Maren removed")]
    );
    assert!(p.triggers.get_in(Some("Tolliver"), "greet").is_some());
    // One left, so the name alone finds it.
    let r = process(&mut p, "#untrigger greet");
    assert_eq!(
        r.echo,
        [crate::input::said("trigger greet in Tolliver removed")]
    );
    // A name with a space in it, alone and with its group.
    let r = process(&mut p, "#untrigger hp watch Orla");
    assert_eq!(
        r.echo,
        [crate::input::said("trigger hp watch in Orla removed")]
    );
    assert!(p.triggers.is_empty());
}

#[test]
fn trigger_replaces_the_first_listed_and_keeps_its_group() {
    let mut p = triggers_in_groups();
    let r = process(&mut p, "#trigger greet {^Orla waves} send nod");
    assert_eq!(r.echo, [crate::input::said("trigger greet in Maren set")]);
    assert_eq!(p.triggers.named("greet").len(), 2);
    assert_eq!(
        p.triggers
            .get_in(Some("Maren"), "greet")
            .unwrap()
            .first_pattern(),
        "^Orla waves"
    );
    let r = process(&mut p, "#triggers");
    assert!(
        r.echo
            .iter()
            .any(|l| l.contains("greet in Tolliver /^Orla arrives/")),
        "{:?}",
        r.echo
    );
}

#[test]
fn parse_braced_pattern_handles_escaped_close() {
    let (pattern, rest) = parse_braced_pattern(r"{a\}b} send hi").unwrap();
    assert_eq!(pattern, "a}b");
    assert_eq!(rest, "send hi");
}

#[test]
fn logs_forget_passwords_reads_like_the_slash_dispatcher() {
    for line in [
        "#logs forget-passwords",
        "  #logs   forget-passwords  ",
        "# logs forget-passwords",
    ] {
        assert_eq!(logs_command(line), Some(LogsCommand::Preview), "{line:?}");
    }
    for line in [
        "#logs forget-passwords now",
        "#logs  forget-passwords   now ",
    ] {
        assert_eq!(logs_command(line), Some(LogsCommand::Forget), "{line:?}");
    }
    for line in [
        "#logs",
        "#logs forget",
        "#logs forget-passwords later",
        "#logs forget-passwords now please",
        "#logs Forget-Passwords",
    ] {
        assert_eq!(logs_command(line), Some(LogsCommand::Usage), "{line:?}");
    }
    for line in [
        "#log forget-passwords",
        "logs forget-passwords",
        "#logsforget-passwords",
        "say #logs forget-passwords",
    ] {
        assert_eq!(logs_command(line), None, "{line:?}");
    }
}

#[test]
fn help_with_words_opens_help_on_them() {
    assert_eq!(help_query("#help colors"), Some("colors".to_string()));
    // A run of spaces between the words reads as one.
    assert_eq!(
        help_query("  #help   tick  timer "),
        Some("tick timer".to_string())
    );
    assert_eq!(
        help_query("#help prompt \t show"),
        Some("prompt show".to_string())
    );
    assert_eq!(help_query("# help map"), Some("map".to_string()));
}

#[test]
fn help_with_a_command_tells_about_it_in_the_terminal() {
    // The one word of a command runs the pipeline, with or without #.
    for line in ["#help prompt", "#help #echo", "#help HIGH", "#help tar"] {
        assert_eq!(help_query(line), None, "{line:?}");
    }
    let mut p = Profile::default();
    let r = process(&mut p, "#help showme");
    let plain: Vec<String> = r.echo.iter().map(|l| super::card::plain(l)).collect();
    assert_eq!(
        plain,
        [
            "",
            "",
            "#echo   also #showme",
            "",
            "#echo <text>                         print text locally (also #showme)",
            "",
            "This prints text in your terminal and sends nothing to the game. Variables",
            "fill in, so an alias or a timer can show you a value.",
            "",
            "Try       #echo tank is $tank",
            "See also  #var   #delay",
            "",
            "",
        ]
    );
    // Each row of the card carries the card signal, and the lines around
    // it are plain.
    assert!(r.echo[0].is_empty() && r.echo.last().unwrap().is_empty());
    for row in &r.echo[1..r.echo.len() - 1] {
        assert!(row.starts_with("\x1b[48;2;9;19;29m"), "{row:?}");
        assert!(row.ends_with("\x1b[0m"), "{row:?}");
    }
    // A family prints each of its commands, and a line that carries on.
    let r: Vec<String> = process(&mut p, "#help unhigh")
        .echo
        .iter()
        .map(|l| super::card::plain(l))
        .collect();
    assert_eq!(r[2], "#highlight   also #high, #unhigh", "{r:?}");
    assert!(r[4].starts_with("#highlight [color] <words> "), "{r:?}");
    assert!(r[5].starts_with("#highlight red Orla"), "{r:?}");
    assert!(r.iter().any(|l| l.starts_with("#highlights ")), "{r:?}");
    // #trigger lists its actions too.
    let r = process(&mut p, "#help trigger").echo;
    assert!(r.iter().any(|l| super::card::plain(l) == "gag"), "{r:?}");
}

#[test]
fn every_command_has_help_of_its_own_and_a_place_in_the_help_file() {
    let file = include_str!("../../../HELP.md");
    let start = file.find("### 9.1 Slash commands").expect("9.1");
    let end = start + file[start..].find("\n### 9.2").expect("9.2");
    let reference = &file[start..end];
    for name in SLASH_COMMANDS {
        assert!(
            super::help::topic(name).is_some(),
            "#help {name} knows nothing"
        );
        assert!(super::help::lines(name).unwrap().len() >= 4, "{name}");
        assert!(
            reference.contains(&format!("`#{name}")),
            "9.1 leaves out #{name}"
        );
    }
    for topic in super::help::TOPICS {
        assert!(
            reference.contains(&format!("`{}`", topic.example)),
            "9.1 leaves out the example {}",
            topic.example
        );
        assert!(
            !super::card::plain(&super::help::lines(topic.heads[0]).unwrap()[4]).is_empty(),
            "{} has no line in the summary",
            topic.heads[0]
        );
    }
}

#[test]
fn help_alone_still_prints_the_summary() {
    for line in ["#help", "  #help   ", "# help"] {
        assert_eq!(help_query(line), None, "{line:?}");
    }
    let mut p = Profile::default();
    let r = process(&mut p, "#help");
    assert_eq!(
        super::card::plain(&r.echo[2]),
        "Commands   #help <command> tells you more"
    );
    assert!(r
        .echo
        .iter()
        .any(|l| super::card::plain(l) == "trigger actions:"));
    let leftover = &r.bytes;
    assert!(leftover.is_empty(), "{leftover:?}");
}

#[test]
fn other_lines_never_open_help() {
    for line in [
        "#helpme now",
        "help prompt",
        "say #help prompt",
        "#alias help x",
    ] {
        assert_eq!(help_query(line), None, "{line:?}");
    }
}

#[test]
fn the_summary_names_help_with_words() {
    assert!(HELP_TEXT
        .lines()
        .any(|l| l.trim_start().starts_with("#help <words> ")
            && l.contains("open Help on those words")));
}

#[test]
fn the_summary_says_a_reload_reads_the_files_again() {
    assert!(HELP_TEXT
        .lines()
        .any(|l| l.trim_start().starts_with("#script reload ")
            && l.contains("read every loaded script again and run it")));
}

#[test]
fn help_lists_logs_forget_passwords() {
    let lines: Vec<&str> = HELP_TEXT.lines().collect();
    assert!(lines
        .iter()
        .any(|l| l.trim_start().starts_with("#logs forget-passwords ")
            && l.contains("count the lines where you sent a password")));
    assert!(lines.iter().any(
        |l| l.trim_start().starts_with("#logs forget-passwords now ")
            && l.contains("blank those lines in the session log")
    ));
}

#[test]
fn logs_from_a_timer_or_script_says_where_it_runs() {
    // Typed input runs #logs before the pipeline. Only a timer, the
    // tick command, or Lua reaches it here, and those never blank a log.
    let mut p = Profile::default();
    for line in ["#logs forget-passwords now", "#logs"] {
        let r = process(&mut p, line);
        let leftover = &r.bytes;
        assert!(leftover.is_empty(), "{leftover:?}");
        assert_eq!(
            r.echo,
            vec![crate::input::said("type #logs at the input bar")]
        );
    }
}

/// A timer every 30 seconds that sends `command`, in `group`.
fn timer_in(id: u32, command: &str, group: Option<&str>) -> crate::profile::live::Timer {
    crate::profile::live::Timer {
        id,
        name: String::new(),
        interval_secs: 30,
        command: command.into(),
        enabled: true,
        group: group.map(Into::into),
    }
}

#[test]
fn slash_group_turns_a_timer_group_off_and_on() {
    let mut p = Profile::default();
    p.timers.push(timer_in(1, "drink water", Some("upkeep")));
    p.timers.push(timer_in(2, "save", None));
    let r = process(&mut p, "#group upkeep off");
    assert_eq!(
        r.echo,
        [crate::input::said("group `upkeep` disabled for timers")]
    );
    assert!(!p.timer_fires(&p.timers[0]));
    // A timer with no group never turns off with one.
    assert!(p.timer_fires(&p.timers[1]));
    let r = process(&mut p, "#group upkeep");
    assert_eq!(
        r.echo,
        [
            crate::input::said("group `upkeep`:"),
            crate::input::said("  triggers: (none tagged)"),
            crate::input::said("  aliases : (none tagged)"),
            crate::input::said("  macros  : (none tagged)"),
            crate::input::said("  timers  : off"),
        ]
    );
    let r = process(&mut p, "#groups");
    assert_eq!(
        card_rows(&r.echo),
        [
            "Groups   1",
            "upkeep: timers=off",
            "See also  #group <name> on|off   #triggers   #aliases"
        ]
    );
    let r = process(&mut p, "#group upkeep on");
    assert_eq!(
        r.echo,
        [crate::input::said("group `upkeep` enabled for timers")]
    );
    assert!(p.timer_fires(&p.timers[0]));
    assert!(p.disabled_timer_groups.is_empty());
}

#[test]
fn slash_group_turns_every_store_that_holds_the_group() {
    let mut p = Profile::default();
    let mut kick = Alias::new("kk", "kick");
    kick.group = Some("combat".into());
    p.aliases.set(kick);
    p.timers.push(timer_in(1, "bash", Some("combat")));
    let r = process(&mut p, "#group combat off");
    assert_eq!(
        r.echo,
        [crate::input::said(
            "group `combat` disabled for aliases + timers"
        )]
    );
    assert!(!p.aliases.is_group_enabled("combat"));
    assert!(!p.timer_fires(&p.timers[0]));
    let r = process(&mut p, "#group nothing off");
    assert_eq!(
        r.echo,
        [crate::input::said(
            "group `nothing` not found in triggers, aliases, macros, or timers"
        )]
    );
    let leftover = &p.disabled_timer_groups;
    assert!(!leftover.contains("nothing"), "{leftover:?}");
}

#[test]
fn a_timer_group_turned_off_by_lua_stops_its_timers() {
    let mut p = Profile::default();
    p.timers.push(timer_in(1, "drink water", Some("upkeep")));
    let _ = process(&mut p, "#lua mud.set_group_enabled('upkeep', false)");
    assert!(!p.timer_fires(&p.timers[0]));
}

#[test]
fn a_list_grows_reads_and_changes_by_place() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let r = process_on(&mut p, &mut c, "#list foes add Orla {the guard}");
    assert_eq!(r.echo, [crate::input::said("foes holds 2 items")]);
    let _ = process_on(&mut p, &mut c, "#list foes insert 1 Maren");
    assert_eq!(
        process_on(&mut p, &mut c, "kill $foes[1]").bytes,
        b"kill Maren\r\n"
    );
    assert_eq!(
        process_on(&mut p, &mut c, "kill $foes[-1]").bytes,
        b"kill the guard\r\n"
    );
    assert_eq!(
        process_on(&mut p, &mut c, "say $foes[#]").bytes,
        b"say 3\r\n"
    );
    let _ = process_on(&mut p, &mut c, "#list foes set 2 Tolliver");
    assert_eq!(
        process_on(&mut p, &mut c, "#list foes find Tolliver").echo,
        [crate::input::said("Tolliver is item 2 of foes")]
    );
    let _ = process_on(&mut p, &mut c, "#list foes delete 1");
    let _ = process_on(&mut p, &mut c, "#list foes sort");
    assert_eq!(
        process_on(&mut p, &mut c, "#list foes").echo,
        [
            crate::input::said("list foes (session), 2 items:"),
            crate::input::said("  1  the guard"),
            crate::input::said("  2  Tolliver")
        ]
    );
    assert!(ProfileConfig::from_profile(&p).profile_lists.is_empty());
    // Keep moves it to the profile, whose file saves it.
    assert_eq!(
        process_on(&mut p, &mut c, "#list foes keep").echo,
        [crate::input::said("foes kept in the profile")]
    );
    assert_eq!(
        ProfileConfig::from_profile(&p)
            .profile_lists
            .get("foes")
            .map(Vec::len),
        Some(2)
    );
    assert_eq!(
        card_rows(&process_on(&mut p, &mut c, "#lists").echo),
        [
            "Lists   1",
            "profile foes  2 items",
            "See also  #list   #unvar   #vars"
        ]
    );
    let _ = process_on(&mut p, &mut c, "#unvar foes");
    assert!(ProfileConfig::from_profile(&p).profile_lists.is_empty());
}

#[test]
fn a_list_and_a_variable_never_share_a_name() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = process_on(&mut p, &mut c, "#var foes Orla");
    let r = process_on(&mut p, &mut c, "#list foes add Maren");
    assert!(
        r.echo.iter().any(|l| l.contains("foes is a variable")),
        "{:?}",
        r.echo
    );
    let r = process_on(&mut p, &mut c, "#list foes delete 9");
    assert!(r.echo.iter().any(|l| l.contains("foes is a variable")));
    let _ = process_on(&mut p, &mut c, "#unvar foes");
    let _ = process_on(&mut p, &mut c, "#list foes add Maren");
    let r = process_on(&mut p, &mut c, "#list foes delete 9");
    assert!(
        r.echo.iter().any(|l| l.contains("foes has no item 9")),
        "{:?}",
        r.echo
    );
}

#[test]
fn lua_writes_a_list_and_reads_it_back() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line(
        &state,
        &mut p,
        &mut c,
        "#lua mud.set_profile_list('friends', {'Tolliver', 'Orla'})",
    );
    assert!(ran.lua.durable_changed);
    assert_eq!(
        process_on(&mut p, &mut c, "tell $friends[2] hello").bytes,
        b"tell Orla hello\r\n"
    );
    let ran = run_line(
        &state,
        &mut p,
        &mut c,
        "#lua mud.set_list('friends', {mud.list('friends')[1]})",
    );
    let _ = ran;
    assert_eq!(
        process_on(&mut p, &mut c, "say $friends[#]").bytes,
        b"say 1\r\n"
    );
}

#[test]
fn a_session_name_hides_the_profile_name_of_either_kind() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let _ = process_on(&mut p, &mut c, "#list foes add Orla");
    let _ = process_on(&mut p, &mut c, "#list foes keep");
    // #var refuses a name a list has, in either scope.
    let r = process_on(&mut p, &mut c, "#var foes x");
    assert!(
        r.echo.iter().any(|l| l.contains("foes is a list")),
        "{:?}",
        r.echo
    );
    // Lua can still set one, and then the session's name decides both
    // readings, so the variable hides the profile list.
    let _ = run_line(&state, &mut p, &mut c, "#lua mud.set_var('foes', 'x')");
    assert_eq!(
        process_on(&mut p, &mut c, "say $foes $foes[1]").bytes,
        b"say x x[1]\r\n"
    );
    assert_eq!(
        process_on(&mut p, &mut c, "#lists").echo,
        [crate::input::said("no lists defined")]
    );
}

#[test]
fn unset_list_removes_a_list_and_a_refused_insert_makes_none() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let r = process_on(&mut p, &mut c, "#list newl insert 5 x");
    assert!(r.echo.iter().any(|l| l.contains("newl has no place 5")));
    assert_eq!(
        process_on(&mut p, &mut c, "#lists").echo,
        [crate::input::said("no lists defined")]
    );
    let _ = process_on(&mut p, &mut c, "#list foes add Orla");
    let _ = run_line(&state, &mut p, &mut c, "#lua mud.unset_list('foes')");
    assert_eq!(
        process_on(&mut p, &mut c, "#lists").echo,
        [crate::input::said("no lists defined")]
    );
    let r = process_on(&mut p, &mut c, "#list foes delete");
    assert!(
        r.echo.iter().any(|l| l.contains("usage #list")),
        "{:?}",
        r.echo
    );
}

#[test]
fn a_list_holds_five_hundred_items_from_any_path() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let many = vec!["x"; 500].join(" ");
    let _ = process_on(&mut p, &mut c, &format!("#list foes add {many}"));
    let r = process_on(&mut p, &mut c, "#list foes add one");
    assert!(r.echo.iter().any(|l| l.contains("at most 500 items")));
    let ran = run_line(
        &state,
        &mut p,
        &mut c,
        "#lua local t = {} for i = 1, 501 do t[i] = 'x' end mud.set_list('big', t)",
    );
    let _ = ran;
    assert!(c.vars.list("big").is_none());
}

/// The highlight style of the trigger `#highlight` made for `words`.
fn highlighted(p: &Profile, words: &str) -> (String, HighlightStyle) {
    let t = p
        .triggers
        .get_in(Some("Highlights"), words)
        .unwrap_or_else(|| panic!("no highlight for {words}"));
    match &t.actions[..] {
        [TriggerAction::Highlight { style }] => (t.patterns[0].pattern.clone(), style.clone()),
        other => panic!("{other:?}"),
    }
}

#[test]
fn highlight_colors_words_in_any_line_and_keeps_them_in_a_group() {
    let mut p = Profile::default();
    // No color is bright yellow, and #high is the short form.
    let r = process(&mut p, "#high Orla");
    assert_eq!(r.echo, [crate::input::said("highlight {Orla} set")]);
    let (pattern, style) = highlighted(&p, "Orla");
    assert_eq!(pattern, r"\bOrla\b");
    assert_eq!(style.fg, Some(NamedColor::BrightYellow));
    let shown = |p: &Profile, line: &str| {
        vosh_automation::trigger::process(&p.triggers, line.as_bytes(), vosh_automation::StopKey(1))
            .display
            .unwrap()
    };
    // Only in the case you typed, and only as a whole word.
    assert_eq!(
        shown(&p, "Orla sees orla and Orlando."),
        "\x1b[93mOrla\x1b[0m sees orla and Orlando."
    );

    // A color, styles, and a phrase that is text and not a regex.
    process(&mut p, "#highlight red bold bg:#102030 a (forest) nymph");
    let (pattern, style) = highlighted(&p, "a (forest) nymph");
    assert_eq!(pattern, r"\ba \(forest\) nymph\b");
    assert_eq!(style.fg, Some(NamedColor::Red));
    assert_eq!(style.bg_hex, Some(HexColor(0x10, 0x20, 0x30)));
    assert!(style.bold);

    // A color of your own, as a true color.
    process(&mut p, "#highlight #ff8800 Maren");
    assert_eq!(
        shown(&p, "Maren waves."),
        "\x1b[38;2;255;136;0mMaren\x1b[0m waves."
    );
    // The last word is always a word, so a color name can be marked.
    process(&mut p, "#highlight red");
    assert_eq!(highlighted(&p, "red").1.fg, Some(NamedColor::BrightYellow));
    // Styles alone take the starting color.
    process(&mut p, "#highlight underline Tolliver");
    let (_, style) = highlighted(&p, "Tolliver");
    assert!(style.underline);
    assert_eq!(style.fg, Some(NamedColor::BrightYellow));

    let listed = card_rows(&process(&mut p, "#highlights").echo);
    assert_eq!(listed[0], "Highlights   5, * is off");
    assert!(
        listed
            .iter()
            .any(|l| l.contains("Maren -> highlight fg=#ff8800")),
        "{listed:?}"
    );

    assert!(process(&mut p, "#unhigh ORLA").echo[0].contains("highlight {ORLA} not found"));
    assert_eq!(
        process(&mut p, "#unhigh Orla").echo,
        [crate::input::said("highlight {Orla} removed")]
    );
    assert!(p.triggers.get_in(Some("Highlights"), "Orla").is_none());
    assert!(process(&mut p, "#unhighlight Orla").echo[0].contains("highlight {Orla} not found"));
    // A highlight made while highlights ignored case has its words in
    // lower case as its name, and #unhighlight still finds it.
    let mut old = vosh_automation::trigger::Trigger::new(
        "orla",
        r"(?i)\bOrla\b",
        TriggerAction::Highlight {
            style: HighlightStyle::default(),
        },
    );
    old.group = Some("Highlights".into());
    p.triggers.set(old).expect("the old highlight compiles");
    assert_eq!(
        process(&mut p, "#unhighlight Orla").echo,
        [crate::input::said("highlight {Orla} removed")]
    );
    assert!(p.triggers.get_in(Some("Highlights"), "orla").is_none());
    // The highlights of other words stay.
    assert!(p.triggers.get_in(Some("Highlights"), "Maren").is_some());
    assert!(process(&mut p, "#highlight").echo[0].contains("usage #highlight"));
    assert!(process(&mut p, "#highlight #ff8800 wash Orla").echo[0].contains("sixteen"));
}

#[test]
fn gag_hides_each_line_with_the_words_and_keeps_them_in_a_group() {
    let mut p = Profile::default();
    let r = process(&mut p, "#gag You are hungry");
    assert_eq!(r.echo, [crate::input::said("gag {You are hungry} set")]);
    let t = p
        .triggers
        .get_in(Some("Gags"), "You are hungry")
        .expect("a gag for the words");
    assert_eq!(t.patterns[0].pattern, r"\bYou are hungry\b");
    assert!(matches!(&t.actions[..], [TriggerAction::Gag]));
    let shown = |p: &Profile, line: &str| {
        vosh_automation::trigger::process(&p.triggers, line.as_bytes(), vosh_automation::StopKey(1))
            .display
    };
    assert_eq!(shown(&p, "You are hungry."), None);
    // Only in the case you typed.
    assert_eq!(
        shown(&p, "you are HUNGRY.").as_deref(),
        Some("you are HUNGRY.")
    );
    assert_eq!(
        shown(&p, "You are thirsty.").as_deref(),
        Some("You are thirsty.")
    );

    let listed = card_rows(&process(&mut p, "#gags").echo);
    assert_eq!(listed[0], "Gags   1, * is off");
    assert!(
        listed.iter().any(|l| l.contains("You are hungry")),
        "{listed:?}"
    );

    assert!(
        process(&mut p, "#ungag you are hungry").echo[0].contains("gag {you are hungry} not found")
    );
    assert_eq!(
        process(&mut p, "#ungag You are hungry").echo,
        [crate::input::said("gag {You are hungry} removed")]
    );
    assert_eq!(
        shown(&p, "You are hungry.").as_deref(),
        Some("You are hungry.")
    );
    assert!(process(&mut p, "#gag").echo[0].contains("usage #gag"));
    assert!(process(&mut p, "#gags").echo[0].contains("no gags defined"));
}

#[test]
fn a_trigger_send_or_an_alias_can_gag_lines_from_then_on() {
    // A trigger's send and an alias's # part run as your own Lua does.
    let (_dir, state, _) = state_with_scripts();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line_from(
        &state,
        &mut p,
        &mut c,
        "#gag You are hungry",
        LineFrom::YourLua,
    );
    assert!(
        ran.result.echo[0] == crate::input::said("gag {You are hungry} set"),
        "{:?}",
        ran.result.echo
    );
    assert!(p.triggers.get_in(Some("Gags"), "You are hungry").is_some());
}

#[test]
fn a_trigger_highlight_takes_a_color_of_your_own() {
    let mut p = Profile::default();
    process(
        &mut p,
        "#trigger glow {tells you} highlight #8FA7D9 bg:#000",
    );
    let t = p.triggers.get("glow").unwrap();
    let TriggerAction::Highlight { style } = &t.actions[0] else {
        panic!("a highlight");
    };
    assert_eq!(style.fg_hex, Some(HexColor(0x8f, 0xa7, 0xd9)));
    assert_eq!(style.bg_hex, Some(HexColor(0, 0, 0)));
    // It saves under keys of its own and reads back.
    let json = serde_json::to_string(style).unwrap();
    assert_eq!(json, r##"{"fg_hex":"#8fa7d9","bg_hex":"#000000"}"##);
    assert_eq!(
        &serde_json::from_str::<HighlightStyle>(&json).unwrap(),
        style
    );
}

#[test]
fn a_trigger_and_a_group_turn_on_and_off_for_good_or_for_a_time() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let state = AppState::default();
    let run =
        |p: &mut Profile, c: &mut Connection, line: &str| run_line(&state, p, c, line).result.echo;
    run(&mut p, &mut c, "#trigger tells {tells you} highlight cyan");
    run(&mut p, &mut c, "#highlight Orla");
    let on = |p: &Profile, group: Option<&str>, name: &str| {
        p.triggers.get_in(group, name).unwrap().enabled
    };

    // One trigger, for good.
    assert_eq!(
        run(&mut p, &mut c, "#trigger tells off"),
        [crate::input::said("trigger tells is off")]
    );
    assert!(!on(&p, None, "tells"));
    assert_eq!(
        run(&mut p, &mut c, "#trigger tells on"),
        [crate::input::said("trigger tells is on")]
    );
    // A trigger in a group, by its name and its group.
    assert_eq!(
        run(&mut p, &mut c, "#trigger Orla Highlights off"),
        [crate::input::said("trigger Orla in Highlights is off")]
    );
    assert!(!on(&p, Some("Highlights"), "Orla"));
    run(&mut p, &mut c, "#trigger Orla on");
    assert!(run(&mut p, &mut c, "#trigger nobody off")[0].contains("not found"));

    // For a time, with the command that puts it back kept.
    assert_eq!(
        run(&mut p, &mut c, "#trigger tells off 90"),
        [crate::input::said(
            "trigger tells is off, back on in 1m 30s"
        )]
    );
    assert!(!on(&p, None, "tells"));
    let later = tokio::time::Instant::now() + std::time::Duration::from_secs(91);
    assert_eq!(c.switches.take_due(later), ["#trigger tells on"]);
    run(&mut p, &mut c, "#trigger tells on");
    // Nothing to hold when it is that way already.
    assert_eq!(
        run(&mut p, &mut c, "#trigger tells on 30"),
        [crate::input::said("trigger tells is on already")]
    );
    assert_eq!(c.switches.take_all(), Vec::<String>::new());

    // A group, for this connection.
    assert_eq!(
        run(&mut p, &mut c, "#group Highlights off session"),
        [crate::input::said(
            "group `Highlights` disabled for triggers, back on when you disconnect"
        )]
    );
    // Turning it for good leaves nothing to put back.
    run(&mut p, &mut c, "#group Highlights off");
    assert_eq!(c.switches.take_all(), Vec::<String>::new());
    run(&mut p, &mut c, "#group Highlights on 5m");
    assert_eq!(c.switches.take_all(), ["#group Highlights off"]);
    assert!(run(&mut p, &mut c, "#group Highlights off soon")[0].contains("is not a time"));
}

#[test]
fn a_command_in_an_alias_or_after_a_semicolon_runs_and_is_not_sent() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let state = AppState::default();
    run_line(&state, &mut p, &mut c, "#highlight Orla");
    run_line(
        &state,
        &mut p,
        &mut c,
        "#alias quiet #group Highlights off;look",
    );
    let ran = run_line(&state, &mut p, &mut c, "quiet").result;
    assert_eq!(ran.bytes, b"look\r\n");
    assert_eq!(
        ran.echo,
        [crate::input::said(
            "group `Highlights` disabled for triggers"
        )]
    );
    // A command you type after a ; runs too, where it stands.
    let ran = run_line(&state, &mut p, &mut c, "north;#echo moved;south").result;
    assert_eq!(ran.bytes, b"north\r\nsouth\r\n");
    assert_eq!(ran.echo, ["moved"]);
}

#[test]
fn a_plugin_alias_runs_no_command_of_vosh() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let state = AppState::default();
    run_line(&state, &mut p, &mut c, "#highlight Orla");
    c.plugin_aliases
        .set("healer", "sneak", "#group Highlights off");
    let ran = run_line(&state, &mut p, &mut c, "sneak").result;
    // It goes to the game as text, as it always did.
    assert_eq!(ran.bytes, b"#group Highlights off\r\n");
    assert!(p.triggers.get_in(Some("Highlights"), "Orla").is_some());
    assert_eq!(ran.echo, Vec::<String>::new());
}

#[test]
fn delay_holds_a_command_lists_it_and_cancels_it() {
    let mut p = Profile::default();
    let mut c = Connection::default();
    let state = AppState::default();
    let run = |p: &mut Profile, c: &mut Connection, line: &str| run_line(&state, p, c, line).result;
    let held = run(&mut p, &mut c, "#delay 90 stand;look");
    // Nothing goes to the game yet.
    assert_eq!(held.bytes, Vec::<u8>::new());
    assert_eq!(held.echo, [crate::input::said("stand;look runs in 1m 30s")]);
    run(&mut p, &mut c, "#delay 5m #group Fight off");
    let listed = run(&mut p, &mut c, "#delay").echo;
    let listed = card_rows(&listed);
    assert_eq!(listed[0], "Delayed commands   2");
    assert!(listed[1].ends_with("  stand;look"), "{listed:?}");
    assert!(listed[2].ends_with("  #group Fight off"), "{listed:?}");
    assert_eq!(listed[3], "See also  #delay cancel   #tick");

    // Each comes due at its time, with who asked for it.
    let now = tokio::time::Instant::now();
    let due = c.delays.take_due(now + std::time::Duration::from_secs(91));
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].command, "stand;look");
    assert_eq!(due[0].from, LineFrom::You);

    assert_eq!(
        run(&mut p, &mut c, "#delay cancel").echo,
        [crate::input::said("1 delayed command(s) cancelled")]
    );
    assert_eq!(
        run(&mut p, &mut c, "#delay cancel").echo,
        [crate::input::said("nothing waits")]
    );
    // A wait can be part of a second, in decimals or in milliseconds.
    assert_eq!(
        run(&mut p, &mut c, "#delay 0.5 kick").echo,
        [crate::input::said("kick runs in 500ms")]
    );
    assert_eq!(
        run(&mut p, &mut c, "#delay 1.5s bash").echo,
        [crate::input::said("bash runs in 1.5s")]
    );
    assert_eq!(
        run(&mut p, &mut c, "#delay 250ms look").echo,
        [crate::input::said("look runs in 250ms")]
    );
    let listed = card_rows(&run(&mut p, &mut c, "#delay").echo);
    assert!(listed[1].ends_with("ms  look"), "{listed:?}");
    assert!(listed[2].ends_with("ms  kick"), "{listed:?}");
    assert!(
        listed[3].trim_start().starts_with("in 1.") && listed[3].ends_with("s  bash"),
        "{listed:?}"
    );
    let due = c
        .delays
        .take_due(tokio::time::Instant::now() + std::time::Duration::from_millis(600));
    let due: Vec<&str> = due.iter().map(|d| d.command.as_str()).collect();
    assert_eq!(due, ["look", "kick"]);
    run(&mut p, &mut c, "#delay cancel");
    for bad in [
        "#delay soon stand",
        "#delay 30",
        "#delay 0 stand",
        "#delay 0.0001 stand",
        "#delay 1e3 stand",
    ] {
        assert!(
            run(&mut p, &mut c, bad).echo[0].contains("usage #delay"),
            "{bad}"
        );
    }
    // A disconnect drops what waits.
    run(&mut p, &mut c, "#delay 30 stand");
    c.clear_on_disconnect();
    assert!(run(&mut p, &mut c, "#delay").echo[0].starts_with("\x1b[2m[nothing waits"));
}

#[test]
fn loop_runs_a_command_that_many_times() {
    let mut p = Profile::default();
    assert_eq!(process(&mut p, "#5 kick").bytes, b"kick\r\n".repeat(5));
    assert_eq!(
        process(&mut p, "#loop 3 {kick;look}").bytes,
        b"kick\r\nlook\r\n".repeat(3)
    );
    // A # command you type takes the rest of the line, as #delay does.
    assert_eq!(
        process(&mut p, "#loop 2 kick;look").bytes,
        b"kick\r\nlook\r\n".repeat(2)
    );
    // In a chain, braces keep the commands of the loop together.
    assert_eq!(
        process(&mut p, "look;#2 {kick;bash};smile").bytes,
        b"look\r\nkick\r\nbash\r\nkick\r\nbash\r\nsmile\r\n"
    );
    // A # command in it runs each time.
    let r = process(&mut p, "#2 {#echo hi;kick}");
    assert_eq!(r.bytes, b"kick\r\n".repeat(2));
    assert_eq!(r.echo, ["hi", "hi"]);
    // Loops nest.
    assert_eq!(
        process(&mut p, "#2 {#3 kick;look}").bytes,
        b"kick\r\nkick\r\nkick\r\nlook\r\n".repeat(2)
    );
}

#[test]
fn loop_refuses_a_count_or_command_it_cannot_run() {
    let mut p = Profile::default();
    let usage = crate::input::said("usage #loop <count> <command>, like #loop 3 {kick;look}");
    for bad in [
        "#loop",
        "#loop 3",
        "#loop x kick",
        "#loop -2 kick",
        "#0 kick",
        "#5",
        "#3 {}",
    ] {
        let r = process(&mut p, bad);
        assert!(r.bytes.is_empty(), "{bad}");
        assert_eq!(r.echo, std::slice::from_ref(&usage), "{bad}");
    }
    for big in ["10001", "99999999999"] {
        let r = process(&mut p, &format!("#{big} kick"));
        assert!(r.bytes.is_empty(), "{big}");
        assert_eq!(
            r.echo,
            [crate::input::said(&format!(
                "#loop {big} rejected: at most 10000"
            ))]
        );
    }
    assert_eq!(process(&mut p, "#10000 k").bytes.len(), 30_000);
}

#[test]
fn loop_runs_each_time_with_the_rights_of_who_asked() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let ran = run_line_from(&state, &mut p, &mut c, "#3 kick", LineFrom::Plugin);
    assert_eq!(ran.result.bytes, Vec::<u8>::new());
    assert_eq!(ran.result.echo, refused("Vosh never runs #3 for a plugin."));
    // Your Lua runs the loop, and each time it may not run #profile.
    let ran = run_line_from(
        &state,
        &mut p,
        &mut c,
        "#2 {#profile reset;kick}",
        LineFrom::YourLua,
    );
    assert!(!ran.replaced);
    assert_eq!(ran.result.bytes, b"kick\r\n".repeat(2));
    let refusals = ran
        .result
        .echo
        .iter()
        .filter(|l| l.contains("only when you type it"))
        .count();
    assert_eq!(refusals, 2, "{:?}", ran.result.echo);
}

#[test]
fn braces_keep_the_commands_of_an_alias_a_trigger_and_a_delay() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    let run = |p: &mut Profile, c: &mut Connection, line: &str| run_line(&state, p, c, line).result;
    run(&mut p, &mut c, "#alias kb {kick;bash}");
    assert_eq!(p.aliases.get("kb").unwrap().expansion, "kick;bash");
    assert_eq!(run(&mut p, &mut c, "kb").bytes, b"kick\r\nbash\r\n");
    // An alias may hold a loop, braces and all.
    run(&mut p, &mut c, "#alias kb2 {#2 {kick;bash}}");
    assert_eq!(p.aliases.get("kb2").unwrap().expansion, "#2 {kick;bash}");
    assert_eq!(
        run(&mut p, &mut c, "kb2").bytes,
        b"kick\r\nbash\r\n".repeat(2)
    );

    run(
        &mut p,
        &mut c,
        r"#trigger dead {^(\w+) is DEAD!$} send {get all corpse;sac corpse}",
    );
    match p.triggers.get("dead").unwrap().actions.first() {
        Some(TriggerAction::Send { template }) => {
            assert_eq!(template, "get all corpse;sac corpse");
        }
        other => panic!("expected a send, got {other:?}"),
    }
    // A replace keeps the braces of its color tokens.
    run(
        &mut p,
        &mut c,
        r"#trigger fly {flies} replace {red}flies{reset}",
    );
    match p.triggers.get("fly").unwrap().actions.first() {
        Some(TriggerAction::Replace { template }) => {
            assert!(template.starts_with("\x1b["), "{template:?}");
        }
        other => panic!("expected a replace, got {other:?}"),
    }

    run(&mut p, &mut c, "#delay 30 {stand;rest}");
    let now = tokio::time::Instant::now();
    let due = c.delays.take_due(now + std::time::Duration::from_secs(31));
    assert_eq!(due[0].command, "stand;rest");
}

#[test]
fn a_walk_in_a_loop_ends_it() {
    let mut p = Profile::default();
    let r = process(&mut p, "#3 {kick;#walk 2n}");
    assert_eq!(r.bytes, b"kick\r\n");
    assert!(r.walk.is_some());
}

#[test]
fn a_switch_your_automation_runs_says_nothing_until_you_ask() {
    let state = AppState::default();
    let mut p = Profile::default();
    let mut c = Connection::default();
    p.triggers
        .set(vosh_automation::trigger::Trigger::new(
            "tells",
            "tells you",
            vosh_automation::trigger::TriggerAction::Gag,
        ))
        .expect("the trigger compiles");
    let said = |line: &str| vec![crate::input::said(line)];
    // A line you type says what it did.
    let ran = run_line_from(&state, &mut p, &mut c, "#trigger tells off", LineFrom::You);
    assert_eq!(ran.result.echo, said("trigger tells is off"));
    // Your Lua, a trigger or a timer turns it the same way and says nothing.
    for from in [LineFrom::YourLua, LineFrom::Timer] {
        let ran = run_line_from(&state, &mut p, &mut c, "#trigger tells on", from);
        assert!(
            ran.result.echo.is_empty(),
            "{from:?}: {:?}",
            ran.result.echo
        );
        assert!(p.triggers.get("tells").is_some_and(|t| t.enabled));
        let ran = run_line_from(&state, &mut p, &mut c, "#group none off", from);
        assert_eq!(
            ran.result.echo,
            said("group `none` not found in triggers, aliases, macros, or timers"),
            "an error always shows"
        );
    }
    let ran = run_line_from(
        &state,
        &mut p,
        &mut c,
        "#trigger tells on 30",
        LineFrom::Timer,
    );
    assert!(ran.result.echo.is_empty(), "{:?}", ran.result.echo);
    // Once you ask, it says so for your automation too.
    p.ui.echo_switches = true;
    let ran = run_line_from(
        &state,
        &mut p,
        &mut c,
        "#trigger tells off",
        LineFrom::YourLua,
    );
    assert_eq!(ran.result.echo, said("trigger tells is off"));
}
