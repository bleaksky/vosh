//! A design in the old codes and the script it converts to draw the same
//! cells, whatever the game sends.

mod common;

use common::{capture, client, feed, lament_capture, packet, FIXTURES};
use serde_json::json;
use vosh_prompt::card::presets::{aabahran, Preset};
use vosh_prompt::config::RETIRED_DEFAULTS;
use vosh_prompt::render::{render_script, Color, SgrState};
use vosh_prompt::script::{convert, read, write, Script};
use vosh_prompt::testkit::designs::{DETAILED, JAMES};
use vosh_prompt::testkit::now;
use vosh_prompt::values::overrides::{Overridden, Overrides};
use vosh_prompt::values::Samples;
use vosh_prompt::{render, RenderOptions, Template, Values, Vars};
use vosh_prompt::{DEFAULT_DESIGN, DEFAULT_VITALS_TEXT};

/// Codes the designs above leave out: looks that flow through conditions,
/// each format, and text no code reads.
const ODD: &[&str] = &[
    "%c_red%hp %mana%c_default %move",
    "%c_red%{if:fight}%c_blue%{end}%hp",
    "%{if:fight}%c_red%{end}%{if:group_size}%s_bold%{end}[%hp] %mana",
    "%{if:fight}a%{end}%{ifnot:fight}b%{end}",
    "%{ifnot:fight}%c_gray%{end}%hp%{ifnot:fight}%c_reset%{end}%mana",
    "%{if:fight}%{if:fight}x%{end}%{ifnot:fight}never%{end}%{end}",
    "%c_hp%s_underline%hp%s_off %mana%c_default",
    "%s_dim%hp_change%c_red%hp_change%s_off %mana_change",
    "%{hp:bar:10:smooth} %{mana:bar:8:inset} %{move:bar:5:line} %{hp:bar:6:classic}",
    "%{hp:bar:10:ticks} %{hp:bar:10:dashes} %{hp:bar:10:shade} %{hp:bar:10:game}",
    "%{hp:bar:10:dots:#112233}%{hp:bar:10:red}%{hp:spark:8}",
    "%{bg:blue}%hp%{bg:default} %{c:208}%mana %{c:9}%move%c_reset",
    "%{ul:red}%s_curly%hp%s_off%{hp:pct}%%%{hp:pct:game}%%",
    "%hp%%%c_red%%%{tank_hp:game}%{if:tank_hp}%tank_hp%%%{end} %{opponent_hp:game}",
    "%{wizi:game}%{incog:game}%{raw}%raw%{pos:word}%{pos:game}%pos",
    "%{time:hms}%{time:hm}%{date:md}%time%date%{date:hm}%{time:md}",
    "%{missing:names}%{missing:count}%missing%{hp:short}%{gold:k}%{name:trunc:3}",
    "100% of %{hp:nonsense} %{ %} {braces} \"quotes\" \\ %{gmcp:Char.Vitals.hp}",
    "line one %hp\nline two%nl%nl%{right}%mana",
    "%{if:hp}%{right}%{bg:red} x%{end}\n",
    "block x = y\nrule z\n",
    "%{aff:sanctuary} %{aff:armor} %{if:aff:bless}blessed%{end}",
    "%{end}%hp%{if:mana}%mana",
];

/// Every state a design is drawn in.
fn moments() -> Vec<(String, Vars, Overrides)> {
    let mut out = Vec::new();
    let over = |v: serde_json::Value, lament: bool| -> Overrides {
        serde_json::from_value(json!({"values": v, "lament": lament})).expect("overrides")
    };
    let none = || over(json!({}), false);
    let base = || {
        let mut vars = Vars::new(true);
        for file in ["char-vitals.gmcp", "char-state.gmcp", "char-affects.gmcp"] {
            feed(&mut vars, file);
        }
        vars
    };
    out.push(("nothing".into(), Vars::new(true), none()));
    out.push(("another game".into(), Vars::new(false), none()));
    out.push(("base".into(), base(), none()));
    for (file, _) in FIXTURES {
        let mut vars = base();
        feed(&mut vars, file);
        out.push(((*file).to_string(), vars, none()));
    }
    let mut all = base();
    for (file, _) in FIXTURES {
        feed(&mut all, file);
    }
    out.push(("all".into(), all, none()));
    let mut lament = Vars::new(true);
    lament_capture(&mut lament);
    out.push(("lament capture".into(), lament, none()));
    out.push(("lament".into(), base(), over(json!({}), true)));
    for hp in [0, 1, 180, 270, 450, 600, 899, 900, 1200] {
        out.push((format!("hp {hp}"), base(), over(json!({ "hp": hp }), false)));
    }
    let fight = json!({
        "fight": true, "opponent": "Blackwatch Guard", "opponent_hp": 15,
        "opponent_cond": "awful", "tank": "Brightmoon", "tank_hp": 45,
        "group_size": 3, "hp_change": -40, "mana_change": 12,
    });
    out.push(("fight".into(), base(), over(fight, false)));
    let prefix = json!({"wizi": 60, "incog": 58, "gold": 1_234_567, "lang": "common"});
    out.push(("prefix".into(), base(), over(prefix, false)));
    let mut text = base();
    capture(&mut text, &[("hp", "12"), ("mana", "")]);
    packet(&mut text, "Char.Vitals", json!({"hp": 5}));
    out.push(("no max".into(), text, none()));
    out
}

/// What shows that a code drew as written: a color by a value, or the
/// percent of one.
const AS_WRITTEN: [&str; 6] = ["%c_", "%{c:", "%{bg:", "%{ul:", ":pct", "%pct_"];

type Cell = (char, SgrState);

/// A color of the 256 palette as the RGB both renderers draw it in. The
/// first sixteen are the theme's.
fn rgb(color: Color) -> Color {
    let Color::Index(n) = color else { return color };
    match n {
        0..=15 => Color::Ansi(n),
        16..=231 => {
            let level = |n: u8| if n == 0 { 0 } else { 55 + n * 40 };
            let n = n - 16;
            Color::Rgb(level(n / 36), level(n / 6 % 6), level(n % 6))
        }
        _ => {
            let gray = 8 + (n - 232) * 10;
            Color::Rgb(gray, gray, gray)
        }
    }
}

/// Take out each percent sign with no number before it. A sign goes with its
/// value now, so it is dim with one the game hides and gone with one that
/// has nothing to show.
fn lone_signs(row: &mut Vec<Cell>) {
    let mut last = ' ';
    row.retain(|(c, _)| {
        let lone = *c == '%' && !last.is_ascii_digit() && last != '%';
        last = *c;
        !lone
    });
}

/// The rows of a drawing as cells. A space shows no ink of its own, so its
/// colors that do not show are left out.
fn cells(ansi: &str) -> Vec<Vec<Cell>> {
    let mut rows = vec![Vec::new()];
    let mut state = SgrState::default();
    let mut chars = ansi.chars();
    while let Some(c) = chars.next() {
        match c {
            '\x1b' => {
                let params: String = chars.by_ref().skip(1).take_while(|c| *c != 'm').collect();
                state.apply(&params);
            }
            '\r' => {}
            '\n' => rows.push(Vec::new()),
            c => {
                let mut look = state;
                look.fg = rgb(look.fg);
                look.bg = rgb(look.bg);
                look.underline_color = rgb(look.underline_color);
                // A line under a space takes the text color with none of its own.
                let line = look.underline.is_some()
                    && look.underline_color == SgrState::default().underline_color;
                if c == ' ' && !look.inverse && !look.strike && !line {
                    look.fg = SgrState::default().fg;
                    look.dim = false;
                }
                if c == ' ' {
                    look.bold = false;
                    look.italic = false;
                    look.blink = false;
                }
                // A dim that a change of a vital leaves out, on the gray mark of
                // one the game hides.
                if c == '?' && look.fg == Color::Ansi(8) {
                    look.dim = false;
                }
                if look.underline.is_none() {
                    look.underline_color = SgrState::default().underline_color;
                }
                rows.last_mut().expect("a row").push((c, look));
            }
        }
    }
    rows
}

fn show(rows: &[Vec<Cell>]) -> String {
    rows.iter()
        .map(|row| {
            let mut line = String::new();
            let mut last = SgrState::default();
            for (c, look) in row {
                if *look != last {
                    let codes = last.transition(look).replace('\x1b', "");
                    line.extend(["⟨", &codes, "⟩"]);
                    last = *look;
                }
                line.push(*c);
            }
            line + "\n"
        })
        .collect()
}

/// Where the two drawings differ, or None.
fn differ(
    template: &Template,
    script: &Script,
    values: &dyn Values,
    leaks: bool,
) -> Option<String> {
    for cols in [None, Some(100)] {
        let options = RenderOptions {
            cols,
            ..RenderOptions::default()
        };
        let drawn = render(template, values, options);
        // A value with no share printed the code. A script draws no color
        // for it, and no percent.
        if AS_WRITTEN.iter().any(|code| drawn.plain.contains(code)) {
            continue;
        }
        let mut old = cells(&drawn.ansi);
        let mut new = cells(&render_script(script, values, options).ansi);
        let cells_drawn = |rows: &[Vec<Cell>]| rows.iter().map(Vec::len).sum::<usize>();
        let drew = cells_drawn(&old);
        for rows in [&mut old, &mut new] {
            rows.iter_mut().for_each(lone_signs);
        }
        // The right side sits further left by the signs the old one drew.
        if cols.is_some() && cells_drawn(&old) < drew {
            continue;
        }
        // The bold of the game's yellow went on past the value it colors.
        if leaks {
            for (_, look) in old.iter_mut().chain(&mut new).flatten() {
                look.bold = false;
            }
        }
        if old != new {
            return Some(format!("old:\n{}new:\n{}", show(&old), show(&new)));
        }
    }
    None
}

fn check(name: &str, design: &str) -> Vec<String> {
    let template = Template::parse(design);
    let script = convert(&template);
    let text = write(&script);
    let again = read(&text, &|_| true).unwrap_or_else(|p| panic!("{name}\n{text}\n{p:?}"));
    assert_eq!(again, script, "{name} reads back another way\n{text}");
    let mut out = Vec::new();
    let mut note = |moment: &str, values: &dyn Values| {
        if let Some(d) = differ(&template, &script, values, design.contains(":game}")) {
            out.push(format!("== {name}, {moment}\n{text}\n{d}"));
        }
    };
    note("samples", &Samples { now: now() });
    let client = client();
    for (moment, vars, over) in moments() {
        let live = vars.resolver(&client);
        note(&moment, &Overridden::new(&live, &over, now()));
    }
    out
}

fn designs() -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = vec![
        ("default".into(), DEFAULT_DESIGN.into()),
        ("vitals text".into(), DEFAULT_VITALS_TEXT.into()),
        ("james".into(), JAMES.into()),
        ("detailed".into(), DETAILED.into()),
        ("at a glance".into(), RETIRED_DEFAULTS[0].into()),
        ("at a glance, first".into(), RETIRED_DEFAULTS[1].into()),
    ];
    let presets = aabahran(None);
    out.extend(
        presets
            .into_iter()
            .map(|Preset { id, template, .. }| (id.to_string(), template)),
    );
    out
}

#[test]
fn the_designs_vosh_ships_draw_the_same() {
    let bad: Vec<String> = designs()
        .iter()
        .flat_map(|(name, design)| check(name, design))
        .collect();
    assert!(
        bad.is_empty(),
        "{} differ\n{}",
        bad.len(),
        bad[..bad.len().min(6)].join("\n")
    );
}

#[test]
fn a_look_that_flows_and_odd_codes_draw_the_same() {
    let bad: Vec<String> = ODD
        .iter()
        .flat_map(|design| check(design, design).into_iter().take(1))
        .collect();
    assert!(bad.is_empty(), "{} differ\n{}", bad.len(), bad.join("\n"));
}

/// The parts the random designs are made of.
const PIECES: &[&str] = &[
    "%hp",
    "%{hp:pct}%%",
    "%{maxhp}",
    "%{if:maxhp}%hp/%{maxhp}%{end}",
    "%mana",
    "%move",
    "%{hp:bar:6}",
    "%{mana:bar:5:shade:#445566}",
    "%{tank_hp:bar:4:line}",
    "%{opponent_hp:pct}%%",
    "%opponent",
    "%tank",
    "%{missing:names}",
    "%exits",
    "%{gold:grouped}",
    "%hp_change",
    "%pos",
    "%lang",
    "%wizi",
    "%{wizi:game}",
    "%{time:hm}",
    " ",
    "  ",
    ".x",
    "-hp ",
    " [",
    "] ",
    "/",
    "%nl",
    "\n",
    "%{right}",
    "%c_red",
    "%c_hp",
    "%c_mana",
    "%{c:245}",
    "%{c:#a0b0c0}",
    "%c_default",
    "%{bg:blue}",
    "%{bg:default}",
    "%s_bold",
    "%s_dim",
    "%s_underline",
    "%s_italic",
    "%s_inverse",
    "%s_off",
    "%c_reset",
    "%{if:fight}",
    "%{ifnot:fight}",
    "%{if:hp}",
    "%{if:maxhp}",
    "%{if:tank}",
    "%{ifnot:tank}",
    "%{if:missing}",
    "%{if:opponent}",
    "%{end}",
    "%{end}",
    "%{end}",
    "%{end}",
];

#[test]
fn designs_made_at_random_draw_the_same() {
    let mut seed: u32 = 0x5eed;
    let mut next = |n: usize| {
        // xorshift, so a failure comes back on every run.
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as usize % n
    };
    let runs = std::env::var("PROMPT_RUNS").map_or(150, |n| n.parse().expect("a number"));
    let mut bad = Vec::new();
    for _ in 0..runs {
        let mut design = String::new();
        for _ in 0..3 + next(22) {
            design.push_str(PIECES[next(PIECES.len())]);
        }
        bad.extend(check(&format!("{design:?}"), &design).into_iter().take(1));
    }
    bad.sort_by_key(String::len);
    assert!(
        bad.is_empty(),
        "{} differ\n{}",
        bad.len(),
        bad[..bad.len().min(8)].join("\n")
    );
}
