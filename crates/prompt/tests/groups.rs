//! Groups in the prompt card: parts picked together that show while a
//! value has something to show, take one color, move and go as one.

use vosh_prompt::aabahran::Who;
use vosh_prompt::card::describe::describe;
use vosh_prompt::card::edit::{apply, apply_span, ColorChoice, EditError, EditOp, When};
use vosh_prompt::card::presets::same_as_the_game;
use vosh_prompt::design::PieceKind;
use vosh_prompt::testkit::now;
use vosh_prompt::values::Samples;
use vosh_prompt::{render_str, FieldRef, RenderOptions, Resolved, SpanColor, Template, Values};

/// The catalog's samples, with `gone` having nothing to show.
struct Without<'a> {
    gone: &'a [&'a str],
}

impl Values for Without<'_> {
    fn resolve(&self, field: &FieldRef) -> Resolved {
        if self.gone.contains(&field.name.as_str()) {
            return Resolved::Absent;
        }
        Samples { now: now() }.resolve(field)
    }

    fn label(&self, field: &FieldRef) -> String {
        Samples { now: now() }.label(field)
    }
}

fn known(field: &FieldRef) -> bool {
    !matches!(Samples { now: now() }.resolve(field), Resolved::Unknown)
}

fn edit(template: &str, op: &EditOp) -> String {
    apply(template, op, &known).unwrap_or_else(|e| panic!("{op:?} on {template}: {e}"))
}

fn draw(template: &str, gone: &[&str]) -> String {
    render_str(template, &Without { gone }, RenderOptions::default()).plain
}

/// Each run of text a design draws with its text color, runs of one
/// color joined.
fn inks(template: &str, gone: &[&str]) -> Vec<(String, SpanColor)> {
    let rendered = render_str(template, &Without { gone }, RenderOptions::default());
    let row: Vec<char> = rendered.plain.chars().collect();
    let mut out: Vec<(String, SpanColor)> = Vec::new();
    for span in &rendered.spans {
        let text: String = row[span.col..span.col + span.width].iter().collect();
        match out.last_mut() {
            Some((last, color)) if *color == span.fg => last.push_str(&text),
            _ => out.push((text, span.fg)),
        }
    }
    out
}

fn index_of(template: &str, text: &str) -> usize {
    Template::parse(template)
        .pieces()
        .iter()
        .position(|p| &template[p.start..p.end] == text)
        .unwrap_or_else(|| panic!("{text} in {template}"))
}

#[test]
fn has_a_value_makes_brackets_and_a_value_one_group_that_hides_with_it() {
    let template = "[Wizi %wizi] <%hp>";
    let from = index_of(template, "[Wizi ");
    let to = index_of(template, "] <");
    // The bracket and the text after it are one piece, so the group takes
    // the space and the < too. Pick the bracket alone first.
    assert_eq!(to, from + 2);
    let template = "[Wizi %wizi]%c_default <%hp>";
    let to = index_of(template, "]");
    let op = EditOp::SetWhenAll {
        from,
        to,
        when: When::Has,
        field: None,
    };
    let (text, span) = apply_span(template, &op, &known).expect("a group");
    assert_eq!(text, "%{if:wizi}[Wizi %wizi]%{end}%c_default <%hp>");
    // The card picks the group it made.
    let parsed = Template::parse(&text);
    let (open, close) = span.expect("the group is picked");
    assert_eq!(parsed.pieces()[open].kind, PieceKind::If);
    assert_eq!(parsed.pieces()[close].kind, PieceKind::End);
    // Out of wizi the brackets go with the value.
    assert_eq!(draw(&text, &[]), "[Wizi 60] <1020>");
    assert_eq!(draw(&text, &["wizi"]), " <1020>");
}

#[test]
fn a_group_waits_on_the_value_you_name_and_its_when_changes_in_place() {
    let template = "%{if:wizi}[%wizi %incog]%{end} <%hp>";
    let close = index_of(template, "%{end}");
    let by_incog = edit(
        template,
        &EditOp::SetWhenAll {
            from: 0,
            to: close,
            when: When::Has,
            field: Some("incog".into()),
        },
    );
    assert_eq!(by_incog, "%{if:incog}[%wizi %incog]%{end} <%hp>");
    let fight = edit(
        template,
        &EditOp::SetWhenAll {
            from: 0,
            to: close,
            when: When::Fight,
            field: None,
        },
    );
    assert_eq!(fight, "%{if:fight}[%wizi %incog]%{end} <%hp>");
    // Always takes the group apart and keeps its parts, and the card
    // picks them.
    let (apart, span) = apply_span(
        template,
        &EditOp::SetWhenAll {
            from: 0,
            to: close,
            when: When::Always,
            field: None,
        },
        &known,
    )
    .expect("apart");
    assert_eq!(apart, "[%wizi %incog] <%hp>");
    let parsed = Template::parse(&apart);
    let (first, last) = span.expect("its parts stay picked");
    assert_eq!(parsed.piece_text(first), "[");
    // Text next to text joins it, so the bracket takes the space after.
    assert_eq!(parsed.piece_text(last), "] <");
}

#[test]
fn a_value_alone_shows_while_it_has_a_value_and_always_again() {
    let template = "<%hp> %wizi";
    let wizi = index_of(template, "%wizi");
    let has = edit(
        template,
        &EditOp::SetWhen {
            piece: wizi,
            when: When::Has,
        },
    );
    assert_eq!(has, "<%hp> %{if:wizi}%wizi%{end}");
    let described = describe(&Template::parse(&has), &Without { gone: &[] }, false);
    let piece = described
        .pieces
        .iter()
        .find(|p| p.field.as_deref() == Some("wizi"))
        .expect("wizi");
    assert_eq!(
        (piece.when, piece.when_field.as_deref()),
        (When::Has, Some("wizi"))
    );
    let back = edit(
        &has,
        &EditOp::SetWhen {
            piece: piece.piece,
            when: When::Always,
        },
    );
    assert_eq!(back, template);
    // Text has no value to wait on.
    assert_eq!(
        apply(
            template,
            &EditOp::SetWhen {
                piece: 0,
                when: When::Has
            },
            &known
        ),
        Err(EditError("Only a value can show while it has one.".into()))
    );
}

#[test]
fn a_group_color_replaces_the_gray_of_same_as_the_game() {
    let game = same_as_the_game("<%hhp %mm %vmv> ", "", Who::default()).expect("it compiles");
    assert!(
        game.starts_with("%{if:wizi}%c_240(Wizi %wizi)%c_reset %{end}"),
        "{game}"
    );
    let close = index_of(&game, "%{end}");
    let red = edit(
        &game,
        &EditOp::SetColorAll {
            from: 0,
            to: close,
            color: ColorChoice::Named { index: 1 },
            background: false,
            underline: false,
        },
    );
    assert!(
        red.starts_with("%{if:wizi}%c_red(Wizi %wizi)%c_reset %{end}"),
        "{red}"
    );
    // Every part of the group draws red, and every part after it as it
    // did, with wizi on and off.
    let red_ink = SpanColor::Index { index: 1 };
    let drawn = inks(&red, &[]);
    assert_eq!(drawn[0], ("(Wizi 60)".to_string(), red_ink));
    assert_eq!(inks(&red, &[])[1..], inks(&game, &[])[1..]);
    assert_eq!(inks(&red, &["wizi"]), inks(&game, &["wizi"]));
    // The card reads the group's color as red.
    let described = describe(&Template::parse(&red), &Without { gone: &[] }, false);
    assert_eq!(described.pieces[0].color, ColorChoice::Named { index: 1 });
    // A part keeps a color you give it afterwards.
    let wizi = index_of(&red, "%wizi");
    let blue = edit(
        &red,
        &EditOp::SetColor {
            piece: wizi,
            color: ColorChoice::Named { index: 4 },
            background: false,
            underline: false,
        },
    );
    assert!(
        blue.starts_with("%{if:wizi}%c_red(Wizi %c_blue%wizi%c_red)"),
        "{blue}"
    );
}

#[test]
fn a_group_color_wins_over_a_reset_inside_and_ends_as_it_started() {
    let template = "%c_cyan<%{if:wizi}[%c_reset%wizi]%{end}>";
    let open = index_of(template, "%{if:wizi}");
    let close = index_of(template, "%{end}");
    let green = edit(
        template,
        &EditOp::SetColorAll {
            from: open,
            to: close,
            color: ColorChoice::Named { index: 2 },
            background: false,
            underline: false,
        },
    );
    let ink = SpanColor::Index { index: 2 };
    let cyan = SpanColor::Index { index: 6 };
    assert_eq!(
        inks(&green, &[]),
        [
            ("<".to_string(), cyan),
            ("[60]".to_string(), ink),
            (">".to_string(), SpanColor::Default),
        ],
        "{green}"
    );
    // Out of wizi the > looks as it did.
    assert_eq!(inks(&green, &["wizi"]), inks(template, &["wizi"]));
}

#[test]
fn a_group_moves_and_goes_whole() {
    let template = "%{if:wizi}(%wizi)%{end}<%hp> %mana";
    let close = index_of(template, "%{end}");
    let hp = index_of(template, "%hp");
    let (moved, span) = apply_span(
        template,
        &EditOp::MoveAll {
            from: 0,
            to: close,
            dest: hp + 1,
        },
        &known,
    )
    .expect("moved");
    assert_eq!(moved, "<%hp%{if:wizi}(%wizi)%{end}> %mana");
    let parsed = Template::parse(&moved);
    let (first, last) = span.expect("the group stays picked");
    assert_eq!(parsed.pieces()[first].kind, PieceKind::If);
    assert_eq!(parsed.pieces()[last].kind, PieceKind::End);
    assert_eq!(
        edit(template, &EditOp::RemoveAll { from: 0, to: close }),
        "<%hp> %mana"
    );
    // Half a group cannot move, go or take a color.
    let half = EditOp::RemoveAll { from: 0, to: 1 };
    assert_eq!(
        apply(template, &half, &known),
        Err(EditError(
            "Pick whole groups to change several parts at once.".into()
        ))
    );
}

#[test]
fn several_parts_take_one_color_and_the_rest_keep_theirs() {
    let template = "%c_red[%c_blue%hp%c_red]%c_default %mana";
    let from = index_of(template, "%c_red[");
    let to = index_of(template, "%c_red]");
    let gray = edit(
        template,
        &EditOp::SetColorAll {
            from,
            to,
            color: ColorChoice::Index { index: 244 },
            background: false,
            underline: false,
        },
    );
    let ink = SpanColor::Index { index: 244 };
    assert_eq!(
        inks(&gray, &[]),
        [
            ("[1020]".to_string(), ink),
            (" 800".to_string(), SpanColor::Default),
        ],
        "{gray}"
    );
}
