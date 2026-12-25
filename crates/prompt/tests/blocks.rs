//! What the Blocks editor draws: each block on its own, the arm of each
//! test that shows, and the moments it can show.

mod common;

use common::{client, feed};
use serde_json::json;
use vosh_prompt::card::blocks::{draw, Blocks, BlocksRequest, Opened};
use vosh_prompt::testkit::{now, shown};
use vosh_prompt::values::overrides::Preview;
use vosh_prompt::{Vars, DEFAULT_DESIGN};

const FIGHT: &str = "{if fight}\n  {tank}: {tank_hp bar 10}\n{else}\n  calm\n{end}\n{hp}hp ";

fn live() -> Vars {
    let mut vars = Vars::new(true);
    feed(&mut vars, "char-vitals.gmcp");
    feed(&mut vars, "char-state.gmcp");
    vars
}

fn blocks(vars: &Vars, source: &str, preview: Preview) -> Blocks {
    let request = BlocksRequest {
        script: Opened::script(source, &|_| true).expect("script").script,
        preview: Some(preview),
        ..BlocksRequest::default()
    };
    draw(&request, &vars.resolver(&client()), now())
}

fn text(ansi: &str) -> String {
    shown(ansi.as_bytes())
}

#[test]
fn each_unit_has_a_block_in_the_order_the_spans_count() {
    let drawn = blocks(&live(), FIGHT, Preview::Fight);
    // The if, its four units and line end, the two of the else, then two.
    let codes: Vec<&str> = drawn.blocks.iter().map(|b| b.code.as_str()).collect();
    assert_eq!(
        codes,
        [
            "{if fight}",
            "{tank}",
            "",
            "{tank_hp bar 10}",
            "",
            "",
            "",
            "{hp}",
            ""
        ]
    );
    assert_eq!(drawn.blocks[0].arm, Some(0));
    for span in &drawn.prompt.spans {
        let block = &drawn.blocks[span.piece];
        assert!(!block.off, "{span:?} shows, so its block does");
    }
    assert_eq!(drawn.text, FIGHT);
}

#[test]
fn a_test_says_which_arm_shows() {
    let vars = live();
    let arm = |source: &str, preview| blocks(&vars, source, preview).blocks[0].arm;
    assert_eq!(arm(FIGHT, Preview::Now), Some(1));
    assert_eq!(arm("{if fight}x{end}", Preview::Now), None);
    let three = "{if hp% < 30}low{else if fight}fight{else}calm{end}";
    assert_eq!(arm(three, Preview::LowHealth), Some(0));
    assert_eq!(arm(three, Preview::Fight), Some(1));
    assert_eq!(arm(three, Preview::Now), Some(2));
}

#[test]
fn a_value_with_nothing_to_show_draws_as_it_does_at_another_moment() {
    let vars = live();
    let one = |source: &str, preview| blocks(&vars, source, preview).blocks.remove(0);
    let opponent = one("{opponent}", Preview::Now);
    assert!(opponent.off);
    assert_eq!(text(&opponent.ansi), "Blackwatch Guard");
    assert!(!one("{opponent}", Preview::Fight).off);
    let wizi = one("{wizi}", Preview::Fight);
    assert!(wizi.off);
    assert_eq!(text(&wizi.ansi), "60");
    assert!(!one("{wizi}", Preview::Building).off);
    // The bank is in no moment, so its sample shows.
    let bank = one("{bank}", Preview::Now);
    assert!(bank.off && !bank.ansi.is_empty(), "{bank:?}");
    // Your own words for no value show at once.
    let none = one("{opponent or \"nobody\"}", Preview::Now);
    assert_eq!((none.off, text(&none.ansi).as_str()), (false, "nobody"));
}

#[test]
fn the_moments_draw_what_their_names_say() {
    let vars = live();
    let plain = |source: &str, preview| blocks(&vars, source, preview).prompt.plain;
    // Low health is in a fight, and you are the tank.
    assert_eq!(
        plain(
            "{hp}/{maxhp} {tank_hp} {if fight}fight{end}",
            Preview::LowHealth
        ),
        "180/900 20% fight"
    );
    // A fight changes your health, so a prompt that shows it does here.
    assert_ne!(plain("{hp_change}", Preview::Fight), "");
    assert_eq!(
        plain("{wizi} {pacify} {queue:apps} {olc}", Preview::Building),
        "60 pacified 3 REdit"
    );
    // After a login only your vitals and what Vosh knows are there.
    assert_eq!(
        plain(
            "{hp}/{maxhp} {pos}{level}{gold}{opponent}{wizi}|{date}",
            Preview::AfterLogin
        ),
        "850/900 |Dec 24".replace("Dec 24", &plain("{date}", Preview::Now))
    );
    assert_eq!(plain("{hp} {tank_hp bar 4}", Preview::Lament), "? ····");
}

#[test]
fn before_the_game_sends_anything_the_samples_draw() {
    let vars = Vars::new(true);
    let now = blocks(
        &vars,
        "{hp}/{maxhp} {fight}{opponent}{wizi}{hp_change}|",
        Preview::Now,
    );
    assert_eq!(now.prompt.plain, "1020/1020 |");
    let fight = blocks(&vars, "{opponent}: {opponent_hp}", Preview::Fight);
    assert_eq!(fight.prompt.plain, "Blackwatch Guard: 60%");
}

#[test]
fn more_units_draw_with_the_blocks_of_the_script() {
    let request: BlocksRequest = serde_json::from_value(json!({
        "script": Opened::script("block tag(x) = <{x}>\n\n{hp}", &|_| true).unwrap().script,
        "draw": [
            {"t": "val", "e": {"k": "name", "n": "mana"}, "fns": [{"n": "block", "name": "tag"}]},
            {"t": "val", "e": {"k": "name", "n": "hp", "pct": true}},
            {"t": "val", "e": {"k": "name", "n": "hp"}, "fns": [{"n": "bar", "width": 4}]},
        ],
    }))
    .expect("request");
    let vars = live();
    let drawn = draw(&request, &vars.resolver(&client()), now()).drawn;
    assert_eq!(text(&drawn[0].ansi), "<760>");
    assert_eq!(text(&drawn[1].ansi), "94%");
    assert_eq!(text(&drawn[2].ansi).chars().count(), 4);
    assert_eq!(drawn[0].code, "{mana tag}");
}

#[test]
fn a_design_opens_as_a_script() {
    let opened = Opened::codes(DEFAULT_DESIGN);
    assert!(opened.text.starts_with("{if fight"), "{}", opened.text);
    let again = Opened::script(&opened.text, &|_| false).expect("reads back");
    assert_eq!(again, opened);
    let problem = Opened::script("{nobody}", &|_| false).unwrap_err();
    assert_eq!((problem.at, problem.len), (1, 6));
    assert!(Opened::script("{nobody}", &|_| true).is_ok());
}

#[test]
fn a_pasted_design_in_the_old_codes_becomes_a_script() {
    let pasted = |source: &str| Opened::pasted(source).map(|opened| opened.text);
    assert_eq!(
        pasted("<%hp/%maxhp> %c_red%mana%nl").as_deref(),
        Some("<{hp of-max}> {mana red}\n")
    );
    assert_eq!(
        pasted("%{hp:bar:10:ticks}"),
        Some("{hp bar 10 ticks}".into())
    );
    for code in ["%pct_hp", "%hp_bar:10:auto", "%{aff:sanctuary}", "%c_red"] {
        assert!(pasted(code).is_some(), "{code}");
    }
    // A brace of its own around a value, as some prompts have.
    let braced = pasted("{%hp}").expect("the old codes");
    assert!(braced.contains("{hp}"), "{braced}");
    // A script stays as it is, with a percent sign beside a value too, and
    // so do words and the codes of the game.
    for own in [
        "{hp}/{maxhp}",
        "{hp}%{mana}",
        "{if fight}{tank}{end}",
        "100% ready",
        "<%hhp %mm>",
        "",
    ] {
        assert_eq!(pasted(own), None, "{own}");
    }
}

#[test]
fn the_tallest_moment_says_how_many_rows_to_keep() {
    let source = "{if fight}\n  {tank}\n{end}\n{hp}";
    for moment in Preview::ALL {
        assert_eq!(blocks(&live(), source, moment).most_rows, 2, "{moment:?}");
    }
    let blank_end = "{hp}{new-line}{new-line}";
    assert_eq!(blocks(&live(), blank_end, Preview::Now).most_rows, 1);
}
