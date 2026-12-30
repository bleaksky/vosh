//! Draws a script with the same bars, marks and colors a design in the old
//! codes draws with.
//!
//! Each unit sets its whole look and leaves nothing to the next one. A
//! span's piece is the unit's place in the script, counted from the first
//! with the units inside each `if` counted too. What a block of yours draws
//! belongs to the unit that uses it.

use super::fx::{self, Fx};
use super::{
    finish, how_full, how_full_text, step_color, write_bar, write_change, write_spark,
    write_tank_bar, Band, Color, Layer, RenderOptions, Rendered, SgrState, Writer, HIDDEN_CELL,
    HIDDEN_MARK,
};
use crate::design::{BarStyle, FieldRef, Own, BAR_DEFAULT_WIDTH, SPARK_DEFAULT_WIDTH};
use crate::script::{
    count, field_of, padded, text_of, write_val, Eval, Expr, Fun, Glow, Got, Ink, Look, Paint,
    Scale, Scope, Script, Test, Unit, Val, MAX_DEPTH, MAX_STEPS,
};
use crate::values::format::{h_band, p_band, Value};
use crate::values::{entry_for, Kind, Values};

/// The gray the game prints an immortal level in.
const LEVEL_GRAY: Ink = Ink::Rgb(88, 88, 88);

/// Draw a script.
pub fn render_script(script: &Script, values: &dyn Values, options: RenderOptions) -> Rendered {
    draw(script, values, options, None).0
}

/// Draw a script, and say for each row whether it reads a field `asks`
/// holds true for, as [`super::render_reading`] does for the old codes.
pub fn render_script_reading(
    script: &Script,
    values: &dyn Values,
    options: RenderOptions,
    asks: &dyn Fn(&FieldRef) -> bool,
) -> (Rendered, Vec<bool>) {
    draw(script, values, options, Some(asks))
}

fn draw(
    script: &Script,
    values: &dyn Values,
    options: RenderOptions,
    asks: Option<&dyn Fn(&FieldRef) -> bool>,
) -> (Rendered, Vec<bool>) {
    let mut pen = Pen {
        w: Writer::new(options.cols),
        eval: Eval { script, values },
        options,
        asks,
        steps: 0,
        last: (0, 0),
    };
    pen.w.fx = options.page.then(Fx::default);
    let at = At {
        node: 0,
        counts: true,
        depth: 0,
    };
    pen.units(&script.units, &Scope::default(), &Paint::default(), at);
    finish(pen.w)
}

/// Where the pen is in the script.
#[derive(Clone, Copy)]
struct At {
    node: usize,
    /// The units here have places of their own. Those inside a block of yours do not.
    counts: bool,
    depth: usize,
}

struct Pen<'a> {
    w: Writer,
    eval: Eval<'a>,
    options: RenderOptions,
    asks: Option<&'a dyn Fn(&FieldRef) -> bool>,
    steps: usize,
    /// The unit of the last piece with a look no terminal has, and how many
    /// of its pieces have one so far.
    last: (usize, u32),
}

/// The shape a value takes in place of text.
#[derive(Clone, Copy)]
enum Shape {
    Bar(BarStyle, u8),
    Spark(u8),
}

fn shape(fns: &[Fun]) -> Option<Shape> {
    fns.iter().find_map(|f| {
        let wide = |w: &Option<u8>| w.unwrap_or(BAR_DEFAULT_WIDTH);
        Some(match f {
            Fun::Bar { width, look } => {
                let look = look.unwrap_or(Look::Blocks);
                Shape::Bar(look.style(), wide(width))
            }
            Fun::Inset { width } => Shape::Bar(BarStyle::Inset, wide(width)),
            Fun::Classic { width } => Shape::Bar(BarStyle::Classic, wide(width)),
            Fun::Spark { width } => Shape::Spark(width.unwrap_or(SPARK_DEFAULT_WIDTH)),
            _ => return None,
        })
    })
}

impl Pen<'_> {
    fn units(&mut self, units: &[Unit], scope: &Scope, up: &Paint, mut at: At) {
        for unit in units {
            self.steps += 1;
            if self.steps > MAX_STEPS {
                return;
            }
            match unit {
                Unit::Text { s, st } => {
                    let paint = st.over(up);
                    self.mark_paint(&paint, scope);
                    self.look(&paint, None, scope);
                    self.fx(&paint, at, true, || fx::sum(s));
                    self.w.open_span(at.node);
                    self.w.text(s, false);
                    self.w.end_span();
                }
                Unit::Val(val) => self.val(val, scope, up, at),
                Unit::If { arms, other } => {
                    let mut inner = At {
                        node: at.node + 1,
                        ..at
                    };
                    let mut chosen = other.as_deref();
                    for arm in arms {
                        if self.eval.test(&arm.test, scope) {
                            self.mark_test(&arm.test, scope);
                            chosen = Some(&arm.units);
                            break;
                        }
                        inner.node += count(&arm.units);
                    }
                    if !at.counts {
                        inner.node = at.node;
                    }
                    self.units(chosen.unwrap_or_default(), scope, up, inner);
                }
                Unit::Nl => {
                    self.w.restore(SgrState::default());
                    self.w.set_fx(Fx::default());
                    self.w.open_span(at.node);
                    self.w.end_span();
                    self.w.line_break("\r\n");
                }
                Unit::Right { st } => {
                    let paint = st.over(up);
                    self.mark_paint(&paint, scope);
                    self.look(&paint, None, scope);
                    self.fx(&paint, at, false, || 0);
                    self.w.open_span(at.node);
                    self.w.end_span();
                    self.w.push_right(self.w.spans.len() - 1);
                }
                Unit::Note { .. } => {}
            }
            if at.counts {
                at.node += count(std::slice::from_ref(unit));
            }
        }
    }

    // What a row reads --------------------------------------------------

    fn mark(&mut self, reads: impl FnOnce(&Eval<'_>, &mut dyn FnMut(&FieldRef))) {
        let Some(asks) = self.asks else { return };
        let mut hit = false;
        reads(&self.eval, &mut |field| hit |= asks(field));
        if hit {
            self.w.mark();
        }
    }

    fn mark_test(&mut self, test: &Test, scope: &Scope) {
        self.mark(|eval, read| eval.test_reads(test, scope, read));
    }

    fn mark_paint(&mut self, paint: &Paint, scope: &Scope) {
        let line = paint.underline.as_ref().and_then(|line| line.ink.as_ref());
        for ink in [paint.fg.as_ref(), paint.bg.as_ref(), line]
            .into_iter()
            .flatten()
        {
            if let Ink::By(_, Some(of)) = ink {
                let e = scope.put(&Expr::name(of.clone()));
                self.mark(|eval, read| eval.expr_reads(&e, read));
            }
        }
    }

    // The look ----------------------------------------------------------

    /// Set the look of a unit. `own` is the value it draws, which picks the
    /// color for `by-fullness` and the like.
    fn look(&mut self, paint: &Paint, own: Option<&Value>, scope: &Scope) {
        let mut look = SgrState {
            bold: paint.bold,
            dim: paint.dim,
            italic: paint.italic,
            // Round ends draw as reverse in a terminal, which has none, and
            // on a background of its own a piece keeps its colors.
            inverse: paint.reverse || (paint.pill && paint.bg.is_none()),
            strike: paint.strike,
            blink: paint.blink,
            underline: paint.underline.as_ref().map(|line| line.kind),
            ..SgrState::default()
        };
        if let Some(ink) = &paint.fg {
            let (color, bold) = self.ink(ink, own, scope, Layer::Fg);
            look.fg = color;
            look.bold |= bold;
        }
        if let Some(ink) = &paint.bg {
            look.bg = self.ink(ink, own, scope, Layer::Bg).0;
        }
        if let Some(ink) = paint.underline.as_ref().and_then(|line| line.ink.as_ref()) {
            look.underline_color = self.ink(ink, own, scope, Layer::Underline).0;
        }
        self.w.restore(look);
        self.w.set_fx(Fx::default());
        self.w.own = Own {
            fg: paint.fg.is_some(),
            dim: paint.dim,
        };
    }

    /// Set the look no terminal has, after [`Pen::look`]. `value` stands
    /// for what the piece draws, and `fresh` says it flashes as it appears.
    fn fx(&mut self, paint: &Paint, at: At, fresh: bool, value: impl FnOnce() -> u32) {
        self.fx_of(paint, at, fresh, None, value);
    }

    /// [`Pen::fx`] for a bar in the color `ink`.
    fn fx_of(
        &mut self,
        paint: &Paint,
        at: At,
        fresh: bool,
        ink: Option<Color>,
        value: impl FnOnce() -> u32,
    ) {
        if self.w.fx.is_none() {
            return;
        }
        let flags = [
            (paint.glow.is_some(), fx::GLOW),
            (paint.glow == Some(Glow::Strong), fx::STRONG),
            (paint.tint, fx::TINT),
            (paint.pill, fx::PILL),
            (paint.flash, fx::FLASH),
            (paint.flash && fresh, fx::FRESH),
        ]
        .into_iter()
        .filter_map(|(on, flag)| on.then_some(flag))
        .sum();
        let to = |ink: &Option<Ink>| ink.as_ref().and_then(Ink::color);
        let (fg_to, bg_to) = (to(&paint.fg_to), to(&paint.bg_to));
        if flags == 0 && fg_to.is_none() && bg_to.is_none() {
            return;
        }
        let nth = if self.last.0 == at.node {
            self.last.1 + 1
        } else {
            1
        };
        self.last = (at.node, nth);
        self.w.set_fx(Fx {
            flags,
            id: (at.node as u32) * 64 + nth,
            value: if paint.flash { value() } else { 0 },
            fg_to,
            bg_to,
            ink,
        });
    }

    /// An ink as a color, and whether it is bold, as the game's yellow is.
    /// A value with no share picks no color.
    fn ink(&self, ink: &Ink, own: Option<&Value>, scope: &Scope, layer: Layer) -> (Color, bool) {
        if let Some(color) = ink.color() {
            return (color, false);
        }
        let Ink::By(scale, _) = ink else {
            return (Color::Default, false);
        };
        let Some(value) = self.eval.ink_value(ink, own, scope) else {
            return (Color::Default, false);
        };
        let color = match scale {
            Scale::Fullness => value.fraction().map(|f| match layer {
                Layer::Bg => how_full(f),
                Layer::Fg | Layer::Underline => how_full_text(f),
            }),
            Scale::Tenths => value.game_percent().map(|p| Color::Index(step_color(p))),
            Scale::Game => {
                return match value.game_percent().map_or(Band::Plain, h_band) {
                    Band::Plain => (Color::Default, false),
                    Band::Yellow => (Color::Ansi(3), false),
                    Band::BoldYellow => (Color::Ansi(3), layer == Layer::Fg),
                    Band::Red => (Color::Ansi(1), false),
                    Band::BoldRed => (Color::Ansi(1), layer == Layer::Fg),
                }
            }
        };
        (color.unwrap_or_default(), false)
    }

    /// The codes the full cells of a bar draw in.
    fn fill(&self, ink: Option<&Ink>, value: &Value, scope: &Scope) -> String {
        match ink {
            None | Some(Ink::By(Scale::Fullness, None)) => {
                how_full(value.fraction().unwrap_or(0.0)).params(false)
            }
            // The game draws the bar of a tank in bands of its own.
            Some(Ink::By(Scale::Game, None)) => value
                .game_percent()
                .map_or(Band::Plain, p_band)
                .fg()
                .to_string(),
            Some(ink) => {
                let color = self.ink(ink, Some(value), scope, Layer::Fg).0;
                match (ink, color) {
                    // A bar that takes its color from a value with no share.
                    (Ink::By(..), Color::Default) => Color::Ansi(2),
                    _ => color,
                }
                .params(false)
            }
        }
    }

    // A value -----------------------------------------------------------

    fn val(&mut self, val: &Val, scope: &Scope, up: &Paint, at: At) {
        let e = scope.put(&val.e);
        let mut paint = val.st.over(up);
        self.mark(|eval, read| eval.expr_reads(&e, read));
        self.mark_paint(&paint, scope);

        let script = self.eval.script;
        let own = val.fns.iter().find_map(|f| match f {
            Fun::Block { name, args } => Some((name.as_str(), args.as_slice())),
            _ => None,
        });
        let itself = match &e {
            Expr::Name { n, .. } if own.is_none() => Some((n.as_str(), &[][..])),
            _ => None,
        };
        if let Some(((inputs, units), args)) = own
            .or(itself)
            .and_then(|(name, args)| Some((script.block(name)?, args)))
        {
            if at.depth < MAX_DEPTH {
                let with = std::iter::once(e.clone())
                    .chain(args.iter().map(|arg| scope.put(arg)))
                    .collect();
                let at = At {
                    counts: false,
                    depth: at.depth + 1,
                    ..at
                };
                self.units(units, &Scope::fill(inputs, with), &paint, at);
            }
            return;
        }

        let field = match &e {
            Expr::Name { n, .. } => field_of(n),
            _ => None,
        };
        let label = field
            .as_ref()
            .map(|field| self.eval.values.label(field))
            .unwrap_or_default();
        let got = self.eval.get(&e);
        match &got {
            Got::Hidden => {
                paint.fg = None;
                self.look(&paint, None, scope);
                self.w.open_span(at.node);
                self.w.dim(&hidden(&e, &val.fns));
                self.w.end_span();
                return;
            }
            Got::Unknown => {
                return self.words(&write_val(val), &paint, None, scope, at);
            }
            Got::Absent if val.fns.contains(&Fun::Off) => {
                return self.words(&label, &paint, None, scope, at);
            }
            Got::Value(value) => {
                let flipped = val.fns.contains(&Fun::Flip).then(|| value.flipped());
                let value = flipped.as_ref().unwrap_or(value);
                if self.value(value, &e, field.as_ref(), &label, val, &paint, scope, at) {
                    return;
                }
            }
            Got::Absent | Got::Missing => {}
        }
        // Nothing to show.
        if let Some(Fun::Or { s }) = val.fns.iter().find(|f| matches!(f, Fun::Or { .. })) {
            let s = padded(s.clone(), &val.fns, true);
            self.words(&s, &paint, None, scope, at);
        } else if self.options.placeholders {
            paint.fg = None;
            self.look(&paint, None, scope);
            self.w.open_span(at.node);
            self.w.dim(&label);
            self.w.end_span();
        }
    }

    fn words(&mut self, s: &str, paint: &Paint, own: Option<&Value>, scope: &Scope, at: At) {
        self.look(paint, own, scope);
        self.fx(paint, at, false, || own.map_or_else(|| fx::sum(s), sum_of));
        self.w.open_span(at.node);
        self.w.text(s, true);
        self.w.end_span();
    }

    /// Draw a value. False when it has nothing to show.
    #[allow(clippy::too_many_arguments)]
    fn value(
        &mut self,
        value: &Value,
        e: &Expr,
        field: Option<&FieldRef>,
        label: &str,
        val: &Val,
        paint: &Paint,
        scope: &Scope,
        at: At,
    ) -> bool {
        let fns = &val.fns;
        match shape(fns) {
            Some(shape) if value.has_bar() => {
                self.shape(shape, value, field, val, paint, scope, at);
                return true;
            }
            // A value that counts down has a bar only while the game sends
            // its total.
            Some(_) if counts_down(field) => return false,
            _ => {}
        }
        let mut paint = paint.clone();
        if fns.contains(&Fun::GameColor) {
            match value {
                Value::Styled(raw) => {
                    self.look(&paint, None, scope);
                    self.fx(&paint, at, false, || fx::sum(raw));
                    self.w.open_span(at.node);
                    let before = self.w.state;
                    self.w.text(raw, true);
                    self.w.reset_to(before);
                    self.w.end_span();
                    return true;
                }
                Value::TankHp(pct) if fns.contains(&Fun::Game) => {
                    self.look(&paint, Some(value), scope);
                    self.fx(&paint, at, false, || sum_of(value));
                    self.w.open_span(at.node);
                    write_tank_bar(&mut self.w, *pct);
                    self.w.end_span();
                    return true;
                }
                Value::Level { .. } => paint.fg = Some(LEVEL_GRAY),
                value if value.game_percent().is_some() => {
                    paint.fg = Some(Ink::By(Scale::Game, None));
                }
                _ => {}
            }
        }
        let Some(text) = text_of(value, e, fns, label) else {
            return false;
        };
        if let Value::Change(n) = value {
            self.look(&paint, Some(value), scope);
            self.fx(&paint, at, *n != 0, || sum_of(value));
            self.w.open_span(at.node);
            write_change(&mut self.w, *n, &text);
            self.w.end_span();
        } else {
            self.words(&text, &paint, Some(value), scope, at);
        }
        true
    }

    #[allow(clippy::too_many_arguments)]
    fn shape(
        &mut self,
        shape: Shape,
        value: &Value,
        field: Option<&FieldRef>,
        val: &Val,
        paint: &Paint,
        scope: &Scope,
        at: At,
    ) {
        // The color of a bar fills it, and the text on it keeps its own.
        let numbers = val.fns.iter().find_map(|f| match f {
            Fun::Numbers { ink } => Some(ink.clone()),
            _ => None,
        });
        let around = Paint {
            fg: numbers,
            ..paint.clone()
        };
        self.look(&around, Some(value), scope);
        // Its cells draw in two colors or more, so the color of the bar
        // rides with them.
        let mut bar = SgrState::default();
        if self.w.fx.is_some() {
            bar.apply(&self.fill(paint.fg.as_ref(), value, scope));
        }
        self.fx_of(paint, at, false, Some(bar.fg), || sum_of(value));
        self.w.open_span(at.node);
        match shape {
            Shape::Bar(style, width) => {
                let fill = self.fill(paint.fg.as_ref(), value, scope);
                write_bar(&mut self.w, value, usize::from(width), &fill, style);
            }
            Shape::Spark(cells) => {
                let cells = usize::from(cells);
                let mut past = field
                    .map(|field| self.eval.values.recent(field, cells))
                    .unwrap_or_default();
                if val.fns.contains(&Fun::Flip) {
                    for share in &mut past {
                        *share = 1.0 - *share;
                    }
                }
                if past.is_empty() {
                    past.extend(value.fraction());
                }
                let fill = paint
                    .fg
                    .as_ref()
                    .map(|ink| self.fill(Some(ink), value, scope));
                write_spark(&mut self.w, &past, cells, fill.as_deref());
            }
        }
        self.w.end_span();
    }
}

/// A number for a value, which changes when it does.
fn sum_of(value: &Value) -> u32 {
    fx::sum(&format!("{value:?}"))
}

fn counts_down(field: Option<&FieldRef>) -> bool {
    field
        .and_then(entry_for)
        .is_some_and(|entry| entry.kind == Kind::Remaining)
}

/// What a value the game hides draws, dim.
fn hidden(e: &Expr, fns: &[Fun]) -> String {
    let tank = matches!(e, Expr::Name { n, .. } if n == "tank_hp");
    match shape(fns) {
        Some(Shape::Bar(_, width) | Shape::Spark(width)) => HIDDEN_CELL.repeat(usize::from(width)),
        None if tank && fns.contains(&Fun::Game) => {
            let third = HIDDEN_CELL.repeat(3);
            format!("[{third}|{third}|{third}|{third}]")
        }
        None if fns.contains(&Fun::OfMax) => format!("{HIDDEN_MARK}/{HIDDEN_MARK}"),
        None if signed(e) && !fns.contains(&Fun::NoSign) => format!("{HIDDEN_MARK}%"),
        None => HIDDEN_MARK.to_string(),
    }
}

/// The value draws with a percent sign.
fn signed(e: &Expr) -> bool {
    match e {
        Expr::Name { pct: true, .. } => true,
        Expr::Name { n, .. } => field_of(n)
            .and_then(|field| entry_for(&field))
            .is_some_and(|entry| matches!(entry.kind, Kind::Pct | Kind::TankPct)),
        _ => false,
    }
}
