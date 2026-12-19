//! The edits the card's text editor makes: text split at the caret so a
//! line break, a value or a color goes inside it, a span cut as a text
//! editor cuts it, a style on several parts at once, and design text
//! pasted in.

use vosh_prompt::card::edit::{apply, ColorChoice, EditError, EditOp, Spot, StyleChoice};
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

/// Each run of text a design draws with its text color and whether it is
/// bold, runs of one look joined.
fn looks(template: &str) -> Vec<(String, SpanColor, bool)> {
    let rendered = render_str(template, &Without { gone: &[] }, RenderOptions::default());
    let rows: Vec<Vec<char>> = rendered
        .plain
        .split('\n')
        .map(|r| r.chars().collect())
        .collect();
    let mut out: Vec<(String, SpanColor, bool)> = Vec::new();
    for span in &rendered.spans {
        let text: String = rows[span.row][span.col..span.col + span.width]
            .iter()
            .collect();
        match out.last_mut() {
            Some((last, color, bold)) if *color == span.fg && *bold == span.bold => {
                last.push_str(&text);
            }
            _ => out.push((text, span.fg, span.bold)),
        }
    }
    out
}

fn kinds(template: &str) -> Vec<PieceKind> {
    Template::parse(template)
        .pieces()
        .iter()
        .map(|p| p.kind)
        .collect()
}

fn spot(piece: usize, offset: usize) -> Spot {
    Spot { piece, offset }
}

#[test]
fn a_line_break_goes_inside_text_at_the_caret() {
    let out = edit(
        "Hello world",
        &EditOp::Batch {
            split: vec![spot(0, 5)],
            ops: vec![EditOp::InsertNl { at: 1 }],
        },
    );
    assert_eq!(draw(&out, &[]), "Hello\n world");
}

#[test]
fn a_value_goes_inside_text_at_the_caret() {
    let out = edit(
        "H  %",
        &EditOp::Batch {
            split: vec![spot(0, 2)],
            ops: vec![EditOp::InsertField {
                at: 1,
                field: "hp".into(),
                format: None,
            }],
        },
    );
    assert_eq!(
        kinds(&out),
        [PieceKind::Text, PieceKind::Value, PieceKind::Text]
    );
    assert!(draw(&out, &[]).starts_with("H "));
    assert!(draw(&out, &[]).ends_with(" %"));
}

#[test]
fn a_color_takes_only_the_words_you_selected() {
    // Select "Wizi" in "(Wizi 60)" and make it red.
    let out = edit(
        "(Wizi 60)",
        &EditOp::Batch {
            split: vec![spot(0, 1), spot(0, 5)],
            ops: vec![EditOp::SetColor {
                piece: 1,
                color: ColorChoice::Named { index: 1 },
                background: false,
                underline: false,
            }],
        },
    );
    let drawn = looks(&out);
    assert_eq!(drawn.len(), 3, "{out}: {drawn:?}");
    assert_eq!(drawn[0].0, "(");
    assert_eq!(drawn[1].0, "Wizi");
    assert_eq!(drawn[2].0, " 60)");
    assert_eq!(drawn[0].1, drawn[2].1);
    assert_ne!(drawn[1].1, drawn[0].1);
}

#[test]
fn a_split_with_nothing_after_it_changes_nothing() {
    let out = edit(
        "Hello world",
        &EditOp::Batch {
            split: vec![spot(0, 5)],
            ops: Vec::new(),
        },
    );
    assert_eq!(out, "Hello world");
}

#[test]
fn bold_goes_on_every_part_selected_and_stops_after_them() {
    let template = "H %{hp} M %{mana} V";
    let out = edit(
        template,
        &EditOp::SetStyleAll {
            from: 0,
            to: 2,
            style: StyleChoice::Bold,
            on: true,
        },
    );
    let drawn = looks(&out);
    let bold: String = drawn.iter().filter(|l| l.2).map(|l| l.0.clone()).collect();
    let plain: String = drawn.iter().filter(|l| !l.2).map(|l| l.0.clone()).collect();
    assert!(
        bold.starts_with("H ") && bold.ends_with(" M "),
        "{out}: {drawn:?}"
    );
    assert!(
        !plain.contains('H') && plain.contains('V'),
        "{out}: {drawn:?}"
    );
}

#[test]
fn a_cut_through_a_condition_takes_its_end_and_keeps_the_rest() {
    let template = "a%{if:tank}b%{tank}c%{end}d";
    // a, the condition and b go. The end goes with the condition, and
    // the tank and c no longer wait on anything.
    let out = edit(template, &EditOp::Cut { from: 0, to: 2 });
    assert!(
        !kinds(&out)
            .iter()
            .any(|k| matches!(k, PieceKind::If | PieceKind::End)),
        "{out}"
    );
    assert_eq!(draw(&out, &["tank"]), "cd");
}

#[test]
fn a_cut_that_empties_a_group_takes_the_group() {
    let template = "x%{if:tank}%{tank}%{end}y";
    let out = edit(template, &EditOp::Cut { from: 2, to: 2 });
    assert_eq!(out, "xy");
}

#[test]
fn a_cut_keeps_a_group_that_still_holds_a_part() {
    let template = "x%{if:tank}[%{tank}]%{end}y";
    let out = edit(template, &EditOp::Cut { from: 2, to: 2 });
    assert_eq!(draw(&out, &["tank"]), "xy");
    assert!(draw(&out, &[]).starts_with('x'));
    assert!(kinds(&out).contains(&PieceKind::If));
}

#[test]
fn a_group_pasted_into_text_hides_with_its_value() {
    let out = edit(
        "AB",
        &EditOp::Batch {
            split: vec![spot(0, 1)],
            ops: vec![EditOp::Paste {
                at: 1,
                template: "%{if:tank}[%{tank}]%{end}".into(),
            }],
        },
    );
    assert_eq!(draw(&out, &["tank"]), "AB");
    let shown = draw(&out, &[]);
    assert!(
        shown.starts_with("A[") && shown.ends_with("]B"),
        "{out}: {shown}"
    );
}

#[test]
fn a_paste_leaves_out_an_end_with_no_condition() {
    let out = edit(
        "AB",
        &EditOp::Paste {
            at: 1,
            template: "x%{end}".into(),
        },
    );
    assert!(!kinds(&out).contains(&PieceKind::End), "{out}");
    assert_eq!(draw(&out, &[]), "ABx");
}

#[test]
fn a_batch_holds_no_batch_and_splits_only_text() {
    let nested = EditOp::Batch {
        split: Vec::new(),
        ops: vec![EditOp::Batch {
            split: Vec::new(),
            ops: Vec::new(),
        }],
    };
    let err: EditError = apply("AB", &nested, &known).unwrap_err();
    assert!(err.0.contains("batch"));
    let value = EditOp::Batch {
        split: vec![spot(0, 1)],
        ops: Vec::new(),
    };
    assert!(apply("%{hp}", &value, &known).is_err());
}

#[test]
fn a_spot_reads_from_json_with_its_offset_left_out() {
    let op: EditOp = serde_json::from_str(
        r#"{"op":"batch","split":[{"piece":2}],"ops":[{"op":"insert_nl","at":2}]}"#,
    )
    .unwrap();
    assert_eq!(
        op,
        EditOp::Batch {
            split: vec![spot(2, 0)],
            ops: vec![EditOp::InsertNl { at: 2 }],
        }
    );
}

#[test]
fn a_paste_of_lines_keeps_its_breaks() {
    let out = edit(
        "",
        &EditOp::Paste {
            at: 0,
            template: "a%{nl}b".into(),
        },
    );
    assert_eq!(draw(&out, &[]), "a\nb");
}
