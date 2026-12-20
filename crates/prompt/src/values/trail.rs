//! The recent past of your vitals, for the `spark` format. Each Char.Vitals
//! packet lands in a slot of [`SLOT_SECS`] seconds by the time it came, the
//! last packet of a slot winning, and the trail keeps the newest
//! [`SLOTS`] slots. A slot no packet reached holds the slot before it, as
//! the game sends Char.Vitals only when a vital changes or a pulse ends.

// A slot count is small, so it is exact as f64.
#![allow(clippy::cast_precision_loss)]

use std::collections::VecDeque;

/// The seconds one slot covers, one cell of a spark.
pub const SLOT_SECS: i64 = 4;
/// The most slots the trail keeps, four minutes.
pub const SLOTS: usize = 60;

/// Health, mana and moves, each a share of its max, by slot.
#[derive(Debug, Clone, Default)]
pub struct Trail {
    slots: VecDeque<(i64, [Option<f64>; 3])>,
}

/// Which vital a trail reads.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Vital {
    Hp = 0,
    Mana = 1,
    Move = 2,
}

impl Vital {
    /// The vital a catalog name names.
    pub fn of(name: &str) -> Option<Vital> {
        match name {
            "hp" => Some(Vital::Hp),
            "mana" => Some(Vital::Mana),
            "move" => Some(Vital::Move),
            _ => None,
        }
    }
}

impl Trail {
    /// Keep the shares of a packet that came at `secs`, Unix seconds.
    pub fn note(&mut self, secs: i64, shares: [Option<f64>; 3]) {
        let slot = secs.div_euclid(SLOT_SECS);
        match self.slots.back_mut() {
            Some((last, kept)) if *last == slot => {
                for (k, s) in kept.iter_mut().zip(shares) {
                    if s.is_some() {
                        *k = s;
                    }
                }
                return;
            }
            // A packet from before the last slot, such as after a clock
            // change, starts the trail again.
            Some((last, _)) if *last > slot => self.slots.clear(),
            _ => {}
        }
        self.slots.push_back((slot, shares));
        let first = slot - SLOTS as i64 + 1;
        while self.slots.front().is_some_and(|(s, _)| *s < first) {
            self.slots.pop_front();
        }
    }

    /// The last `cells` slots of `vital`, oldest first, up to the newest
    /// slot a packet reached. A slot no packet reached holds the one
    /// before it. Fewer when the trail is younger.
    pub fn recent(&self, vital: Vital, cells: usize) -> Vec<f64> {
        let mut out: Vec<f64> = Vec::new();
        let mut held: Option<(i64, f64)> = None;
        for &(slot, shares) in &self.slots {
            let share = shares[vital as usize];
            if let Some((at, value)) = held {
                for _ in at + 1..slot {
                    out.push(value);
                }
            }
            let now = share.or(held.map(|(_, v)| v));
            if let Some(v) = now {
                out.push(v);
                held = Some((slot, v));
            }
        }
        let skip = out.len().saturating_sub(cells);
        out.split_off(skip)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_slot_keeps_its_last_packet_and_a_gap_holds_the_value_before() {
        let mut trail = Trail::default();
        trail.note(100, [Some(1.0), Some(0.5), None]);
        trail.note(101, [Some(0.9), None, None]);
        // 100 and 101 share a slot, 112 is three slots on.
        trail.note(112, [Some(0.4), None, Some(1.0)]);
        assert_eq!(trail.recent(Vital::Hp, 10), [0.9, 0.9, 0.9, 0.4]);
        assert_eq!(trail.recent(Vital::Mana, 10), [0.5, 0.5, 0.5, 0.5]);
        assert_eq!(trail.recent(Vital::Move, 10), [1.0]);
        assert_eq!(trail.recent(Vital::Hp, 2), [0.9, 0.4]);
    }

    #[test]
    fn the_trail_keeps_four_minutes_and_starts_again_when_time_goes_back() {
        let mut trail = Trail::default();
        for i in 0..100 {
            trail.note(i * SLOT_SECS, [Some(i as f64 / 100.0), None, None]);
        }
        assert_eq!(trail.recent(Vital::Hp, 200).len(), SLOTS);
        trail.note(0, [Some(0.2), None, None]);
        assert_eq!(trail.recent(Vital::Hp, 200), [0.2]);
        assert_eq!(Vital::of("move"), Some(Vital::Move));
        assert_eq!(Vital::of("gold"), None);
    }
}
