//! What Settings reads about a design in the older codes: the value of
//! each piece, which pieces take cells, and which names Vosh knows.

use vosh_prompt::card::describe::describe;
use vosh_prompt::testkit::now;
use vosh_prompt::values::Samples;
use vosh_prompt::Template;

/// Each piece of `template` with its text, its field and whether it
/// shows.
fn pieces(template: &str) -> Vec<(String, Option<String>, bool)> {
    let template = Template::parse(template);
    describe(&template, &Samples { now: now() })
        .pieces
        .into_iter()
        .map(|p| (template.piece_text(p.piece).to_string(), p.field, p.shows))
        .collect()
}

#[test]
fn a_piece_names_the_field_it_reads_and_a_marker_never_shows() {
    let field = |name: &str| Some(name.to_string());
    assert_eq!(
        pieces("%{if:fight}%{opponent_hp:bar:10}%{end}%{right}%nl[%{aff:sanctuary}]"),
        [
            ("%{if:fight}".to_string(), None, false),
            (
                "%{opponent_hp:bar:10}".to_string(),
                field("opponent_hp"),
                true
            ),
            ("%{end}".to_string(), None, false),
            ("%{right}".to_string(), None, false),
            ("%nl".to_string(), None, false),
            ("[".to_string(), None, true),
            ("%{aff:sanctuary}".to_string(), field("aff:sanctuary"), true),
            ("]".to_string(), None, true),
        ]
    );
}

#[test]
fn a_max_alone_reads_as_its_gauge() {
    let read = pieces("%{maxhp} %c_hp%hp/%{maxhp} %pct_mana");
    let fields: Vec<&str> = read.iter().filter_map(|p| p.1.as_deref()).collect();
    assert_eq!(fields, ["hp", "hp", "mana"]);
}

#[test]
fn tokens_name_their_piece_and_mark_unknown_names() {
    let template = Template::parse("%c_hp%hp ♥ %nope%nl%{if:fight}x%{end}%{if:nope}%{end}");
    let tokens: Vec<(usize, bool)> = describe(&template, &Samples { now: now() })
        .tokens
        .iter()
        .map(|t| (t.piece, t.known))
        .collect();
    assert_eq!(
        tokens,
        [
            (0, true),
            (0, true),
            (1, true),
            (2, false),
            (3, true),
            (4, true),
            (5, true),
            (6, true),
            (7, false),
            (8, true),
        ]
    );
}
