//! The cells a `ticks` or `dashes` bar draws, which no font holds. Each
//! is a character of the second private use plane, which no font Vosh
//! ships uses. The Mac renderer draws each one itself, and the page draws
//! them from the small Vosh Marks face it ships after the terminal font,
//! so both draw the same shapes, as close together as the ticks and
//! dashes of the panel. Copied text takes the plain lines of
//! [`plain_mark`] in their place.
//!
//! A tick cell holds two ticks, and a tick is one of four heights: a stub
//! for an empty tick in a cell with a full one, a short tick, a taller one
//! at each quarter of the bar, and the tallest at the last full tick. A
//! dash cell holds one dash and a gap, full, empty, or full a quarter at
//! a time, the rest of a part full dash a thin line.

// A bar holds at most a few dozen cells, so a count is exact as f64.
#![allow(clippy::cast_precision_loss)]

/// The first character of the marks.
pub const MARKS_FIRST: u32 = 0x10_0000;
/// The first dash. The 32 before it are the tick cells.
const DASH_FIRST: u32 = MARKS_FIRST + 32;
/// The last character of the marks.
pub const MARKS_LAST: u32 = DASH_FIRST + 4;

/// How tall a tick stands, from the stub to the tallest.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TickHeight {
    Stub = 0,
    Short = 1,
    Quarter = 2,
    Last = 3,
}

impl TickHeight {
    /// The height as a share of the font size, as the panel's ticks
    /// stand 7, 10 and 12 px on a 12 px mark.
    pub fn share(self) -> f32 {
        match self {
            TickHeight::Stub => 0.12,
            TickHeight::Short => 0.45,
            TickHeight::Quarter => 0.65,
            TickHeight::Last => 0.85,
        }
    }

    fn from_bits(bits: u32) -> TickHeight {
        match bits & 3 {
            0 => TickHeight::Stub,
            1 => TickHeight::Short,
            2 => TickHeight::Quarter,
            _ => TickHeight::Last,
        }
    }
}

/// What one mark cell draws.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mark {
    /// Two ticks, left and right. `full` tells a cell drawn in the fill
    /// color from an empty one, which only copied text needs.
    Ticks {
        left: TickHeight,
        right: TickHeight,
        full: bool,
    },
    /// A dash full by this many quarters, from 0 to 4.
    Dash(u8),
}

/// The character of a tick cell.
pub fn tick_char(left: TickHeight, right: TickHeight, full: bool) -> char {
    let n = MARKS_FIRST + u32::from(full) * 16 + (left as u32) * 4 + right as u32;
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
    let at = n - MARKS_FIRST;
    if at >= 32 {
        return Some(Mark::Dash((at - 32) as u8));
    }
    Some(Mark::Ticks {
        left: TickHeight::from_bits(at >> 2),
        right: TickHeight::from_bits(at),
        full: at >= 16,
    })
}

/// The plain line a copy of `c` takes, or None for a character that is
/// not a mark: `│` for a full tick cell and `╷` for an empty one, `━` for
/// a full dash, `╸` for a part full one and `─` for an empty one.
pub fn plain_mark(c: char) -> Option<char> {
    Some(match mark_of(c)? {
        Mark::Ticks { full: true, .. } => '│',
        Mark::Ticks { full: false, .. } => '╷',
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
/// above 0, the tallest at the last lit tick, taller ticks at each
/// quarter. Each cell says whether it draws in the fill color.
pub fn tick_cells(fraction: f64, width: usize) -> Vec<(char, bool)> {
    let count = width * 2;
    let lit = if fraction <= 0.0 {
        0
    } else {
        ((fraction.min(1.0) * count as f64).round() as usize).max(1)
    };
    let quarter = |i: usize| (1..=3).any(|q| i == (q * count + 2) / 4);
    let height = |i: usize, stub: bool| {
        if i < lit && i + 1 == lit {
            TickHeight::Last
        } else if stub {
            TickHeight::Stub
        } else if quarter(i) {
            TickHeight::Quarter
        } else {
            TickHeight::Short
        }
    };
    (0..width)
        .map(|cell| {
            let (l, r) = (cell * 2, cell * 2 + 1);
            let full = l < lit;
            // An empty tick beside a full one stands as a stub, since the
            // cell draws in one color.
            let left = height(l, false);
            let right = height(r, full && r >= lit);
            (tick_char(left, right, full), full)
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

    #[test]
    fn every_mark_reads_back_and_copies_as_a_line() {
        for full in [false, true] {
            for l in 0..4 {
                for r in 0..4 {
                    let (left, right) = (TickHeight::from_bits(l), TickHeight::from_bits(r));
                    let c = tick_char(left, right, full);
                    assert_eq!(mark_of(c), Some(Mark::Ticks { left, right, full }));
                    assert_eq!(plain_mark(c), Some(if full { '│' } else { '╷' }));
                }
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
    fn ticks_fill_two_to_a_cell_with_the_tallest_at_the_value() {
        // 24 cells hold 48 ticks. Half full lights 24, so the twelfth
        // cell holds the tallest tick and the thirteenth starts the empty
        // part, its quarter tick taller.
        let cells = tick_cells(0.5, 24);
        assert_eq!(cells.len(), 24);
        assert!(cells[..12].iter().all(|&(_, full)| full));
        assert!(cells[12..].iter().all(|&(_, full)| !full));
        assert_eq!(
            mark_of(cells[11].0),
            Some(Mark::Ticks {
                left: TickHeight::Short,
                right: TickHeight::Last,
                full: true
            })
        );
        assert_eq!(
            mark_of(cells[6].0),
            Some(Mark::Ticks {
                left: TickHeight::Quarter,
                right: TickHeight::Short,
                full: true
            })
        );
        // An odd count leaves the right tick of the last full cell empty,
        // a stub beside the tallest.
        let odd = tick_cells(0.5, 5);
        assert_eq!(
            mark_of(odd[2].0),
            Some(Mark::Ticks {
                left: TickHeight::Last,
                right: TickHeight::Stub,
                full: true
            })
        );
        // Any value above 0 lights a tick, and 0 lights none.
        assert!(tick_cells(0.001, 10)[0].1);
        assert!(tick_cells(0.0, 10).iter().all(|&(_, full)| !full));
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
