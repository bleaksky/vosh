//! The cells a `ticks` or `dashes` bar draws, which no font holds. Each
//! is a character of the second private use plane, which no font Vosh
//! ships uses. The Mac renderer draws each one itself, the pinned prompt
//! draws each tick as its own element, and the page draws the rest from
//! the small Vosh Marks face it ships after the terminal font, so all of
//! them draw the same shapes, as close together as the ticks and dashes
//! of the panel. Copied text takes the plain lines of [`plain_mark`] in
//! their place.
//!
//! A tick cell holds two ticks. Each tick has a height, short, taller at
//! each quarter of the bar, or tallest at your value, and a level: 0 for
//! an unlit tick, or 1 to 4 for a lit one, brighter toward your value as
//! the panel's ticks are. A tick keeps its height as the value moves,
//! apart from the tallest. A dash cell holds one dash and a gap, full,
//! empty, or full a quarter at a time, the rest of a part full dash a
//! thin line.

// A bar holds at most a few dozen cells, so a count is exact as f64.
#![allow(clippy::cast_precision_loss)]

/// The first character of the marks.
pub const MARKS_FIRST: u32 = 0x10_0000;
/// The states one tick takes, three heights by five levels.
const TICK_STATES: u32 = 15;
/// The first dash. The cells before it are the tick cells, one for each
/// pair of tick states.
const DASH_FIRST: u32 = MARKS_FIRST + TICK_STATES * TICK_STATES;
/// The last character of the marks.
pub const MARKS_LAST: u32 = DASH_FIRST + 4;

/// How tall a tick stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TickHeight {
    Short = 0,
    Quarter = 1,
    Last = 2,
}

impl TickHeight {
    /// The height as a share of the font size, as the panel's ticks
    /// stand 7, 10 and 12 px on a 12 px mark.
    pub fn share(self) -> f32 {
        match self {
            TickHeight::Short => 0.45,
            TickHeight::Quarter => 0.65,
            TickHeight::Last => 0.85,
        }
    }
}

/// One tick: its height, and its level, 0 for unlit or 1 to 4 for lit.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Tick {
    pub height: TickHeight,
    pub level: u8,
}

impl Tick {
    /// The tick lights in the fill color.
    pub fn lit(self) -> bool {
        self.level > 0
    }

    fn state(self) -> u32 {
        self.height as u32 * 5 + u32::from(self.level.min(4))
    }

    fn of_state(state: u32) -> Tick {
        let height = match state / 5 {
            0 => TickHeight::Short,
            1 => TickHeight::Quarter,
            _ => TickHeight::Last,
        };
        Tick {
            height,
            level: (state % 5) as u8,
        }
    }

    /// How strongly the tick draws in its cell's color, beside `other`,
    /// the other tick of the cell. A lit tick ramps from 0.475 to full,
    /// as the panel's lit ticks ramp from 0.3 toward your value. An unlit
    /// tick beside a lit one draws at a fifth, as the panel draws an
    /// unlit tick, since its cell takes the fill color. An unlit cell
    /// takes the dim color and draws whole.
    pub fn strength(self, other: Tick) -> f32 {
        if self.lit() {
            0.3 + 0.7 * f32::from(self.level.min(4)) / 4.0
        } else if other.lit() {
            0.2
        } else {
            1.0
        }
    }
}

/// What one mark cell draws.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mark {
    /// Two ticks, left and right.
    Ticks { left: Tick, right: Tick },
    /// A dash full by this many quarters, from 0 to 4.
    Dash(u8),
}

/// The character of a tick cell.
pub fn tick_char(left: Tick, right: Tick) -> char {
    let n = MARKS_FIRST + left.state() * TICK_STATES + right.state();
    char::from_u32(n).unwrap_or(' ')
}

/// The character of a dash full by `quarters`, from 0 to 4.
pub fn dash_char(quarters: u8) -> char {
    char::from_u32(DASH_FIRST + u32::from(quarters.min(4))).unwrap_or(' ')
}

/// What `c` draws, or None for a character that is not a mark.
pub fn mark_of(c: char) -> Option<Mark> {
    let n = c as u32;
    if !(MARKS_FIRST..=MARKS_LAST).contains(&n) {
        return None;
    }
    if n >= DASH_FIRST {
        return Some(Mark::Dash((n - DASH_FIRST) as u8));
    }
    let at = n - MARKS_FIRST;
    Some(Mark::Ticks {
        left: Tick::of_state(at / TICK_STATES),
        right: Tick::of_state(at % TICK_STATES),
    })
}

/// The plain line a copy of `c` takes, or None for a character that is
/// not a mark: `│` for a tick cell with a lit tick and `╷` for an unlit
/// one, `━` for a full dash, `╸` for a part full one and `─` for an
/// empty one.
pub fn plain_mark(c: char) -> Option<char> {
    Some(match mark_of(c)? {
        Mark::Ticks { left, right } if left.lit() || right.lit() => '│',
        Mark::Ticks { .. } => '╷',
        Mark::Dash(4) => '━',
        Mark::Dash(0) => '─',
        Mark::Dash(_) => '╸',
    })
}

/// `text` with every mark as its plain line.
pub fn plain_marks(text: &str) -> String {
    text.chars().map(|c| plain_mark(c).unwrap_or(c)).collect()
}

/// The tick cells of a bar `width` cells wide at `fraction`, two ticks to
/// a cell, as the panel's Ticks fill: at least one tick lit for any value
/// above 0, brighter toward the last lit tick, which stands tallest, and
/// taller ticks at each quarter, lit or not. Each cell says whether it
/// draws in the fill color, which a cell with a lit tick does.
pub fn tick_cells(fraction: f64, width: usize) -> Vec<(char, bool)> {
    let count = width * 2;
    let lit = if fraction <= 0.0 {
        0
    } else {
        ((fraction.min(1.0) * count as f64).round() as usize).max(1)
    };
    let quarter = |i: usize| (1..=3).any(|q| i == (q * count + 2) / 4);
    let tick = |i: usize| {
        let height = if i + 1 == lit {
            TickHeight::Last
        } else if quarter(i) {
            TickHeight::Quarter
        } else {
            TickHeight::Short
        };
        // Four steps of brightness up to the value, the last the full.
        let level = if i < lit {
            (4 * (i + 1)).div_ceil(lit).clamp(1, 4) as u8
        } else {
            0
        };
        Tick { height, level }
    };
    (0..width)
        .map(|cell| {
            let (left, right) = (tick(cell * 2), tick(cell * 2 + 1));
            (tick_char(left, right), left.lit())
        })
        .collect()
}

/// The dash cells of a bar `width` cells wide at `fraction`, the last lit
/// dash full a quarter at a time. Each cell says whether it draws in the
/// fill color.
pub fn dash_cells(fraction: f64, width: usize) -> Vec<(char, bool)> {
    let at = fraction.clamp(0.0, 1.0) * width as f64;
    (0..width)
        .map(|i| {
            let part = (at - i as f64).clamp(0.0, 1.0);
            let quarters = (part * 4.0).round() as u8;
            (dash_char(quarters), quarters > 0)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ticks_of(c: char) -> (Tick, Tick) {
        match mark_of(c) {
            Some(Mark::Ticks { left, right }) => (left, right),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn every_mark_reads_back_and_copies_as_a_line() {
        for l in 0..TICK_STATES {
            for r in 0..TICK_STATES {
                let (left, right) = (Tick::of_state(l), Tick::of_state(r));
                let c = tick_char(left, right);
                assert_eq!(mark_of(c), Some(Mark::Ticks { left, right }));
                let lit = left.lit() || right.lit();
                assert_eq!(plain_mark(c), Some(if lit { '│' } else { '╷' }));
            }
        }
        let dashes: String = (0..=4)
            .map(dash_char)
            .map(|c| plain_mark(c).unwrap())
            .collect();
        assert_eq!(dashes, "─╸╸╸━");
        assert_eq!(mark_of('a'), None);
        assert_eq!(mark_of(char::from_u32(MARKS_LAST + 1).unwrap()), None);
        assert_eq!(plain_marks("hp ab"), "hp ab");
    }

    #[test]
    fn ticks_fill_two_to_a_cell_brighter_toward_the_tallest_at_the_value() {
        // 24 cells hold 48 ticks. Half full lights 24, so the twelfth
        // cell holds the tallest tick and the thirteenth starts the
        // unlit part, its quarter tick taller.
        let cells = tick_cells(0.5, 24);
        assert_eq!(cells.len(), 24);
        assert!(cells[..12].iter().all(|&(_, full)| full));
        assert!(cells[12..].iter().all(|&(_, full)| !full));
        let (left, right) = ticks_of(cells[11].0);
        assert_eq!(
            (left.height, right.height),
            (TickHeight::Short, TickHeight::Last)
        );
        assert_eq!(right.level, 4);
        assert_eq!(ticks_of(cells[0].0).0.level, 1);
        assert_eq!(ticks_of(cells[6].0).0.height, TickHeight::Quarter);
        let (left, _) = ticks_of(cells[12].0);
        assert_eq!((left.height, left.level), (TickHeight::Quarter, 0));
        // The levels never fall toward the value.
        let levels: Vec<u8> = cells[..12]
            .iter()
            .flat_map(|&(c, _)| {
                let (l, r) = ticks_of(c);
                [l.level, r.level]
            })
            .collect();
        assert!(levels.windows(2).all(|w| w[0] <= w[1]), "{levels:?}");

        // An odd count leaves the right tick of the last lit cell unlit,
        // at its own height and drawn at a fifth, not a stub.
        let odd = tick_cells(0.5, 5);
        let (left, right) = ticks_of(odd[2].0);
        assert_eq!((left.height, left.level), (TickHeight::Last, 4));
        assert!(!right.lit());
        // Ten ticks have their quarters at 3, 5 and 8, so tick 5 stands
        // at the quarter height, lit or not.
        assert_eq!(right.height, TickHeight::Quarter);
        assert!((right.strength(left) - 0.2).abs() < 1e-6);
        assert!((left.strength(right) - 1.0).abs() < 1e-6);

        // Any value above 0 lights a tick, and 0 lights none.
        assert!(tick_cells(0.001, 10)[0].1);
        assert!(tick_cells(0.0, 10).iter().all(|&(_, full)| !full));
    }

    #[test]
    fn a_tick_keeps_its_height_as_the_value_moves_apart_from_the_tallest() {
        let heights = |fraction: f64| -> Vec<TickHeight> {
            tick_cells(fraction, 12)
                .iter()
                .flat_map(|&(c, _)| {
                    let (l, r) = ticks_of(c);
                    [l.height, r.height]
                })
                .collect()
        };
        let resting: Vec<TickHeight> = heights(0.0);
        for pct in [0.13, 0.25, 0.5, 0.77, 1.0] {
            let now = heights(pct);
            let tallest = now.iter().filter(|&&h| h == TickHeight::Last).count();
            assert_eq!(tallest, 1);
            for (i, (a, b)) in resting.iter().zip(&now).enumerate() {
                assert!(a == b || *b == TickHeight::Last, "tick {i} at {pct}");
            }
        }
    }

    #[test]
    fn dashes_fill_a_quarter_at_a_time() {
        let cells = dash_cells(0.3, 10);
        let quarters: Vec<u8> = cells
            .iter()
            .map(|&(c, _)| match mark_of(c) {
                Some(Mark::Dash(q)) => q,
                other => panic!("{other:?}"),
            })
            .collect();
        assert_eq!(quarters, [4, 4, 4, 0, 0, 0, 0, 0, 0, 0]);
        let part: Vec<u8> = dash_cells(0.35, 10)
            .iter()
            .map(|&(c, _)| match mark_of(c) {
                Some(Mark::Dash(q)) => q,
                _ => 9,
            })
            .collect();
        assert_eq!(&part[..4], [4, 4, 4, 2]);
        assert!(dash_cells(0.35, 10)[3].1);
        assert!(!dash_cells(0.35, 10)[4].1);
    }
}
