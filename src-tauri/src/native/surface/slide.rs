//! The wheel slides the history by the pixel. The grid draws whole rows,
//! so the wheel moved the history a line at a time. Here the travel the
//! wheel sends eases in, a step a frame, and the grid shows the history
//! at each step's pixel: the next whole row back as its display offset,
//! lifted by the rest (`TermGrid::slide_to`). The surface draws the lifted
//! rows with one more under them, so no gap shows at an edge.
//!
//! The slide rests on a whole row, and reaching the tail closes the split.
//! A scroll by whole lines (a page key, the scrollbar, find, a drag) ends
//! it where that scroll left the history, and new output, which holds the
//! history still, does not.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use tokio::time::MissedTickBehavior;

use super::pointer::{load_f32, CELLS};
use super::request_redraw;
use crate::native::grid;
use crate::sessions::SessionId;

/// How quickly the history eases toward where the wheel sends it, the
/// time it takes to close about two thirds of the way. The xterm slide
/// eases alike (`EASE_MS` in src/terminal/smoothScroll.ts).
pub(crate) const EASE_MS: f64 = 45.0;

/// Time between steps, a frame of a 60 Hz display. The surface presents
/// in step with the display, so one step a frame never queues frames it
/// would wait on.
const TICK: Duration = Duration::from_micros(16_667);

/// The longest step, so a late tick moves no further than a few frames.
const MOST_MS: f64 = 64.0;

/// The wheel travel still to go and the way it last went. Pure, so the
/// tests step it without a clock or a grid.
#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub(crate) struct Glide {
    /// Physical pixels still to travel, back into the history when
    /// positive.
    remaining: f64,
    /// The last travel went back into the history.
    back: bool,
}

impl Glide {
    /// Add `px` of wheel travel, back into the history when positive.
    pub(crate) fn add(&mut self, px: f64) {
        if !px.is_finite() || px.abs() < f64::EPSILON {
            return;
        }
        self.remaining += px;
        self.back = px > 0.0;
    }

    /// One step `dt_ms` after the last, from `at` pixels back of the
    /// tail, with `max` pixels of history and rows `cell_h` tall. Returns
    /// where the history shows now and whether it rests there.
    pub(crate) fn step(&mut self, dt_ms: f64, at: f64, max: f64, cell_h: f64) -> (f64, bool) {
        let target = (at + self.remaining).clamp(0.0, max);
        let left = target - at;
        let ease = 1.0 - (-dt_ms.clamp(0.0, MOST_MS) / EASE_MS).exp();
        let moved = if (left * (1.0 - ease)).abs() < 0.5 {
            left
        } else {
            left * ease
        };
        let now = at + moved;
        self.remaining = left - moved;
        if self.remaining.abs() >= f64::EPSILON {
            return (now, false);
        }
        self.remaining = 0.0;
        // A trackpad or a fine wheel can leave the history between two
        // rows. It settles on the next row the way it went, so it rests
        // on a whole row, and a slide toward the tail reaches it.
        if cell_h > 0.0 {
            let rows = now / cell_h;
            if (rows - rows.round()).abs() > 1e-6 {
                let row = if self.back { rows.ceil() } else { rows.floor() };
                self.remaining = (row * cell_h).clamp(0.0, max) - now;
                return (now, false);
            }
        }
        (now, true)
    }
}

/// The slide in flight: its travel, the grid it moves, what it last
/// knew of that grid, and whether a timer steps it.
struct State {
    glide: Glide,
    session: Option<SessionId>,
    /// The grid's count of other scrolls when the slide began.
    moves: u64,
    /// The row height the slide counts in.
    cell_h: f64,
    last: Option<Instant>,
    running: bool,
}

static STATE: Mutex<State> = Mutex::new(State {
    glide: Glide {
        remaining: 0.0,
        back: false,
    },
    session: None,
    moves: 0,
    cell_h: 0.0,
    last: None,
    running: false,
});

/// Slide the history of `session` by `px` physical pixels, back into it
/// when positive.
pub(crate) fn wheel(session: SessionId, px: f64) {
    let cell_h = f64::from(load_f32(&CELLS.cell_h, 0.0));
    if cell_h <= 0.0 {
        return;
    }
    let Some(moves) = grid::with_grid_mut(session, |g| g.moves()) else {
        return;
    };
    let Ok(mut st) = STATE.lock() else {
        return;
    };
    // Another grid, another row height, or a scroll some other way since
    // the last slide: start from where the history shows now. A grid a
    // slide left partway, as when you switch sessions during a trackpad's
    // glide, rests on a whole row.
    if st.session != Some(session) || st.moves != moves || (st.cell_h - cell_h).abs() > 1e-6 {
        if let Some(old) = st.session.filter(|old| *old != session) {
            grid::with_grid_mut(old, |g| {
                if g.slide() > 0.0 {
                    g.end_slide();
                }
            });
        }
        st.glide = Glide::default();
        st.session = Some(session);
        st.moves = moves;
        st.cell_h = cell_h;
    }
    st.glide.add(px);
    if st.running {
        return;
    }
    st.running = true;
    st.last = None;
    drop(st);
    tauri::async_runtime::spawn(async {
        let mut ticks = tokio::time::interval(TICK);
        ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            ticks.tick().await;
            if !step() {
                break;
            }
        }
    });
}

/// One step of the slide in flight, and a frame to show it. False once
/// it rests or ends.
// Display offsets are far inside f64's exact-integer range.
#[allow(clippy::cast_precision_loss)]
fn step() -> bool {
    let Ok(mut st) = STATE.lock() else {
        return false;
    };
    let Some(session) = st.session else {
        st.running = false;
        return false;
    };
    let now = Instant::now();
    let dt = st.last.map_or(TICK.as_secs_f64() * 1000.0, |t| {
        now.duration_since(t).as_secs_f64() * 1000.0
    });
    st.last = Some(now);
    let (cell_h, moves) = (st.cell_h, st.moves);
    let shown = grid::shown() == session;
    // The rows changed height without the grid changing size, as on a
    // move to a display of another scale.
    let resized = (f64::from(load_f32(&CELLS.cell_h, 0.0)) - cell_h).abs() > 1e-6;
    let mut glide = st.glide;
    let going = grid::with_grid_mut(session, |g| {
        if !shown || resized {
            // Another session shows now, or the rows changed height. The
            // history rests on a whole row.
            g.end_slide();
            return false;
        }
        // You scrolled some other way, which ended the slide.
        if g.moves() != moves {
            return false;
        }
        let max = g.scrollback_len() as f64 * cell_h;
        let (at, rest) = glide.step(dt, g.slide_back(cell_h), max, cell_h);
        g.slide_to(at, cell_h);
        !rest
    })
    .unwrap_or(false);
    st.glide = glide;
    if !going {
        st.glide = Glide::default();
        st.running = false;
        if let Some(moves) = grid::with_grid_mut(session, |g| g.moves()) {
            st.moves = moves;
        }
    }
    drop(st);
    if shown {
        request_redraw();
    }
    going
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Step `glide` a frame at a time from `at` until it rests, on 20 px
    /// rows and 1,000 rows of history. Returns each position.
    fn run(glide: &mut Glide, mut at: f64) -> Vec<f64> {
        let mut seen = Vec::new();
        for _ in 0..500 {
            let (now, rest) = glide.step(16.0, at, 20_000.0, 20.0);
            at = now;
            seen.push(at);
            if rest {
                break;
            }
        }
        seen
    }

    #[test]
    fn eases_a_notch_back_and_rests_on_a_whole_row() {
        let mut glide = Glide::default();
        glide.add(60.0);
        let seen = run(&mut glide, 400.0);
        assert!(seen.len() > 4, "eases over frames, not at once");
        assert!(seen.windows(2).all(|w| w[1] >= w[0]), "never moves back");
        assert!((seen[0] - 400.0) > 0.0 && (seen[0] - 400.0) < 20.0);
        assert!((seen.last().copied().unwrap_or(0.0) - 460.0).abs() < 1e-9);
    }

    #[test]
    fn eases_toward_the_tail_the_same_way() {
        let mut glide = Glide::default();
        glide.add(-60.0);
        let seen = run(&mut glide, 400.0);
        assert!(seen.windows(2).all(|w| w[1] <= w[0]));
        assert!((seen.last().copied().unwrap_or(0.0) - 340.0).abs() < 1e-9);
    }

    #[test]
    fn settles_on_the_next_row_the_way_it_went() {
        // A trackpad sends travel that is no whole number of rows.
        let mut glide = Glide::default();
        glide.add(7.0);
        assert!((run(&mut glide, 400.0).last().copied().unwrap_or(0.0) - 420.0).abs() < 1e-9);
        glide.add(-7.0);
        assert!((run(&mut glide, 420.0).last().copied().unwrap_or(0.0) - 400.0).abs() < 1e-9);
    }

    #[test]
    fn reaches_the_tail_from_a_few_pixels_short_of_it() {
        let mut glide = Glide::default();
        glide.add(-13.0);
        let seen = run(&mut glide, 20.0);
        assert!(seen.last().copied().unwrap_or(1.0).abs() < 1e-9);
    }

    #[test]
    fn goes_no_further_back_than_the_history() {
        let mut glide = Glide::default();
        glide.add(5_000.0);
        let seen = run(&mut glide, 19_990.0);
        assert!((seen.last().copied().unwrap_or(0.0) - 20_000.0).abs() < 1e-9);
        assert!(seen.iter().all(|&at| at <= 20_000.0));
    }

    #[test]
    fn takes_a_second_notch_from_where_the_first_is_going() {
        let mut glide = Glide::default();
        glide.add(60.0);
        let (at, _) = glide.step(16.0, 400.0, 20_000.0, 20.0);
        let (at, _) = glide.step(16.0, at, 20_000.0, 20.0);
        glide.add(60.0);
        assert!((run(&mut glide, at).last().copied().unwrap_or(0.0) - 520.0).abs() < 1e-9);
    }

    #[test]
    fn a_late_tick_moves_no_further_than_a_few_frames() {
        let mut slow = Glide::default();
        slow.add(2_000.0);
        let (late, _) = slow.step(5_000.0, 0.0, 20_000.0, 20.0);
        let mut capped = Glide::default();
        capped.add(2_000.0);
        let (most, _) = capped.step(MOST_MS, 0.0, 20_000.0, 20.0);
        assert!((late - most).abs() < 1e-9);
        assert!(late < 2_000.0);
    }

    #[test]
    fn no_travel_adds_nothing() {
        let mut glide = Glide::default();
        glide.add(0.0);
        glide.add(f64::NAN);
        assert_eq!(glide, Glide::default());
    }
}
