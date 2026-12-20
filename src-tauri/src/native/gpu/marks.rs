//! The ticks and dashes of a prompt bar, drawn as coverage into the atlas
//! in place of a font glyph. `vosh_prompt::marks` names each cell, and the
//! Vosh Marks face the page ships draws the same shapes from the same
//! shares of the font size and the cell, so the two renderers agree.

use vosh_prompt::marks::Mark;

/// How far below the baseline a tick starts, as a share of the font size.
const TICK_FOOT: f32 = 0.12;
/// A tick's width as a share of the font size, at least one pixel.
const TICK_W: f32 = 0.12;
/// The gap after a dash as a share of the font size, at least one pixel.
const DASH_GAP: f32 = 0.14;
/// A full dash's thickness and the thin rest of a part full one.
const DASH_THICK: f32 = 0.2;
const DASH_THIN: f32 = 0.07;
/// The dash's middle above the baseline.
const DASH_MID: f32 = 0.3;

/// The coverage of `mark` in a cell `cell_w` wide and `cell_h` tall, its
/// baseline `baseline` rows down, for a font `px` pixels tall: one byte a
/// pixel, row by row.
pub(super) fn mark_coverage(
    mark: Mark,
    cell_w: u32,
    cell_h: u32,
    baseline: u32,
    px: f32,
) -> Vec<u8> {
    let (w, h) = (cell_w as usize, cell_h as usize);
    let mut cov = vec![0u8; w * h];
    let base = baseline as f32;
    let cw = cell_w as f32;
    match mark {
        Mark::Ticks { left, right } => {
            let tick_w = (TICK_W * px).max(1.0);
            let foot = base + TICK_FOOT * px;
            // Each tick at its own strength, so the lit ticks brighten
            // toward your value and an unlit one beside them stays dim.
            for (center, tick, other) in [(0.25 * cw, left, right), (0.75 * cw, right, left)] {
                let top = foot - tick.height.share() * px;
                let x0 = center - tick_w / 2.0;
                let strength = tick.strength(other);
                fill_at(&mut cov, w, h, (x0, x0 + tick_w, top, foot), strength);
            }
        }
        Mark::Dash(quarters) => {
            let end = (cw - (DASH_GAP * px).max(1.0)).max(1.0);
            let mid = base - DASH_MID * px;
            let thick = (DASH_THICK * px).max(1.0);
            let thin = (DASH_THIN * px).max(1.0);
            let lit = end * f32::from(quarters.min(4)) / 4.0;
            if quarters == 0 || quarters >= 4 {
                fill(
                    &mut cov,
                    w,
                    h,
                    0.0,
                    end,
                    mid - thick / 2.0,
                    mid + thick / 2.0,
                );
            } else {
                fill(
                    &mut cov,
                    w,
                    h,
                    0.0,
                    lit,
                    mid - thick / 2.0,
                    mid + thick / 2.0,
                );
                fill(&mut cov, w, h, lit, end, mid - thin / 2.0, mid + thin / 2.0);
            }
        }
    }
    cov
}

/// Add the rectangle from `x0` to `x1` and `y0` to `y1`, in pixels, to
/// `cov`, each pixel by how much of it the rectangle covers.
fn fill(cov: &mut [u8], w: usize, h: usize, x0: f32, x1: f32, y0: f32, y1: f32) {
    fill_at(cov, w, h, (x0, x1, y0, y1), 1.0);
}

/// [`fill`] with the coverage times `strength`, from 0 to 1.
fn fill_at(cov: &mut [u8], w: usize, h: usize, rect: (f32, f32, f32, f32), strength: f32) {
    let (x0, x1, y0, y1) = rect;
    let span = |a: f32, b: f32, at: usize| (b.min(at as f32 + 1.0) - a.max(at as f32)).max(0.0);
    let (r0, r1) = (
        y0.floor().max(0.0) as usize,
        (y1.ceil().max(0.0) as usize).min(h),
    );
    let (c0, c1) = (
        x0.floor().max(0.0) as usize,
        (x1.ceil().max(0.0) as usize).min(w),
    );
    for row in r0..r1 {
        let dy = span(y0, y1, row);
        for col in c0..c1 {
            let a = span(x0, x1, col) * dy * strength;
            let px = &mut cov[row * w + col];
            *px = (f32::from(*px) + a * 255.0).round().min(255.0) as u8;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use vosh_prompt::marks::{dash_char, mark_of, tick_char, Tick, TickHeight};

    fn inked_rows(cov: &[u8], w: usize, col: usize) -> usize {
        cov.chunks_exact(w).filter(|row| row[col] > 0).count()
    }

    #[test]
    fn two_ticks_stand_in_a_cell_at_their_heights() {
        // A 17 px cell, 34 tall, baseline 26, a 28 px font: Retina at 14.
        let short = Tick {
            height: TickHeight::Short,
            level: 1,
        };
        let last = Tick {
            height: TickHeight::Last,
            level: 4,
        };
        let cov = mark_coverage(mark_of(tick_char(short, last)).unwrap(), 17, 34, 26, 28.0);
        let short_rows = inked_rows(&cov, 17, 4);
        let last_rows = inked_rows(&cov, 17, 12);
        assert!((12..=15).contains(&short_rows), "{short_rows}");
        assert!((23..=26).contains(&last_rows), "{last_rows}");
        // The middle of the cell stays clear between the two ticks.
        assert_eq!(inked_rows(&cov, 17, 8), 0);
        // The dimmer lit tick draws fainter than the one at the value.
        let peak = |col: usize| cov.chunks_exact(17).map(|row| row[col]).max().unwrap();
        assert!(peak(4) < peak(12), "{} {}", peak(4), peak(12));
        // An unlit tick beside a lit one draws at a fifth, at its height.
        let unlit = Tick {
            height: TickHeight::Short,
            level: 0,
        };
        let cov = mark_coverage(mark_of(tick_char(last, unlit)).unwrap(), 17, 34, 26, 28.0);
        let faint = cov.chunks_exact(17).map(|row| row[12]).max().unwrap();
        assert!((40..=60).contains(&faint), "{faint}");
        assert!((12..=15).contains(&inked_rows(&cov, 17, 12)));
    }

    #[test]
    fn a_dash_leaves_a_gap_and_a_part_dash_thins_past_its_fill() {
        let full = mark_coverage(mark_of(dash_char(4)).unwrap(), 17, 34, 26, 28.0);
        assert!(inked_rows(&full, 17, 0) >= 5);
        assert_eq!(inked_rows(&full, 17, 16), 0);
        let half = mark_coverage(mark_of(dash_char(2)).unwrap(), 17, 34, 26, 28.0);
        assert!(inked_rows(&half, 17, 2) >= 5);
        assert!(inked_rows(&half, 17, 11) <= 3);
        assert!(inked_rows(&half, 17, 11) >= 1);
    }
}
