//! The script reads, writes and draws as its words say.

use std::collections::BTreeMap;

use super::*;
use crate::render::{render_script, render_script_reading, RenderOptions};
use crate::values::format::{Resolved, Value};
use crate::values::Values;

/// Values by name. A name that is not here is unknown.
#[derive(Default)]
struct Given(BTreeMap<String, Resolved>);

impl Given {
    fn with(mut self, name: &str, value: Resolved) -> Self {
        self.0.insert(name.to_string(), value);
        self
    }

    fn has(self, name: &str, value: Value) -> Self {
        self.with(name, Resolved::Value(value))
    }

    fn text(self, name: &str, s: &str) -> Self {
        self.has(name, Value::Text(s.to_string()))
    }
}

impl Values for Given {
    fn resolve(&self, field: &FieldRef) -> Resolved {
        self.0
            .get(&field.to_string())
            .cloned()
            .unwrap_or(Resolved::Unknown)
    }
}

fn gauge(cur: i64, max: i64) -> Value {
    Value::Gauge {
        cur,
        max: Some(max),
        pct: None,
    }
}

/// Out of a fight, with a few things that have no value.
fn calm() -> Given {
    Given::default()
        .has("hp", gauge(850, 900))
        .has("maxhp", Value::Num(900))
        .has("mana", gauge(400, 800))
        .has("move", gauge(700, 700))
        .has("gold", Value::Num(12345))
        .text("name", "Brightmoon")
        .text("terrain", "forest")
        .has(
            "pos",
            Value::Position(crate::aabahran::codes::Position::Standing),
        )
        .has(
            "missing",
            Value::List(vec!["armor".to_string(), "shield".to_string()]),
        )
        .with("fight", Resolved::Absent)
        .with("opponent", Resolved::Absent)
        .with("opponent_hp", Resolved::Absent)
        .with("wizi", Resolved::Absent)
        .with("incog", Resolved::Absent)
        .with("target", Resolved::Missing)
}

fn fight() -> Given {
    calm()
        .has("hp", gauge(180, 900))
        .has("fight", Value::Flag)
        .text("opponent", "a Blackwatch Guard")
        .has("opponent_hp", Value::Pct(60))
}

fn ok(source: &str) -> Script {
    read(source, &|_| true).unwrap_or_else(|p| panic!("{source}: {p:?}"))
}

fn known(source: &str) -> Result<Script, Problem> {
    read(source, &|_| false)
}

fn plain(source: &str, values: &Given) -> String {
    render_script(&ok(source), values, RenderOptions::default()).plain
}

fn ansi(source: &str, values: &Given) -> String {
    render_script(&ok(source), values, RenderOptions::default()).ansi
}

fn problem(source: &str) -> Problem {
    known(source).expect_err(source)
}

/// It reads back as itself, and writing it again changes nothing.
fn round_trip(source: &str) -> String {
    let script = ok(source);
    let text = write(&script);
    let again = read(&text, &|_| true).unwrap_or_else(|p| panic!("{source}\n=>\n{text}\n{p:?}"));
    assert_eq!(again, script, "{source}\n=>\n{text}");
    assert_eq!(write(&again), text, "{source}");
    text
}

#[test]
fn a_value_draws_in_its_usual_form() {
    let v = calm();
    assert_eq!(plain("[{hp}/{maxhp}] ", &v), "[850/900] ");
    assert_eq!(plain("{hp of-max}hp {hp%}", &v), "850/900hp 94%");
    assert_eq!(plain("{hp% no-sign}", &v), "94");
    assert_eq!(plain("{gold grouped} {gold thousands}", &v), "12,345 12.3K");
    assert_eq!(plain("{pos} {pos short}", &v), "standing std");
    assert_eq!(plain("{missing} {missing names}", &v), "2 armor, shield");
    assert_eq!(plain("{name upper} {terrain cap}", &v), "BRIGHTMOON Forest");
    assert_eq!(plain("{name trunc 6}|", &v), "Bright|");
    assert_eq!(
        plain("{name pad 12}|{hp pad 5}|", &v),
        "Brightmoon  |  850|"
    );
}

#[test]
fn a_brace_doubles_to_show_one() {
    assert_eq!(plain("a {{b}} c", &calm()), "a {b} c");
    assert_eq!(round_trip("a {{b}} c"), "a {{b}} c");
}

#[test]
fn a_test_with_no_value_hides_what_it_holds() {
    let source = "{if fight}F{else}calm{end}";
    assert_eq!(plain(source, &calm()), "calm");
    assert_eq!(plain(source, &fight()), "F");
    let source = "{if hp% < 30}low{else if fight}F{else}ok{end}";
    assert_eq!(plain(source, &calm()), "ok");
    assert_eq!(plain(source, &fight()), "low");
    assert_eq!(plain("{if not fight}x{end}", &calm()), "x");
}

#[test]
fn and_binds_before_xor_and_xor_before_or() {
    let script = ok("{if hp or mana xor move and gold}x{end}");
    let Unit::If { arms, .. } = &script.units[0] else {
        panic!("{script:?}");
    };
    let has = |n: &str| Test::Has { e: Expr::name(n) };
    assert_eq!(
        arms[0].test,
        Test::Or {
            l: vec![
                has("hp"),
                Test::Xor {
                    l: vec![
                        has("mana"),
                        Test::And {
                            l: vec![has("move"), has("gold")]
                        }
                    ]
                }
            ]
        }
    );
    assert_eq!(
        round_trip("{if hp and (mana or move)}x{end}"),
        "{if hp and (mana or move)}x{end}"
    );
}

#[test]
fn xor_holds_when_exactly_one_does() {
    let flag = |v: Given, name: &str| v.has(name, Value::Flag);
    let source = "{if wizi xor incog xor fight}one{else}no{end}";
    assert_eq!(plain(source, &calm()), "no");
    assert_eq!(plain(source, &flag(calm(), "wizi")), "one");
    let two = flag(flag(calm(), "wizi"), "incog");
    assert_eq!(plain(source, &two), "no");
    assert_eq!(plain(source, &flag(two, "fight")), "no");
}

#[test]
fn a_test_compares_numbers_as_numbers_and_words_as_words() {
    let v = fight();
    let holds = |test: &str| plain(&format!("{{if {test}}}y{{else}}n{{end}}"), &v) == "y";
    assert!(holds("hp < 200"));
    assert!(holds("hp% <= 20"));
    assert!(!holds("hp% < 20"));
    assert!(holds("gold >= 12345"));
    assert!(holds("maxhp - hp > 700"));
    assert!(holds("(maxhp - hp) / 9 is 80"));
    assert!(holds("pos is \"STANDING\""));
    assert!(holds("opponent has \"guard\""));
    assert!(holds("missing has \"armor\""));
    assert!(!holds("missing has \"bless\""));
    assert!(holds("missing = 2"));
    // A word has no place before or after a number.
    assert!(!holds("name < 5"));
    assert!(!holds("name > 5"));
    // Nothing is not the same as something, and never less or more.
    assert!(holds("target is not \"Quenby\""));
    assert!(!holds("target is \"Quenby\""));
    assert!(!holds("target < 5"));
    assert!(!holds("target >= 0"));
}

#[test]
fn a_change_of_nothing_and_a_flag_that_is_off_have_no_value() {
    let source = "{if hp_change}{hp_change}{else}same{end}";
    let with = |n: i64| plain(source, &calm().has("hp_change", Value::Change(n)));
    assert_eq!(with(0), "same");
    assert_eq!(with(-12), "-12");
    assert_eq!(with(7), "+7");
}

#[test]
fn a_value_the_game_hides_shows_a_dim_mark() {
    let v = calm().with("hp", Resolved::Hidden);
    assert_eq!(plain("{hp} {hp of-max} {hp%}", &v), "? ?/? ?%");
    assert_eq!(plain("{hp bar 5}", &v), "·····");
    assert_eq!(plain("{if hp}y{else}n{end}", &v), "y");
    assert_eq!(plain("{if hp < 5}y{else}n{end}", &v), "n");
}

#[test]
fn flip_fills_a_bar_as_the_number_goes_down() {
    let tnl = |cur| {
        calm().has(
            "tnl",
            Value::Gauge {
                cur,
                max: Some(1000),
                pct: None,
            },
        )
    };
    assert_eq!(plain("{tnl bar 10}", &tnl(900)), "█████████░");
    assert_eq!(plain("{tnl bar 10 flip}", &tnl(900)), "█░░░░░░░░░");
    assert_eq!(plain("{tnl bar 10 flip}", &tnl(100)), "█████████░");
    // After an experience loss more is left than the level takes.
    assert_eq!(plain("{tnl bar 10 flip}", &tnl(1200)), "░░░░░░░░░░");
    assert_eq!(
        plain("{tnl flip} {tnl of-max flip} {tnl% flip}", &tnl(700)),
        "300 300/1000 30%"
    );
    let v = calm()
        .has("opponent_hp", Value::Pct(25))
        .has("gold", Value::Num(7));
    assert_eq!(plain("{opponent_hp bar 4 flip}", &v), "███░");
    // The color follows what the bar shows.
    assert_eq!(
        ansi("{tnl bar 10 flip by-fullness}", &tnl(100)),
        ansi("{tnl bar 10 by-fullness}", &tnl(900))
    );
    // A number with no most has nothing to flip.
    assert_eq!(plain("{gold flip}", &v), "7");
    round_trip("{tnl bar 10 flip}");
}

#[test]
fn or_draws_words_in_place_of_nothing() {
    assert_eq!(plain("{target or \"nobody\"}", &calm()), "nobody");
    assert_eq!(plain("{name or \"nobody\"}", &calm()), "Brightmoon");
    assert_eq!(plain("{target or \"none\" pad 6}|", &calm()), "none  |");
}

#[test]
fn math_takes_both_sides_or_shows_nothing() {
    let v = calm();
    assert_eq!(plain("{maxhp - hp} hurt", &v), "50 hurt");
    assert_eq!(plain("{hp * 100 / maxhp}", &v), "94");
    assert_eq!(plain("{hp - (mana - 100)}", &v), "550");
    assert_eq!(plain("{hp / 0}|{target + 1}|", &v), "||");
}

#[test]
fn a_name_keeps_what_follows_its_colon() {
    let v = calm()
        .has("member_hp:1", Value::Pct(78))
        .has("member_hp:Iskra", Value::Pct(45))
        .has("aff:giant_strength", Value::Ticks(12));
    let source = "{member_hp:1} {member_hp:Iskra bar 10} {aff:giant_strength}";
    assert_eq!(plain(source, &v), "78% █████░░░░░ 12");
    round_trip(source);
    let p = problem("{member_hp}");
    assert!(p.msg.contains("such as member_hp:1"), "{p:?}");
}

#[test]
fn a_block_of_yours_draws_with_what_you_give_it() {
    let source = "block tag(x, word) = {if x}[{x} {word}] {end}\n\
                  block vital(v) = {v} {v bar 5}\n\
                  {gold tag \"gold\"}{target tag \"T\"}{hp vital}|{hp% vital}";
    assert_eq!(plain(source, &calm()), "[12345 gold] 850 █████|94% █████");
    round_trip(source);
}

#[test]
fn a_block_takes_the_look_it_is_used_with() {
    let source = "block tag(x) = [{x bold}{\"!\" blue}]\n{gold tag red}";
    assert_eq!(
        ansi(source, &calm()),
        "\x1b[31m[\x1b[1m12345\x1b[22;34m!\x1b[31m]\x1b[0m"
    );
}

#[test]
fn a_rule_of_yours_stands_for_its_test() {
    let source = "rule hurt = hp% < 30 or mana% < 10\n{if hurt}!{else}.{end}";
    assert_eq!(plain(source, &calm()), ".");
    assert_eq!(plain(source, &fight()), "!");
    assert_eq!(
        plain("rule a = fight\nrule b = not a\n{if b}y{end}", &calm()),
        "y"
    );
}

#[test]
fn a_block_sees_only_the_names_above_it() {
    let p = problem("block a = {b}\nblock b = x\n{a}");
    assert_eq!((p.at, p.len), (11, 1), "{p:?}");
    let p = problem("block a(x) = {x a}\n{hp a}");
    assert!(p.msg.contains("know the word a"), "{p:?}");
}

#[test]
fn a_color_stays_on_its_own_piece() {
    let v = calm();
    assert_eq!(
        ansi("{hp red bold} {mana}", &v),
        "\x1b[1;31m850\x1b[22;39m 400\x1b[0m"
    );
    assert_eq!(
        ansi("{\"hp\" #d75f5f on blue}", &v),
        "\x1b[38;2;215;95;95;44mhp\x1b[0m"
    );
    assert_eq!(ansi("{hp by-fullness}", &v), "\x1b[32m850\x1b[0m");
    assert_eq!(
        ansi("{\"hp\" by-fullness hp}", &fight()),
        "\x1b[31mhp\x1b[0m"
    );
    // A value with no share picks no color.
    assert_eq!(ansi("{gold by-fullness}", &v), "12345\x1b[0m");
}

#[test]
fn the_colors_of_the_game_show_only_when_you_ask() {
    let level = || Value::Level {
        word: "Wizi".to_string(),
        level: 60,
    };
    let v = calm()
        .has("wizi", level())
        .has("raw", Value::Styled("\x1b[31mhp\x1b[0m ok".to_string()));
    assert_eq!(ansi("{wizi game}", &v), "(Wizi 60)\x1b[0m");
    assert_eq!(ansi("{wizi game red}", &v), "\x1b[31m(Wizi 60)\x1b[0m");
    assert_eq!(
        ansi("{wizi game game-color}", &v),
        "\x1b[38;2;88;88;88m(Wizi 60)\x1b[0m"
    );
    assert_eq!(ansi("{raw}", &v), "hp ok\x1b[0m");
    assert_eq!(ansi("{raw blue}", &v), "\x1b[34mhp ok\x1b[0m");
    assert!(ansi("{raw game-color}", &v).starts_with("\x1b[31mhp"));
}

#[test]
fn a_line_with_only_a_test_or_a_note_adds_no_line() {
    let source = "{# mine}\n{if fight}\n  {opponent}\n{end}\n{hp}\n{mana}";
    assert_eq!(plain(source, &calm()), "850\n400");
    assert_eq!(plain(source, &fight()), "a Blackwatch Guard\n180\n400");
    assert_eq!(round_trip(source), source);
}

#[test]
fn the_indent_under_an_if_is_not_in_the_prompt() {
    let source = "{if hp}\n  {if mana}\n    deep\n  {end}\n   one more\n{end}\n  kept";
    assert_eq!(plain(source, &calm()), "deep\n one more\n  kept");
    assert_eq!(round_trip(source), source);
}

#[test]
fn a_backslash_joins_two_lines() {
    assert_eq!(plain("a \\\n   b", &calm()), "a b");
    assert_eq!(plain("a\\b", &calm()), "a\\b");
}

#[test]
fn a_right_edge_and_a_line_break_have_words() {
    let script = ok("a{right}b\nc");
    assert!(script.pushes_right());
    assert_eq!(script.breaks(), 1);
    let script = ok("block two = a{new-line}b\n{if hp}{two}{two}{else}{two}{end}");
    assert_eq!(script.breaks(), 2);
    assert_eq!(plain("a{if hp}{new-line}b{end}", &calm()), "a\nb");
    round_trip("a{if hp}{new-line}b{end}c");
}

#[test]
fn a_problem_says_where_it_is_and_what_to_do() {
    for (source, says, at, len) in [
        (
            "{opponet}",
            "no value named opponet. Did you mean opponent?",
            1,
            7,
        ),
        (
            "a {hp bra 10}",
            "know the word bra. Did you mean bar?",
            6,
            3,
        ),
        ("{end}", "no if before it", 0, 5),
        ("{if tank}x", "no {end}", 0, 9),
        ("{else}x", "no if before it", 0, 6),
        ("{\"abc}", "has no }", 0, 6),
        ("{hp", "has no }", 0, 3),
        ("{if hp and}x{end}", "missing here", 10, 1),
        ("{if hp mana}x{end}", "can't use mana here", 7, 4),
        ("{hp on}", "Write a color after on", 4, 2),
        ("{pad 3}", "no value named pad", 1, 3),
        ("{hp pad}", "needs a number", 4, 3),
        ("{hp bar 99}", "from 1 to 80", 8, 2),
        ("{hp #12}", "six digits", 4, 3),
        ("{}", "Write a value", 0, 2),
        ("{aff}", "such as aff:armor", 1, 3),
        ("{hp-5}", "space on each side of the minus", 1, 4),
        ("block hp = x\n", "already in use", 6, 2),
        ("block red = x\n", "already in use", 6, 3),
        ("block a(if) = x\n", "input can't be named if", 6, 1),
        // The page counts a character outside the first plane as two.
        ("\u{1f409} {nope}", "no value named nope", 4, 4),
    ] {
        let p = problem(source);
        assert!(p.msg.contains(says), "{source}: {p:?}");
        assert_eq!((p.at, p.len), (at, len), "{source}: {p:?}");
    }
}

#[test]
fn what_it_writes_reads_back_the_same() {
    for source in [
        "",
        " ",
        "\n",
        "\n\n",
        "a\n",
        "ends with \\",
        "ends with \\{\"\"}\nnext",
        "{\"quote \\\" and \\\\ in\" red}",
        "{\"\" red}",
        "block x = y",
        "{\"block\"} x = y",
        "rule a = hp\n\n{new-line}x",
        "rule a = hp\n\n{new-line}{if a}x{new-line}{end}y",
        "rule a = hp\n\n{new-line}\ny",
        "rule a = hp\n\n{\"  \"}",
        "block a = x\n\n{\" \"}\n{a}",
        "rule a = hp\n{# about b}\nblock b = x{\"\\\\\"}\n{# mine}\n{b}",
        "{# one}\n{# two}\nx",
        "x {# in a line} y",
        "{# only}{\"\"}\nx",
        "{hp bar 10 ticks red on #001122 bold underline curly blue} {hp spark 8} {hp inset 12 numbers gold by-tenths}",
        "{hp% rounded no-sign by-game}{mana by-fullness hp}{move on by-fullness}",
        "{if not (hp and mana) or not wizi}a{else if hp has \"5\"}b{else}{end}",
        "{if ((hp))}x{end}{if (hp + 5) * 2 > mana - (move - 1)}x{end}",
        "{aff:sanctuary}{gmcp:Char.Vitals.hp}{gmcp:Group.members[0].name}{queue:bugs}",
        "{if hp}\n  a\n{else}\n  {# why}\n  b\n{end}",
        "{if hp}\n  a\n  {# last}\n{end}\nc",
        "{right on blue}{time seconds}",
    ] {
        round_trip(source);
    }
}

#[test]
fn a_long_line_wraps_and_reads_back() {
    let source = "{if hp}[{hp by-fullness bold}/{maxhp #8a8a8a}] {end}".repeat(5);
    let text = round_trip(&source);
    assert!(text.contains("\\\n"), "{text}");
    assert!(text.lines().all(|l| l.chars().count() < 90), "{text}");
}

#[test]
fn a_script_as_json_reads_back_the_same() {
    let source = "rule low = hp% < 30\nblock v(x) = {x bar 10 slats}\n{# hi}\n\
                  {if low}{hp v red underline curly #112233}{else}{\"ok\" dim}{end}{right}\n{time}";
    let script = ok(source);
    let json = serde_json::to_string(&script).expect("json");
    assert_eq!(serde_json::from_str::<Script>(&json).expect("back"), script);
}

#[test]
fn a_script_never_goes_deeper_than_the_stack_holds() {
    let deep = |open: &str, mid: &str, close: &str| {
        format!("{}{mid}{}", open.repeat(5000), close.repeat(5000))
    };
    problem(&deep("{if hp}", "x", "{end}"));
    problem(&format!("{{if {}}}x{{end}}", deep("(", "hp", ")")));
    problem(&format!("{{if {}hp}}x{{end}}", "not ".repeat(5000)));
    problem(&format!("{{{}hp}}", "hp + ".repeat(5000)));
    // Parts that double each other stop at a bound.
    let mut source = String::from("block a0 = xxxxxxxx{hp}\n");
    for i in 1..31 {
        source.extend([format!("block a{i} = {{a{0}}}{{a{0}}}\n", i - 1)]);
    }
    source.push_str("{a30}");
    assert!(plain(&source, &calm()).len() < 1_000_000);
}

#[test]
fn each_row_says_whether_it_reads_what_you_ask_for() {
    let rows = |source: &str, values: &Given| {
        let options = RenderOptions::default();
        let fight = |field: &FieldRef| matches!(field.name.as_str(), "fight" | "opponent");
        render_script_reading(&ok(source), values, options, &fight).1
    };
    let source = "block foe = {opponent}\n{if fight}\n  {foe}\n{end}\n{hp}\n{if fight or hp}x{end}";
    assert_eq!(rows(source, &fight()), [true, false, true]);
    assert_eq!(rows(source, &calm()), [false, true]);
}

#[test]
fn a_piece_on_screen_names_the_unit_that_drew_it() {
    let source = "block two(x) = {x}{x}\na{if fight}b{hp}{else}{hp two}c{end}{mana}";
    let spans = |values: &Given| -> Vec<usize> {
        render_script(&ok(source), values, RenderOptions::default())
            .spans
            .iter()
            .map(|span| span.piece)
            .collect()
    };
    // a, the if, b, hp, hp two, c, mana.
    assert_eq!(spans(&calm()), [0, 4, 4, 5, 6]);
    assert_eq!(spans(&fight()), [0, 2, 3, 6]);
}

#[test]
fn it_names_every_field_it_reads() {
    let source = "rule low = hp% < 30 and tank_hp\nblock v(x) = {x} {mana by-fullness move}\n\
                  {if low}{gold v}{end}{aff:armor or \"none\"}";
    let reads: Vec<String> = ok(source).reads().iter().map(FieldRef::to_string).collect();
    assert_eq!(
        reads,
        ["aff:armor", "gold", "hp", "mana", "move", "tank_hp"]
    );
}

#[test]
fn any_text_reads_or_gives_a_problem() {
    const WORDS: &[&str] = &[
        "{",
        "}",
        "{{",
        "}}",
        "{if ",
        "{if hp}",
        "{else}",
        "{else if mana}",
        "{end}",
        "{right}",
        "{new-line}",
        "{# n}",
        "\"",
        "\\",
        "\\\n",
        "\n",
        "  ",
        " ",
        "hp",
        "hp%",
        "{hp}",
        "{mana ",
        " bar 5",
        " red",
        " on ",
        " by-fullness",
        " or \"x\"",
        "block p(x) = ",
        "rule r = ",
        "{x p}",
        "{r}",
        " p",
        " and ",
        " xor ",
        " not ",
        "(",
        ")",
        " < ",
        " is ",
        "5",
        "-",
        "#",
        "#aabbcc",
        ":",
        "aff:",
        "[",
        "]",
        "\u{1f409}",
        "é",
        "\r\n",
        "=",
        "{\"a b\" bold}",
    ];
    let mut seed: u32 = 0xbeef;
    let mut next = |n: usize| {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as usize % n
    };
    let runs = std::env::var("PROMPT_RUNS").map_or(2000, |n| n.parse().expect("a number"));
    let values = calm();
    let mut good = 0;
    for _ in 0..runs {
        let mut source = String::new();
        for _ in 0..=next(9) {
            source.push_str(WORDS[next(WORDS.len())]);
        }
        match read(&source, &|_| true) {
            Err(p) => {
                let len = source.encode_utf16().count();
                assert!(p.at <= len && p.len > 0, "{source:?}: {p:?}");
            }
            Ok(script) => {
                good += 1;
                let text = write(&script);
                let again = read(&text, &|_| true)
                    .unwrap_or_else(|p| panic!("{source:?}\n=> {text:?}\n{p:?}"));
                let draw = |s: &Script| render_script(s, &values, RenderOptions::default()).ansi;
                assert_eq!(draw(&again), draw(&script), "{source:?}\n=> {text:?}");
                assert_eq!(write(&again), text, "{source:?}");
            }
        }
    }
    assert!(good > runs / 20, "only {good} of {runs} read");
}

/// `source` as the page gets it.
fn paged(source: &str, values: &Given) -> String {
    let options = RenderOptions {
        page: true,
        ..RenderOptions::default()
    };
    render_script(&ok(source), values, options).ansi
}

/// The look no terminal has that each of the codes in `ansi` starts, as its
/// parameters, with an empty one where it ends.
fn looks(ansi: &str) -> Vec<&str> {
    ansi.split("\x1b[7717")
        .skip(1)
        .map(|rest| rest.split('m').next().unwrap_or_default())
        .collect()
}

#[test]
fn the_new_looks_read_and_write_back() {
    for source in [
        "{\"HP\" red bold reverse glow}",
        "{\"HP\" red glow strong}",
        "{hp inset 12 by-fullness flash}",
        "{\" RIDING \" plain bold tint}",
        "{weather blue tint}",
        "{\"    ON YOU     \" cyan bold pill}",
        "{mana inset 12 blue to purple}",
        "{mana inset 12 #9abbf8 to #dda9d8}",
        "{hp #d75f5f to gold on #202020 to #404040 pill glow strong flash}",
    ] {
        assert_eq!(round_trip(source), source);
    }
    assert_eq!(
        problem("{hp tint pill}").msg,
        "Use only one of reverse, tint and pill."
    );
    assert_eq!(
        problem("{hp blue to 5}").msg,
        "Write a color after to, such as gold or #ffcc00."
    );
}

#[test]
fn a_color_is_a_name_or_a_hex_wherever_it_goes() {
    for ink in ["red", "orange", "#d75f5f"] {
        for look in [
            format!("{{hp {ink}}}"),
            format!("{{hp on {ink}}}"),
            format!("{{hp {ink} to {ink}}}"),
            format!("{{hp red on {ink} to {ink}}}"),
            format!("{{hp underline {ink}}}"),
            format!("{{hp underline curly {ink}}}"),
            format!("{{hp inset 12 numbers {ink}}}"),
            format!("{{\"text\" {ink} on {ink}}}"),
        ] {
            assert_eq!(round_trip(&look), look);
        }
    }
    // The short form reads too.
    assert_eq!(
        round_trip("{hp #f0a to #1b2 on #000}"),
        "{hp #ff00aa to #11bb22 on #000000}"
    );
}

#[test]
fn a_block_with_the_name_of_a_new_look_stays_yours() {
    let source = "block glow(v) = {v red}\nblock to(v) = {v blue}\n\n{hp glow} {mana to}";
    assert_eq!(round_trip(source), source);
    assert_eq!(looks(&paged(source, &calm())), Vec::<String>::new());
    assert!(ansi(source, &calm()).contains("\x1b[31m"));
}

#[test]
fn a_look_no_terminal_has_rides_to_the_page_alone() {
    for source in [
        "{hp inset 12 red to blue glow flash}",
        "{\"HP\" red tint}",
        "{hp bar 10 ticks green to #ff0000}",
    ] {
        assert!(!looks(&paged(source, &calm())).is_empty(), "{source}");
        assert!(looks(&ansi(source, &calm())).is_empty(), "{source}");
    }
    // Round ends are reverse in the text.
    assert_eq!(
        ansi("{\"HP\" red pill}", &calm()),
        ansi("{\"HP\" red reverse}", &calm())
    );
    // A prompt with none of them sends the page what the text gets.
    let source = "{hp inset 12 by-fullness} {\"a\" red reverse} {mana bar 10}";
    assert_eq!(paged(source, &calm()), ansi(source, &calm()));
}

/// The page reads these codes in `cellFx.test.ts`.
#[test]
fn the_codes_the_page_reads_are_the_codes_the_engine_sends() {
    let now: Vec<serde_json::Value> = [
        "{\"HP\" red bold glow}x",
        "{hp inset 12 green to blue glow strong flash}",
        "{terrain #ffaa00 tint}",
        "{\" ON \" cyan pill}{\" ON \" cyan pill}",
        "{\"abc\" on #000000 to #ffffff}",
    ]
    .iter()
    .map(|source| serde_json::json!({ "script": source, "ansi": paged(source, &calm()) }))
    .collect();
    let shared: Vec<serde_json::Value> =
        serde_json::from_str(include_str!("../../../../fixtures/prompt/looks.json"))
            .expect("the shared codes");
    assert_eq!(
        shared,
        now,
        "put this in fixtures/prompt/looks.json\n{}",
        serde_json::to_string_pretty(&now).expect("json")
    );
}

#[test]
fn a_look_ends_with_its_piece_and_the_empty_part_of_a_bar_does_not_glow() {
    let drawn = paged("a{\"HP\" red glow}b", &calm());
    assert_eq!(looks(&drawn).len(), 2);
    assert!(looks(&drawn)[0].starts_with(":1:"));
    assert_eq!(looks(&drawn)[1], "");
    let drawn = paged("{hp% bar 10 red to blue glow strong}", &fight());
    let lit: Vec<bool> = looks(&drawn)
        .iter()
        .map(|look| look.starts_with(":3:"))
        .collect();
    assert_eq!(lit, [true, false, true], "{drawn:?}");
    assert!(looks(&drawn)[0].contains("7718:1:4"));
    assert!(looks(&drawn)[1].starts_with(":0:") && !looks(&drawn)[1].contains("7718"));
}

#[test]
fn a_flash_tells_one_value_from_the_next() {
    let source = "{hp inset 12 flash} {hp flash}";
    let hurt = calm().has("hp", gauge(1, 900));
    let (before, after) = (paged(source, &calm()), paged(source, &hurt));
    let values = |ansi: &str| -> Vec<(String, String)> {
        looks(ansi)
            .iter()
            .filter(|look| !look.is_empty())
            .map(|look| {
                let part: Vec<&str> = look.split([':', ';']).collect();
                (part[2].to_string(), part[3].to_string())
            })
            .collect()
    };
    assert_eq!(values(&before), values(&paged(source, &calm())));
    for ((id, value), (now_id, now)) in values(&before).iter().zip(values(&after)) {
        assert_eq!(*id, now_id);
        assert_ne!(*value, now);
    }
}

/// The Script view keeps its own list of these words, in `scriptWords.ts`.
/// Its test holds that list to this one.
#[test]
fn the_words_the_editor_knows_are_the_words_of_the_language() {
    let mut functions = words::WITH.to_vec();
    functions.extend(words::PLAIN.iter().map(|(word, _)| *word));
    let now = serde_json::json!({
        "keywords": words::KEYWORDS,
        "functions": functions,
        "colors": words::COLORS.iter().map(|(word, _)| *word).collect::<Vec<_>>(),
        "looks": words::LOOKS.iter().map(|(word, _)| *word).collect::<Vec<_>>(),
        "styles": words::STYLES,
        "formats": words::FORMATS,
        "lines": words::KINDS.iter().map(|(word, _)| *word).collect::<Vec<_>>(),
        "scales": ["by-fullness", "by-tenths", "by-game"],
    });
    let shared: serde_json::Value =
        serde_json::from_str(include_str!("../../../../fixtures/prompt/words.json"))
            .expect("the shared list");
    assert_eq!(
        shared,
        now,
        "put this in fixtures/prompt/words.json\n{}",
        serde_json::to_string_pretty(&now).expect("json")
    );
}

/// The Prompt script topic of HELP.md.
fn help_topic() -> String {
    let help = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../HELP.md"))
        .expect("HELP.md at the repo root");
    let at = help
        .find("### 9.3 Prompt script\n")
        .expect("the prompt script topic");
    help[at..].to_string()
}

/// What sits between backticks in `text`.
fn in_backticks(text: &str) -> Vec<&str> {
    text.split('`').skip(1).step_by(2).collect()
}

#[test]
fn every_script_the_help_shows_reads() {
    let topic = help_topic();
    let mut samples: Vec<&str> = topic
        .split("```")
        .skip(1)
        .step_by(2)
        .map(|block| block.strip_prefix("text\n").expect("a text block"))
        .collect();
    assert_eq!(samples.len(), 4);
    let rows = topic.lines().filter(|line| line.starts_with("| `{"));
    for row in rows {
        samples.extend(in_backticks(row.split('|').nth(1).expect("a script cell")));
    }
    let values: Vec<String> = topic
        .lines()
        .filter(|line| line.starts_with("| `") && !line.starts_with("| `{"))
        .flat_map(|row| in_backticks(row.split('|').nth(1).expect("a value cell")))
        .map(|name| format!("{{{name}}}"))
        .collect();
    samples.extend(values.iter().map(String::as_str));
    assert!(samples.len() > 120, "{samples:?}");
    for source in samples {
        let script = known(source).unwrap_or_else(|p| panic!("{source}: {p:?}"));
        assert!(!script.units.is_empty(), "{source}");
    }
}

#[test]
fn the_help_shows_what_its_blocks_draw() {
    let topic = help_topic();
    let shown: Vec<&str> = topic
        .split("```")
        .skip(1)
        .step_by(2)
        .map(|block| block.strip_prefix("text\n").expect("a text block").trim())
        .collect();
    let at = shown
        .iter()
        .position(|text| text.starts_with("block meter"))
        .expect("the block sample");
    assert_eq!(plain(shown[at], &calm()), shown[at + 1]);

    let spans = in_backticks(&topic);
    let with = |start: &str| {
        *spans
            .iter()
            .find(|span| span.starts_with(start))
            .expect(start)
    };
    let line = format!("{}\n{{line}}", with("block line"));
    assert_eq!(plain(&line, &calm()), "850hp 400m");
    let tag = format!("{}\n{}", with("block tag"), with("{hp tag"));
    assert_eq!(plain(&tag, &calm()), "Health 850");
    assert!(topic.contains("shows Health 850."));
}

#[test]
fn the_help_names_every_value_and_every_word() {
    let topic = help_topic();
    let prose: String = topic.split("```").step_by(2).collect();
    let spans = in_backticks(&prose);
    let mut words: Vec<&str> = spans
        .iter()
        .flat_map(|span| span.split(|c: char| !(c.is_alphanumeric() || c == '_' || c == '-')))
        .collect();
    words.sort_unstable();
    let named = |word: &str| words.binary_search(&word).is_ok();

    // `slot1` to `slot10` stand for the ones between them.
    let missing: Vec<&str> = values::CATALOG
        .iter()
        .map(|entry| entry.name)
        .filter(|name| !name.starts_with("slot") && !named(name))
        .collect();
    assert!(missing.is_empty(), "no word on the values {missing:?}");

    // The other names of a color need no row of their own.
    let same = ["yellow", "magenta", "grey"];
    let functions = words::WITH
        .into_iter()
        .chain(words::PLAIN.iter().map(|(word, _)| *word));
    let missing: Vec<&str> = words::KEYWORDS
        .into_iter()
        .chain(functions)
        .chain(words::COLORS.iter().map(|(word, _)| *word))
        .chain(words::LOOKS.iter().map(|(word, _)| *word))
        .chain(words::STYLES)
        .chain(words::KINDS.iter().map(|(word, _)| *word))
        .chain(["by-fullness", "by-tenths", "by-game"])
        .filter(|word| !same.contains(word) && !word.starts_with("bright-") && !named(word))
        .collect();
    assert!(missing.is_empty(), "no word on {missing:?}");
}
