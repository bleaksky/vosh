//! What `#help <command>` prints: the lines of the summary that belong
//! to the command, then what it is for and one example. The summary in
//! [`HELP_TEXT`] stays the one copy of each usage line, and HELP.md 9.1
//! holds every example here, which a test checks.

use super::card::Card;
use super::slash::HELP_TEXT;

/// One command, or a family of commands that work on one thing.
pub(crate) struct Topic {
    /// The first words of the summary lines the topic prints.
    pub(crate) heads: &'static [&'static str],
    /// Other words that name the topic, without their `#`.
    pub(crate) also: &'static [&'static str],
    /// What the commands are for, in a sentence or two.
    pub(crate) about: &'static str,
    /// A line to type that shows the usual use.
    pub(crate) example: &'static str,
    /// Where to look next: other commands, or words for `#help`.
    pub(crate) see: &'static [&'static str],
}

pub(crate) const TOPICS: &[Topic] = &[
    Topic {
        heads: &["#alias", "#unalias", "#aliases"],
        also: &[],
        about: "An alias is a short word that sends a longer command. In the expansion, %1 to %9 are the words you type after the alias, and %0 is all of them. A part that starts with # is a command, and Vosh runs it.",
        example: "#alias gs get %1 from sack",
        see: &["#var", "#group", "#walk"],
    },
    Topic {
        heads: &["#var", "#unvar", "#vars"],
        also: &[],
        about: "A variable holds a value for this session. Write $name in an alias or in #echo to use it.",
        example: "#var tank Maren",
        see: &["#list", "#alias", "#echo"],
    },
    Topic {
        heads: &["#list", "#lists"],
        also: &[],
        about: "A list holds several values under one name. Read an item as $name[1], and put two words in braces to keep them as one item.",
        example: "#list loot add sword {iron key}",
        see: &["#var", "#echo"],
    },
    Topic {
        heads: &["#trigger", "#untrigger", "#triggers"],
        also: &[],
        about: "A trigger watches the lines the game sends and acts when its pattern matches. The pattern is a regular expression in braces. The actions are highlight, gag, replace, send and route. A replace colors its text with tokens such as {red}, {#123456} or {fg:244}, then {reset}. A send can hold a # command, which Vosh runs. With on or off after the name, the trigger turns on or off, for good, for a time, or for this connection.",
        example: "#trigger tell-glow {tells you} highlight bright_yellow bold",
        see: &["#highlight", "#group", "#help create trigger"],
    },
    Topic {
        heads: &["#highlight", "#unhighlight", "#highlights"],
        also: &["high", "unhigh"],
        about: "A highlight colors a word or a phrase wherever a line has it. The words are plain text, whole words only, in the case you type. Leave the color out for bright yellow, or give one of your own as #rrggbb. Each highlight is a trigger in the Highlights group.",
        example: "#highlight red Orla",
        see: &["#trigger", "#group", "#help colors"],
    },
    Topic {
        heads: &["#gag", "#ungag", "#gags"],
        also: &[],
        about: "A gag hides each line that has a word or a phrase. The words are plain text, whole words only, in the case you type. Each gag is a trigger in the Gags group. To hide or change a line from Lua, call mud.gag or mud.replace in a trigger.",
        example: "#gag You are hungry",
        see: &["#trigger", "#highlight", "#group"],
    },
    Topic {
        heads: &["#prompt", "#unprompt"],
        also: &[],
        about: "These tell Vosh how to read your prompt and where to show it. Give #prompt game the same codes you gave the game's PROMPT command.",
        example: "#prompt show pinned",
        see: &["#help prompt show"],
    },
    Topic {
        heads: &["#group", "#groups"],
        also: &[],
        about: "A group turns its triggers, aliases, macros and timers on or off together, for every session on the profile. The state stays until you change it. Add a time like 30 or 5m, or the word session, and the group turns back on its own.",
        example: "#group Highlights off",
        see: &["#trigger", "#alias", "#delay"],
    },
    Topic {
        heads: &["#tick"],
        also: &[],
        about: "The tick timer counts down to the game's next tick. It can warn you before the tick and run a command on it.",
        example: "#tick warn at 5",
        see: &["#delay", "#help tick timer"],
    },
    Topic {
        heads: &["#lag"],
        also: &[],
        about: "This shows how long the game takes to answer you, now and as usual, so you can tell a slow game from a slow line.",
        example: "#lag",
        see: &[],
    },
    Topic {
        heads: &["#script", "#scripts"],
        also: &[],
        about: "A script is a Lua file in your scripts folder. Loading it runs it, and it stays loaded until you restart.",
        example: "#script load healer",
        see: &["#lua", "#help lua script"],
    },
    Topic {
        heads: &["#lua"],
        also: &[],
        about: "This runs one line of Lua now, with the same mud table a script gets.",
        example: "#lua mud.echo(\"hello\")",
        see: &["#script", "#help lua script"],
    },
    Topic {
        heads: &["#echo"],
        also: &["showme"],
        about: "This prints text in your terminal and sends nothing to the game. Variables fill in, so an alias or a timer can show you a value.",
        example: "#echo tank is $tank",
        see: &["#var", "#delay"],
    },
    Topic {
        heads: &["#profile"],
        also: &[],
        about: "These save the profile to its file, read the file back, or empty the profile. A load or a reset reaches every session on the profile.",
        example: "#profile save",
        see: &["#help profiles"],
    },
    Topic {
        heads: &["#import-tintin"],
        also: &[],
        about: "This reads the #alias and #variable lines of a TinTin++ file into the profile.",
        example: "#import-tintin ~/mud/main.tin",
        see: &["#alias", "#var"],
    },
    Topic {
        heads: &["#logs"],
        also: &[],
        about: "This finds the lines in your session log where you sent a password, and blanks them when you add now. Type it at the input bar.",
        example: "#logs forget-passwords",
        see: &["#help session logs"],
    },
    Topic {
        heads: &["#record", "#endrec"],
        also: &[],
        about: "Recording keeps each command you type until #endrec, then saves them as an alias with the name you gave.",
        example: "#record buffs",
        see: &["#alias", "#help macros"],
    },
    Topic {
        heads: &["tar", "tarn", "tarclear"],
        also: &["target", "tarp"],
        about: "Your target is who your quick keys act on, and the room marks them. Type these with no #. #target does the same, with clear, next and prev after it.",
        example: "tar nymph",
        see: &["#qkey", "#help quick keys"],
    },
    Topic {
        heads: &["#qkey", "#qkeys"],
        also: &[],
        about: "A quick key is a short word that sends its verb at your target. With gg set to kill, gg sends kill and the name of your target. The profile keeps your quick keys.",
        example: "#qkey gg kill",
        see: &["tar", "#alias"],
    },
    Topic {
        heads: &["#walk"],
        also: &[],
        about: "This walks a string of directions one room at a time, and waits for each room before the next step. A number before a direction repeats it.",
        example: "#walk 3n2e",
        see: &["#alias", "#delay"],
    },
    Topic {
        heads: &["#nativesurface"],
        also: &[],
        about: "This turns the native renderer on macOS on or off. The change applies when you restart Vosh.",
        example: "#nativesurface default",
        see: &[],
    },
    Topic {
        heads: &["#delay"],
        also: &[],
        about: "This runs a command once, after a time. The command runs as a line you type does, so it can be an alias or a # command. What waits goes when the connection ends.",
        example: "#delay 30 stand",
        see: &["#trigger", "#group", "#tick"],
    },
    Topic {
        heads: &["#loop"],
        also: &[],
        about: "This runs a command a number of times, one after another. #5 kick does the same as #loop 5 kick. Put braces around commands with ; between them, and each time runs all of them. Each time runs as a line you type, so it can be an alias or a # command.",
        example: "#loop 3 {kick;look}",
        see: &["#delay", "#alias"],
    },
    Topic {
        heads: &["#help"],
        also: &[],
        about: "With a command after it, #help tells you about that command here. With other words, it opens the Help window on them.",
        example: "#help trigger",
        see: &["#help slash commands"],
    },
];

/// The topic `word` names, with or without its `#`.
pub(crate) fn topic(word: &str) -> Option<&'static Topic> {
    let word = word.trim().trim_start_matches('#').to_ascii_lowercase();
    if word.is_empty() {
        return None;
    }
    TOPICS.iter().find(|t| {
        t.also.contains(&word.as_str())
            || t.heads
                .iter()
                .any(|head| head.trim_start_matches('#') == word)
    })
}

/// The summary lines that start with one of `heads`, each with the lines
/// that carry on from it, without the summary's indent.
fn summary_lines(heads: &[&str]) -> Vec<String> {
    let mut out = Vec::new();
    let mut taking = false;
    for line in HELP_TEXT.lines() {
        let Some(body) = line.strip_prefix("  ") else {
            taking = false;
            continue;
        };
        if body.starts_with(' ') {
            // A line that carries on from the one above it.
            if taking {
                out.push(body.to_string());
            }
            continue;
        }
        let first = body.split_whitespace().next().unwrap_or_default();
        taking = heads.contains(&first);
        if taking {
            out.push(body.to_string());
        }
    }
    out
}

/// What `#help <word>` prints, or None when `word` names no command.
pub(crate) fn lines(word: &str) -> Option<Vec<String>> {
    let topic = topic(word)?;
    let also: Vec<String> = topic.also.iter().map(|a| format!("#{a}")).collect();
    let note = if also.is_empty() {
        String::new()
    } else {
        format!("also {}", also.join(", "))
    };
    let mut card = Card::new(topic.heads[0], &note);
    for line in summary_lines(topic.heads) {
        card = card.usage(&line);
    }
    if topic.heads.contains(&"#trigger") {
        card = card.gap().usage("the actions:");
        for line in HELP_TEXT
            .lines()
            .skip_while(|l| *l != "trigger actions:")
            .skip(1)
            .take_while(|l| l.starts_with("  "))
        {
            card = card.usage(line);
        }
    }
    card = card
        .gap()
        .text(topic.about)
        .gap()
        .foot("Try", topic.example, true);
    if !topic.see.is_empty() {
        card = card.foot("See also", &topic.see.join("   "), false);
    }
    Some(card.lines())
}

/// What `#help` alone prints: every summary line, in one card.
pub(crate) fn summary() -> Vec<String> {
    let mut card = Card::new("Commands", "#help <command> tells you more");
    for line in HELP_TEXT.lines().skip(1) {
        card = match line.strip_prefix("  ") {
            Some(body) => card.usage(body),
            None => card.gap().usage(line).gap(),
        };
    }
    card.lines()
}
