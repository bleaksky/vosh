//! The slash command dispatcher. A line that starts with `#` runs the
//! command its first word names, against the live profile, or against
//! the connection for your target, your quick keys and the tick's count.

use super::automation::{
    slash_alias, slash_aliases_list, slash_endrec, slash_gag, slash_gags_list, slash_group,
    slash_groups_list, slash_highlight, slash_highlights_list, slash_record, slash_trigger,
    slash_triggers_list, slash_unalias, slash_ungag, slash_unhighlight, slash_untrigger,
};
use super::profile::{slash_import_tintin, slash_profile};
use super::prompt::{slash_prompt, slash_unprompt};
use super::script::{slash_lua, slash_script, slash_scripts_list};
use super::target::{
    run_target_clear, run_target_cycle, slash_qkey, slash_qkeys_list, slash_target,
};
use super::tick::slash_tick;
use super::vars::{slash_list, slash_lists, slash_unvar, slash_var, slash_vars_list};
use super::walk::{slash_walk, slash_walk_args};
use super::{split_first_word, InputResult};
use crate::app::state::AppState;
use crate::profile::live::Profile;
use crate::script::ApplyResult;
use crate::session::connection::Connection;

/// Every `#` command Vosh runs, so the page can color what you type
/// without guessing. `#walk` runs before the match below, so it goes
/// in by hand. Two tests keep this list and the match in step.
pub(crate) const SLASH_COMMANDS: &[&str] = &[
    "alias",
    "unalias",
    "aliases",
    "var",
    "unvar",
    "vars",
    "list",
    "lists",
    "trigger",
    "untrigger",
    "triggers",
    "highlight",
    "high",
    "unhighlight",
    "unhigh",
    "highlights",
    "gag",
    "ungag",
    "gags",
    "prompt",
    "unprompt",
    "group",
    "groups",
    "tick",
    "lag",
    "script",
    "scripts",
    "lua",
    "echo",
    "showme",
    "profile",
    "import-tintin",
    "logs",
    "record",
    "endrec",
    "target",
    "tarn",
    "tarp",
    "tarclear",
    "qkey",
    "qkeys",
    "help",
    "walk",
    "delay",
    "loop",
];

pub(super) fn handle_slash(
    state: &AppState,
    profile: &mut Profile,
    c: &mut Connection,
    rest: &str,
    from: super::LineFrom,
    replaced: &mut bool,
    lua: &mut ApplyResult,
) -> InputResult {
    // `#walk` reads its own line, which a `;` may follow straight away.
    if let Some(args) = slash_walk_args(rest) {
        return slash_walk(profile, c, args, from);
    }
    let (cmd, args) = split_first_word(rest);
    // What turns a trigger or a group on or off says so for a line you
    // type, and for your automation only while you ask.
    let quiet = from != super::LineFrom::You && !profile.ui.echo_switches;
    match cmd {
        "alias" => slash_alias(profile, c, args),
        "unalias" => slash_unalias(profile, args),
        "aliases" => slash_aliases_list(profile, c),
        "var" => slash_var(profile, c, args),
        "unvar" => slash_unvar(profile, c, args),
        "vars" => slash_vars_list(profile, c),
        "list" => slash_list(profile, c, args),
        "lists" => slash_lists(profile, c),
        "trigger" => slash_trigger(profile, c, args, quiet),
        "untrigger" => slash_untrigger(profile, args),
        "triggers" => slash_triggers_list(profile),
        "highlight" | "high" => slash_highlight(profile, args),
        "unhighlight" | "unhigh" => slash_unhighlight(profile, args),
        "highlights" => slash_highlights_list(profile),
        "gag" => slash_gag(profile, args),
        "ungag" => slash_ungag(profile, args),
        "gags" => slash_gags_list(profile),
        "prompt" => slash_prompt(profile, c, args),
        "unprompt" => slash_unprompt(profile, c),
        "group" => slash_group(profile, c, args, quiet),
        "groups" => slash_groups_list(profile),
        "tick" => slash_tick(profile, c, args),
        "lag" => InputResult::echo_lines(c.round_trip.report(tokio::time::Instant::now())),
        "script" => slash_script(state, profile, c, args, lua),
        "scripts" => slash_scripts_list(c),
        "lua" => slash_lua(profile, c, args, lua),
        "echo" | "showme" => slash_echo(profile, c, args, from),
        "profile" => slash_profile(state, profile, c, args, replaced),
        "import-tintin" => slash_import_tintin(profile, args),
        // Typed input runs #logs before the pipeline (see `logs_command`),
        // so only a timer, the tick command, or Lua gets here.
        "logs" => InputResult::error("type #logs at the input bar"),
        "record" => slash_record(c, args),
        "endrec" => slash_endrec(profile, c),
        "target" => slash_target(c, args),
        "tarn" => run_target_cycle(c, 1),
        "tarp" => run_target_cycle(c, -1),
        "tarclear" => run_target_clear(c),
        "qkey" => slash_qkey(profile, c, args),
        "qkeys" => slash_qkeys_list(c),
        // Other words open the Help window before the pipeline (see
        // `help_query`), so only the name of a command gets here.
        // The pipeline runs #delay before it gets here, with who asked.
        "delay" => slash_delay(c, args, from),
        // The pipeline runs #loop before it gets here too, with who asked.
        "loop" => super::run_repeat(state, profile, c, rest, from, replaced, lua)
            .unwrap_or_else(|| InputResult::error(LOOP_USAGE)),
        "help" => InputResult::shown(super::help::lines(args).unwrap_or_else(super::help::summary)),
        "" => InputResult::error("missing slash command. try #help"),
        other => InputResult::error(format!("unknown slash command #{other}. try #help")),
    }
}

/// `#delay <time> <command>` runs the command once, after the time, as
/// a line you type runs: an alias expands and a `#` command runs.
/// `#delay` alone lists what waits and `#delay cancel` drops it all. A
/// delay goes with the connection. `from` is who asked, kept with the
/// command.
pub(super) fn slash_delay(c: &mut Connection, args: &str, from: super::LineFrom) -> InputResult {
    use crate::session::switches::{time_text, Delay, Hold, DELAYS_MAX};
    let now = tokio::time::Instant::now();
    let (first, command) = split_first_word(args);
    match first {
        "" => {
            let waiting = c.delays.waiting();
            if waiting.is_empty() {
                return InputResult::echo_line(
                    "nothing waits. #delay 30 stand runs stand in 30 seconds",
                );
            }
            let mut lines = vec![format!("{} delayed command(s):", waiting.len())];
            for delay in waiting {
                let left = left_text(delay.at.saturating_duration_since(now));
                lines.push(format!("  in {left}  {}", delay.command));
            }
            InputResult::shown(super::card::list(
                "Delayed commands",
                "",
                &lines,
                "#delay cancel   #tick",
            ))
        }
        "cancel" => match c.delays.clear() {
            0 => InputResult::echo_line("nothing waits"),
            n => InputResult::echo_line(format!("{n} delayed command(s) cancelled")),
        },
        time => {
            let Some(Hold::For(wait)) = Hold::parse(time) else {
                return InputResult::error(
                    "usage #delay <time> <command>, with the time in seconds, or like 0.5, 500ms, 5m or 2h",
                );
            };
            let command = unbrace(command);
            if command.is_empty() {
                return InputResult::error("usage #delay <time> <command>, like #delay 30 stand");
            }
            let delay = Delay {
                at: now + wait,
                from,
                command: command.to_string(),
            };
            match c.delays.hold(delay) {
                Ok(()) => InputResult::echo_line(format!("{command} runs in {}", time_text(wait))),
                Err(_) => InputResult::error(format!(
                    "{DELAYS_MAX} commands wait already. #delay cancel drops them"
                )),
            }
        }
    }
}

/// The time a delayed command still waits, in the list of `#delay`.
/// Under a second it counts milliseconds, under ten seconds it shows
/// tenths, and past that whole seconds.
fn left_text(left: std::time::Duration) -> String {
    let ms = left.as_millis();
    match ms {
        0..=999 => format!("{}ms", ms.max(1)),
        1000..=9999 => format!("{}.{}s", ms / 1000, ms / 100 % 10),
        _ => format!("{}s", left.as_secs()),
    }
}

pub(super) const HELP_TEXT: &str = "\
slash commands:
  #alias <name> <expansion>            define or replace an alias
  #unalias <name> [group]              remove an alias, from one group
  #aliases                             list aliases
  #var <name> <value>                  set a session variable
  #var <name>                          show a variable
  #unvar <name>                        remove a variable or a list
  #vars                                list variables
  #list <name> add <items>             add items to a list, {two words} as one
  #list <name> insert|delete|set <n>   change the item at place n
  #list <name> find|sort|clear|keep    find an item, sort, empty, or keep it
  #list <name>                         show a list, read as $name[1]
  #lists                               list lists
  #trigger <name> {pattern} <action>   define or replace a trigger
  #untrigger <name>                    remove a trigger
  #trigger <name> on|off [time]        turn one trigger on or off, for good,
                                       for a time like 30 or 5m, or for
                                       this connection with session
  #triggers                            list triggers
  #highlight [color] <words>           color the words in every line, like
                                       #highlight red Orla (also #high)
  #unhighlight <words>                 stop coloring the words (also #unhigh)
  #highlights                          list the words you highlight
  #gag <words>                         hide each line with the words, like
                                       #gag You are hungry
  #ungag <words>                       show those lines again
  #gags                                list the words you hide lines by
  #prompt                              say how Vosh reads your prompt
  #prompt game {setting}               read your prompt from its PROMPT codes
  #prompt fight {setting}              read your fight prompt from its codes
  #prompt draw on|off                  draw your design in place of your
                                       prompt, or show the game's own
  #prompt show text|lifted|pinned      choose where your prompt shows
  #prompt default                      use Vosh's default design and keep
                                       yours as an earlier design
  #prompt {regex}                      read your prompt with a pattern, each
                                       named group like (?<hp>...) a value
  #unprompt                            stop reading your prompt here
  #group <name> on|off                 enable/disable a group across
                                       triggers + aliases + macros + timers
  #group <name> on|off <time>          the same for a time like 30 or 5m,
                                       or for this connection with session
  #group <name>                        show current state of a group
  #groups                              list every group and its state
  #tick                                show tick timer state
  #tick interval <secs>                set how long a tick should take
  #tick reset                          restart the count now
  #tick on {pattern}                   a line that matches is the tick
  #tick off                            clear the regex reset pattern
  #tick fire <command>                 run a command on each tick
  #tick nofire                         clear the auto-fire command
  #tick sound on|off                   toggle the tick beep
  #tick disable                        stop the tick timer
  #tick enable                         start the tick timer
  #tick warn                           show the warning settings
  #tick warn at <secs>                 echo a warning at <secs> before fire
  #tick warn message <text>            customize the warning text
  #tick warn color <name>              color the warning (red, bright-red, ...)
  #tick warn off                       disable the warning
  #lag                                 show the round trip to the game now,
                                       as usual, and each stall since you
                                       connected
  #script load <name>                  load <name>.lua from the scripts dir
  #script reload                       read every loaded script again and run it
  #scripts                             list loaded scripts and Lua triggers
  #lua <code>                          evaluate Lua inline
  #echo <text>                         print text locally (also #showme)
  #profile save                        save the current profile to disk
  #profile load                        replace state with the saved profile
  #profile reset                       wipe aliases, vars, triggers, tick
  #import-tintin <path>                import #alias and #variable from a .tin
  #logs forget-passwords               count the lines where you sent a password
  #logs forget-passwords now           blank those lines in the session log
  #nativesurface on|off|default        force the native renderer on or off
  #record <name>                       start recording typed commands into a macro
  #record                              show current recording status
  #record cancel                       discard the in-progress recording
  #endrec                              stop recording and save as alias <name>
  tar                                  list current target and chars in room
  tar <N> | tar <substr>               set target by index or partial name
  tarn / tarp                          cycle to next/previous char in room
  tarclear                             clear the current target
  #qkey <name> <verb>                  configure a quick-key (gg/xx/zz/tt by default)
  #qkey clear <name>                   remove a quick-key
  #qkeys                               list quick-key bindings
  #walk <steps>                        walk the steps one room at a time,
                                       like #walk 3n2e
  #walk                                say how many steps are left
  #walk stop                           stop walking
  #delay <time> <command>              run a command once, after a time in
                                       seconds, or like 0.5, 500ms or 5m
  #delay                               list the commands that wait
  #delay cancel                        drop every command that waits
  #loop <count> <command>              run a command that many times, like
                                       #loop 3 {kick;look}
  #<count> <command>                   the same, like #5 kick
  #help                                show this list
  #help <command>                      say what a command does, with an
                                       example, like #help trigger
  #help <words>                        open Help on those words
trigger actions:
  highlight <color> [bold] [underline] [inverse] [wash] [bg:<color>]
    a color is one of the sixteen names or #rrggbb
  gag
  replace <template>
  send <template>
  route <pane>
parameter substitution: %0 entire args, %1..%9 positional, %1-..%9- Nth onward, %% literal %
variable substitution: $name or ${name}, $$ literal $
trigger captures: $0 full match, $1..$9 positional groups, ${name} named group
trigger patterns and sends: $name is the value of a variable, a group wins\
";

/// Print text to the local terminal without sending it to the server.
/// `$vars` interpolate the same way they do in an alias expansion, so a
/// timer or trigger can echo live state (e.g. `#echo hp is $hp`). Empty
/// text echoes a blank line. `#showme` is an accepted alias for muscle
/// memory from `TinTin++` / `Mudlet`. A trigger filled in its own
/// variables as it fired, so its echo shows as it came.
fn slash_echo(profile: &Profile, c: &Connection, args: &str, from: super::LineFrom) -> InputResult {
    let text = if from.fills_vars() {
        c.var_view(profile).interpolate(args)
    } else {
        args.to_string()
    };
    InputResult::shown(vec![text])
}

/// The most times `#loop` runs a command. It keeps a typing slip such as
/// `#5000000` from freezing Vosh. The game decides what is too much.
pub(super) const REPEAT_MAX: u32 = 10_000;

const LOOP_USAGE: &str = "usage #loop <count> <command>, like #loop 3 {kick;look}";

/// The count and the command of `#loop <count> <command>` or of
/// `#<count> <command>`, where `rest` is the line after its `#`, with the
/// braces around the command off. None for any other command, and the
/// answer to give when the count or the command is wrong.
pub(super) fn repeat_args(rest: &str) -> Option<Result<(u32, &str), InputResult>> {
    let (name, args) = split_first_word(rest);
    let (count, command) = if name == "loop" {
        split_first_word(args)
    } else if !name.is_empty() && name.bytes().all(|b| b.is_ascii_digit()) {
        (name, args)
    } else {
        return None;
    };
    let command = unbrace(command);
    let digits = !count.is_empty() && count.bytes().all(|b| b.is_ascii_digit());
    if !digits || count.bytes().all(|b| b == b'0') || command.is_empty() {
        return Some(Err(InputResult::error(LOOP_USAGE)));
    }
    // Digits past what a u32 holds are past the most too.
    Some(match count.parse::<u32>() {
        Ok(times) if times <= REPEAT_MAX => Ok((times, command)),
        _ => Err(InputResult::error(format!(
            "#loop {count} rejected: at most {REPEAT_MAX}"
        ))),
    })
}

/// `body` without the braces around it, when the `{` at its start closes
/// at its end, as in `{kick;bash}`, so the commands in it go where the
/// command puts them and do not run now. Braces nest, and `\{` and `\}`
/// count as text. Any other body comes back as it is, trimmed, so
/// `{red}hit{reset}` keeps its color tokens.
pub(super) fn unbrace(body: &str) -> &str {
    let body = body.trim();
    let Some(inner) = body.strip_prefix('{').and_then(|b| b.strip_suffix('}')) else {
        return body;
    };
    let mut depth = 1usize;
    let mut chars = inner.chars();
    while let Some(ch) = chars.next() {
        match ch {
            '\\' => {
                chars.next();
            }
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    return body;
                }
            }
            _ => {}
        }
    }
    if depth == 1 {
        inner.trim()
    } else {
        body
    }
}

/// Parse a `{pattern}` block. Supports `\}` to escape a closing brace inside
/// the pattern. Returns the pattern (escapes resolved) plus the remainder
/// after the closing brace.
pub(super) fn parse_braced_pattern(input: &str) -> Option<(String, &str)> {
    let trimmed = input.trim_start();
    let mut chars = trimmed.char_indices();
    let (_, first) = chars.next()?;
    if first != '{' {
        return None;
    }
    let mut pattern = String::new();
    let mut last_end = 0;
    while let Some((i, ch)) = chars.next() {
        if ch == '\\' {
            if let Some((_, next)) = chars.next() {
                if next == '}' || next == '\\' {
                    pattern.push(next);
                    continue;
                }
                pattern.push(ch);
                pattern.push(next);
                continue;
            }
            pattern.push(ch);
            continue;
        }
        if ch == '}' {
            last_end = i + 1;
            break;
        }
        pattern.push(ch);
    }
    if last_end == 0 {
        return None;
    }
    Some((pattern, trimmed[last_end..].trim_start()))
}
