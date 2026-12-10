//! The switches that turn back on their own: a group or a trigger you
//! turned on or off for a time, or for the connection, with `#group` or
//! `#trigger`. Each holds the command that puts it back. The session
//! loop runs the ones whose time has come, and the end of a connection
//! runs the rest, so nothing you switched for a while stays that way.

use std::time::Duration;

use tokio::time::Instant;

/// How long a switch holds before it turns back.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Hold {
    For(Duration),
    /// Until the connection ends.
    Session,
}

impl Hold {
    /// `30`, `30s`, `5m` or `2h`, or `session`. None for anything else,
    /// and for no time at all.
    pub(crate) fn parse(word: &str) -> Option<Self> {
        let word = word.to_ascii_lowercase();
        if word == "session" {
            return Some(Self::Session);
        }
        let (digits, unit) = match word.char_indices().find(|(_, c)| !c.is_ascii_digit()) {
            Some((at, _)) => word.split_at(at),
            None => (word.as_str(), "s"),
        };
        let per = match unit {
            "s" => 1,
            "m" => 60,
            "h" => 3600,
            _ => return None,
        };
        let secs = digits.parse::<u64>().ok()?.checked_mul(per)?;
        (secs > 0).then(|| Self::For(Duration::from_secs(secs)))
    }

    /// The end of a message that says when `back`, `on` or `off`, comes.
    pub(crate) fn says(self, back: &str) -> String {
        match self {
            Self::Session => format!("back {back} when you disconnect"),
            Self::For(d) => {
                let secs = d.as_secs();
                let time = match (secs / 3600, secs / 60 % 60, secs % 60) {
                    (0, 0, s) => format!("{s}s"),
                    (0, m, 0) => format!("{m}m"),
                    (0, m, s) => format!("{m}m {s}s"),
                    (h, 0, _) => format!("{h}h"),
                    (h, m, _) => format!("{h}h {m}m"),
                };
                format!("back {back} in {time}")
            }
        }
    }
}

#[derive(Debug, Clone)]
struct Switch {
    /// What it switched, so a new switch of the same thing replaces it.
    key: String,
    /// The command that puts it back.
    back: String,
    /// When it turns back, None for the end of the connection.
    until: Option<Instant>,
}

/// The switches of one connection that wait to turn back.
#[derive(Debug, Clone, Default)]
pub(crate) struct Switches(Vec<Switch>);

impl Switches {
    /// Keep `back` to run when `hold` is over, in place of any switch
    /// that waits under `key`.
    pub(crate) fn hold(&mut self, key: &str, back: String, hold: Hold, now: Instant) {
        self.forget(key);
        self.0.push(Switch {
            key: key.to_string(),
            back,
            until: match hold {
                Hold::For(d) => Some(now + d),
                Hold::Session => None,
            },
        });
    }

    /// You switched `key` for good, so nothing turns it back.
    pub(crate) fn forget(&mut self, key: &str) {
        self.0.retain(|s| s.key != key);
    }

    /// The commands whose time has come at `now`, taken out.
    pub(crate) fn take_due(&mut self, now: Instant) -> Vec<String> {
        let (due, wait) = std::mem::take(&mut self.0)
            .into_iter()
            .partition(|s| s.until.is_some_and(|at| at <= now));
        self.0 = wait;
        due.into_iter().map(|s| s.back).collect()
    }

    /// Every command that waits, taken out, as the connection ends.
    pub(crate) fn take_all(&mut self) -> Vec<String> {
        std::mem::take(&mut self.0)
            .into_iter()
            .map(|s| s.back)
            .collect()
    }
}

/// The most commands `#delay` holds at one time for a connection.
pub(crate) const DELAYS_MAX: usize = 100;

/// A command `#delay` holds, with who asked for it, so it runs later
/// with the rights its line had.
#[derive(Debug, Clone)]
pub(crate) struct Delay {
    pub(crate) at: Instant,
    pub(crate) from: crate::input::LineFrom,
    pub(crate) command: String,
}

/// The commands of one connection that `#delay` holds. They go with
/// the connection and never run after it.
#[derive(Debug, Clone, Default)]
pub(crate) struct Delays(Vec<Delay>);

impl Delays {
    /// Hold `delay`, or give it back when the list is full.
    pub(crate) fn hold(&mut self, delay: Delay) -> Result<(), Delay> {
        if self.0.len() >= DELAYS_MAX {
            return Err(delay);
        }
        self.0.push(delay);
        Ok(())
    }

    /// The commands whose time has come at `now`, taken out, in the
    /// order they come due.
    pub(crate) fn take_due(&mut self, now: Instant) -> Vec<Delay> {
        let (mut due, wait): (Vec<_>, Vec<_>) = std::mem::take(&mut self.0)
            .into_iter()
            .partition(|d| d.at <= now);
        self.0 = wait;
        due.sort_by_key(|d| d.at);
        due
    }

    /// Each command that waits, soonest first.
    pub(crate) fn waiting(&self) -> Vec<&Delay> {
        let mut all: Vec<&Delay> = self.0.iter().collect();
        all.sort_by_key(|d| d.at);
        all
    }

    /// Drop every command that waits, and say how many there were.
    pub(crate) fn clear(&mut self) -> usize {
        std::mem::take(&mut self.0).len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_hold_reads_seconds_minutes_hours_and_session() {
        let secs = |n| Some(Hold::For(Duration::from_secs(n)));
        assert_eq!(Hold::parse("30"), secs(30));
        assert_eq!(Hold::parse("30s"), secs(30));
        assert_eq!(Hold::parse("5M"), secs(300));
        assert_eq!(Hold::parse("2h"), secs(7200));
        assert_eq!(Hold::parse("session"), Some(Hold::Session));
        for bad in ["", "0", "soon", "5d", "-3", "m"] {
            assert_eq!(Hold::parse(bad), None, "{bad}");
        }
        assert_eq!(
            Hold::For(Duration::from_secs(90)).says("on"),
            "back on in 1m 30s"
        );
        assert_eq!(Hold::Session.says("off"), "back off when you disconnect");
    }

    #[test]
    fn a_switch_turns_back_once_and_a_new_one_takes_its_place() {
        let now = Instant::now();
        let mut s = Switches::default();
        s.hold(
            "group:fight",
            "#group fight off".into(),
            Hold::For(Duration::from_secs(30)),
            now,
        );
        s.hold("group:heal", "#group heal on".into(), Hold::Session, now);
        // The same group again waits under one switch, with the new time.
        s.hold(
            "group:fight",
            "#group fight off".into(),
            Hold::For(Duration::from_secs(5)),
            now,
        );
        assert_eq!(
            s.take_due(now + Duration::from_secs(4)),
            Vec::<String>::new()
        );
        assert_eq!(
            s.take_due(now + Duration::from_secs(5)),
            ["#group fight off"]
        );
        assert_eq!(
            s.take_due(now + Duration::from_secs(60)),
            Vec::<String>::new()
        );
        assert_eq!(s.take_all(), ["#group heal on"]);
        // A switch for good leaves nothing to turn back.
        s.hold(
            "trigger:/tells",
            "#trigger tells on".into(),
            Hold::Session,
            now,
        );
        s.forget("trigger:/tells");
        assert_eq!(s.take_all(), Vec::<String>::new());
    }
}
