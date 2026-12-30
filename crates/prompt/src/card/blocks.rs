//! What the Blocks editor draws.
//!
//! The page holds the script as a tree and changes it there, so a click or
//! a key shows at once. This draws the prompt and each block of it on its
//! own, says which arm of each `if` shows, and writes the script the
//! profile saves.

use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};

use crate::design::{FieldRef, TokenKind};
use crate::render::{render_script, RenderOptions, Rendered};
use crate::script::{self, write_head, Eval, Problem, Scope, Script, Unit};
use crate::values::format::Resolved;
use crate::values::overrides::{Overridden, Overrides, Preview};
use crate::values::{entry_for, Pair, Samples, Values};
use crate::vitals::at_full;
use crate::Template;

/// What the editor asks to draw.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct BlocksRequest {
    pub script: Script,
    /// The moment to draw. None draws now.
    #[serde(default)]
    pub preview: Option<Preview>,
    /// More units to draw on their own, such as the forms a value takes.
    #[serde(default)]
    pub draw: Vec<Unit>,
    /// The columns `{right}` pushes against. With none it draws as one
    /// space, for a page that fits the prompt to its own width.
    #[serde(default)]
    pub cols: Option<usize>,
    /// The script is your vitals text, which a panel wraps.
    #[serde(default)]
    pub vitals: bool,
}

/// One unit drawn on its own.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Block {
    pub ansi: String,
    /// It has nothing to show at this moment, so `ansi` is what it draws
    /// at another one, or nothing.
    pub off: bool,
    /// The arm of an `if` that shows, counted from the first, with `else`
    /// after the last. None while no arm shows.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub arm: Option<usize>,
    /// The value or the test as the script writes it.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub code: String,
}

/// The script as text, the prompt it draws, and each unit on its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Blocks {
    pub text: String,
    pub prompt: Rendered,
    /// The most rows the prompt takes at any moment the editor offers,
    /// less the empty ones it ends on, so the preview keeps one height as
    /// you look at each.
    pub most_rows: usize,
    /// Every unit of the script, each before the units inside it.
    pub blocks: Vec<Block>,
    /// What `draw` asked for, in its order.
    pub drawn: Vec<Block>,
    /// What the page wraps your vitals text from.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vitals: Option<VitalsRoom>,
}

/// Your vitals text with each vital at its max. The panel wraps each row
/// of it where the row wraps at full, so a fight never moves a line.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VitalsRoom {
    /// At the moment the editor shows.
    pub full: Rendered,
    /// At every moment the editor offers, so the preview keeps one height
    /// as you look at each.
    pub moments: Vec<Rendered>,
}

/// A design as the tree the editor works on, with its text.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Opened {
    pub script: Script,
    pub text: String,
}

impl Opened {
    fn of(script: Script) -> Self {
        let text = script::write(&script);
        Self { script, text }
    }

    /// Read a script. `known` is as [`script::read`] takes it.
    pub fn script(source: &str, known: &dyn Fn(&str) -> bool) -> Result<Self, Problem> {
        script::read(source, known).map(Self::of)
    }

    /// Convert a design in the old codes.
    pub fn codes(template: &str) -> Self {
        Self::of(script::convert(&Template::parse(template)))
    }

    /// Convert text you paste when it is a design in the old codes, such
    /// as one a friend sends. None for a script and for plain words.
    pub fn pasted(source: &str) -> Option<Self> {
        let coded = Template::parse(source)
            .tokens()
            .iter()
            .any(|token| match &token.kind {
                TokenKind::Text(_) | TokenKind::Percent | TokenKind::Unknown => false,
                // The codes of the game, such as `%hhp`, name no value.
                TokenKind::Value(value) => entry_for(&value.field).is_some(),
                _ => true,
            });
        // A brace of the old codes always has a percent sign before it. An
        // old design can still hold one as text, which no script reads.
        let braces = source
            .match_indices('{')
            .any(|(at, _)| !source[..at].ends_with('%'));
        let is_script = braces && script::read(source, &|_| true).is_ok();
        (coded && !is_script).then(|| Self::codes(source))
    }
}

/// The values of a quiet moment, for an editor open before the game sent
/// anything: what Vosh knows already, such as your profile, and the
/// samples, with no fight, no change and nothing to build.
struct Quiet<'a> {
    live: &'a dyn Values,
    samples: &'a Samples,
}

const QUIET: [&str; 24] = [
    "level", "lang", "gold", "tnl", "cp", "room", "region", "exits", "weather", "tick", "time",
    "date", "missing", "sky", "sun", "pos", "name", "race", "class", "area", "terrain", "temp",
    "profile", "raw",
];

impl Values for Quiet<'_> {
    fn resolve(&self, field: &FieldRef) -> Resolved {
        let name = field.name.as_str();
        let known = self.live.resolve(field);
        if matches!(known, Resolved::Value(_)) {
            return known;
        }
        match self.samples.resolve(field) {
            Resolved::Unknown => Resolved::Unknown,
            found if Pair::of(name).is_some() || QUIET.contains(&name) => found,
            _ => Resolved::Absent,
        }
    }

    fn label(&self, field: &FieldRef) -> String {
        self.samples.label(field)
    }

    fn recent(&self, field: &FieldRef, cells: usize) -> Vec<f64> {
        self.samples.recent(field, cells)
    }
}

/// The game sent no vitals and no capture reads any.
fn nothing_sent(live: &dyn Values) -> bool {
    Pair::ALL.iter().all(|pair| {
        !matches!(
            live.resolve(&FieldRef::new(pair.cur())),
            Resolved::Value(_) | Resolved::Hidden
        )
    })
}

/// Draw what the editor shows, with the values of the session.
pub fn draw(request: &BlocksRequest, live: &dyn Values, now: NaiveDateTime) -> Blocks {
    let samples = Samples { now };
    let quiet = Quiet {
        live,
        samples: &samples,
    };
    let base: &dyn Values = if nothing_sent(live) { &quiet } else { live };
    // A value with nothing to show now draws from the first moment that
    // has it, and then from its sample.
    let scenes: Vec<Overrides> = [
        request.preview.unwrap_or(Preview::Now),
        Preview::Fight,
        Preview::Building,
        Preview::Now,
        Preview::LowHealth,
    ]
    .into_iter()
    .map(|preview| preview.scene(base))
    .collect();
    let moments: Vec<Overridden<'_>> = scenes
        .iter()
        .map(|scene| Overridden::new(base, scene, now))
        .collect();
    let mut brush = Brush {
        script: Script {
            defs: request.script.defs.clone(),
            units: Vec::new(),
        },
        moments: moments
            .iter()
            .map(|moment| moment as &dyn Values)
            .chain([&samples as &dyn Values])
            .collect(),
    };
    let mut blocks = Vec::new();
    brush.all(&request.script.units, &mut blocks);
    let options = RenderOptions {
        cols: request.cols,
        page: true,
        ..RenderOptions::default()
    };
    let most_rows = Preview::ALL
        .into_iter()
        .map(|preview| {
            let scene = preview.scene(base);
            let values = Overridden::new(base, &scene, now);
            let drawn = render_script(&request.script, &values, options).plain;
            drawn.trim_end().lines().count()
        })
        .max()
        .unwrap_or_default();
    Blocks {
        text: script::write(&request.script),
        prompt: render_script(&request.script, brush.moments[0], options),
        most_rows,
        blocks,
        drawn: request.draw.iter().map(|unit| brush.one(unit)).collect(),
        vitals: request.vitals.then(|| {
            let at_full = |values: &dyn Values| {
                let full = at_full(values);
                let values = Overridden::new(values, &full, now);
                render_script(&request.script, &values, options)
            };
            VitalsRoom {
                full: at_full(brush.moments[0]),
                moments: Preview::ALL
                    .into_iter()
                    .map(|preview| {
                        let scene = preview.scene(base);
                        at_full(&Overridden::new(base, &scene, now))
                    })
                    .collect(),
            }
        }),
    }
}

struct Brush<'a> {
    /// Your blocks and rules, with the unit being drawn.
    script: Script,
    /// The moment the editor shows, then the ones a value with nothing to
    /// show falls back on.
    moments: Vec<&'a dyn Values>,
}

impl Brush<'_> {
    fn all(&mut self, units: &[Unit], out: &mut Vec<Block>) {
        for unit in units {
            out.push(self.one(unit));
            if let Unit::If { arms, other } = unit {
                for arm in arms {
                    self.all(&arm.units, out);
                }
                self.all(other.as_deref().unwrap_or_default(), out);
            }
        }
    }

    fn one(&mut self, unit: &Unit) -> Block {
        let mut block = Block {
            code: write_head(unit),
            ..Block::default()
        };
        match unit {
            Unit::Text { .. } => block.ansi = self.render(unit, 0).ansi,
            Unit::Val(_) => {
                let found = (0..self.moments.len()).find_map(|at| {
                    let drawn = self.render(unit, at);
                    (!drawn.plain.is_empty()).then_some((at, drawn.ansi))
                });
                block.off = !matches!(found, Some((0, _)));
                block.ansi = found.map(|(_, ansi)| ansi).unwrap_or_default();
            }
            Unit::If { arms, other } => {
                let eval = Eval {
                    script: &self.script,
                    values: self.moments[0],
                };
                block.arm = arms
                    .iter()
                    .position(|arm| eval.test(&arm.test, &Scope::default()))
                    .or(other.is_some().then_some(arms.len()));
            }
            Unit::Nl | Unit::Right { .. } | Unit::Note { .. } => {}
        }
        block
    }

    fn render(&mut self, unit: &Unit, moment: usize) -> Rendered {
        self.script.units = vec![unit.clone()];
        let options = RenderOptions {
            page: true,
            ..RenderOptions::default()
        };
        render_script(&self.script, self.moments[moment], options)
    }
}
