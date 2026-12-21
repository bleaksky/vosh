//! GMCP `Core.Ping`, which tells a dead link from a quiet one. Once the
//! game turns GMCP on, the session loop sends `Core.Ping` every
//! [`EVERY`], with the usual round trip in whole milliseconds as its body
//! when there is one. The game answers each with `Core.Ping` and no body,
//! at once in play and by its next pulse at the login screen.
//!
//! A link a drop left stuck errors on no read and no write, so the socket
//! alone can hold a dead link for minutes. Once the game answered a ping
//! on this connection, a ping that waits [`DEAD_AFTER`] with not a byte
//! from the game since it left means the link is dead, and the loop
//! closes it as a drop. A game that never answers never counts as dead,
//! since a build without `Core.Ping` stays quiet. The answers also give
//! the round trip to the game itself, which the status line and `#lag`
//! read in place of the system's.
//!
//! The game answers each ping at once and in order, so an answer goes to
//! the newest ping that waits, and the older ones count as lost, as a
//! ping the game's hot reboot swallows while it keeps your link. Matched
//! to the oldest, one lost ping would add the time between pings to
//! every reading after it.

use std::collections::VecDeque;
use std::time::Duration;

use tokio::time::Instant;
use vosh_protocol::telnet::Negotiator;

/// How often a ping goes out.
pub(crate) const EVERY: Duration = Duration::from_secs(10);

/// How long a ping waits, with nothing at all from the game, before the
/// link counts as dead.
pub(crate) const DEAD_AFTER: Duration = Duration::from_secs(20);

/// What the loop says as it closes a dead link.
pub(crate) const DEAD_REASON: &str = "no answer from the game for 20 seconds";

/// The pings of one connection. It lives and dies with the connection.
#[derive(Debug)]
pub(crate) struct Pinger {
    /// How often a ping goes out, [`EVERY`] outside a test.
    every: Duration,
    /// How long a ping waits before the link counts as dead,
    /// [`DEAD_AFTER`] outside a test.
    dead_after: Duration,
    /// When the next ping goes out, None until the game turns GMCP on.
    next: Option<Instant>,
    /// When each ping the game has not answered left, oldest first.
    waiting: VecDeque<Instant>,
    /// The game answered a ping on this connection.
    answered: bool,
    /// The round trip of the latest answer.
    latest: Option<Duration>,
    /// When the last bytes came from the game.
    heard: Option<Instant>,
}

impl Default for Pinger {
    fn default() -> Self {
        Self::timed(EVERY, DEAD_AFTER)
    }
}

/// What the loop does when the pinger's deadline comes.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Due {
    /// Send a ping.
    Ping,
    /// The link is dead, so close it.
    Dead,
    /// Nothing yet.
    Wait,
}

impl Pinger {
    /// A pinger that pings every `every` and counts the link dead after
    /// `dead_after`, which a test makes short.
    pub(crate) fn timed(every: Duration, dead_after: Duration) -> Self {
        Self {
            every,
            dead_after,
            next: None,
            waiting: VecDeque::new(),
            answered: false,
            latest: None,
            heard: None,
        }
    }

    /// The game turned GMCP on, so the first ping goes now.
    pub(crate) fn start(&mut self, now: Instant) {
        if self.next.is_none() {
            self.next = Some(now);
        }
    }

    /// Bytes came from the game, text or GMCP alike.
    pub(crate) fn heard(&mut self, now: Instant) {
        self.heard = Some(now);
    }

    /// A ping left at `now`.
    pub(crate) fn sent(&mut self, now: Instant) {
        self.waiting.push_back(now);
        self.next = Some(now + self.every);
    }

    /// The game answered at `now`. Takes the newest ping that waits and
    /// gives its round trip, and the older ones count as lost. None when
    /// no ping of Vosh's waits, for an answer to a ping a script sent.
    pub(crate) fn answer(&mut self, now: Instant) -> Option<Duration> {
        let sent = self.waiting.pop_back()?;
        self.waiting.clear();
        let trip = now.saturating_duration_since(sent);
        self.answered = true;
        self.latest = Some(trip);
        Some(trip)
    }

    /// The round trip of the latest answer, None before the first.
    pub(crate) fn latest(&self) -> Option<Duration> {
        self.latest
    }

    /// When the loop next looks at the pinger: the next ping, or the
    /// moment the oldest one that waits would make the link dead.
    pub(crate) fn deadline(&self) -> Option<Instant> {
        let dead = self.quiet_since().map(|sent| sent + self.dead_after);
        match (self.next, dead) {
            (Some(a), Some(b)) => Some(a.min(b)),
            (a, b) => a.or(b),
        }
    }

    /// What to do at `now`.
    pub(crate) fn due(&self, now: Instant) -> Due {
        if self.dead(now) {
            Due::Dead
        } else if self.next.is_some_and(|next| now >= next) {
            Due::Ping
        } else {
            Due::Wait
        }
    }

    /// The game answered a ping before, and a ping that waits left
    /// `dead_after` ago or more with nothing from the game since.
    fn dead(&self, now: Instant) -> bool {
        self.quiet_since()
            .is_some_and(|sent| now.saturating_duration_since(sent) >= self.dead_after)
    }

    /// When the oldest ping that waits with nothing from the game since
    /// it left went out, once the game answered a ping before.
    fn quiet_since(&self) -> Option<Instant> {
        if !self.answered {
            return None;
        }
        self.waiting
            .iter()
            .find(|sent| self.heard.map_or(true, |heard| heard <= **sent))
            .copied()
    }
}

/// Whether a GMCP payload is `Core.Ping`, with or without a body.
pub(crate) fn is_ping(payload: &[u8]) -> bool {
    payload
        .strip_prefix(b"Core.Ping")
        .is_some_and(|rest| rest.is_empty() || rest[0].is_ascii_whitespace())
}

/// The `Core.Ping` subnegotiation, with `usual`, the usual round trip, in
/// whole milliseconds as its body when there is one.
pub(crate) fn subnegotiation(usual: Option<Duration>) -> Vec<u8> {
    let body = match usual {
        Some(usual) => format!("Core.Ping {}", usual.as_millis()),
        None => "Core.Ping".to_string(),
    };
    Negotiator::build_gmcp_subnegotiation(body.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(start: Instant, secs: u64) -> Instant {
        start + Duration::from_secs(secs)
    }

    #[test]
    fn no_ping_goes_before_gmcp_and_the_first_goes_at_once() {
        let t0 = Instant::now();
        let mut p = Pinger::default();
        assert_eq!(p.deadline(), None);
        assert_eq!(p.due(at(t0, 30)), Due::Wait);
        p.start(t0);
        assert_eq!(p.deadline(), Some(t0));
        assert_eq!(p.due(t0), Due::Ping);
        p.sent(t0);
        assert_eq!(p.due(at(t0, 9)), Due::Wait);
        assert_eq!(p.due(at(t0, 10)), Due::Ping);
        // A second WILL GMCP keeps the time of the next ping.
        p.start(at(t0, 5));
        assert_eq!(p.deadline(), Some(at(t0, 10)));
    }

    #[test]
    fn a_game_that_never_answers_never_reads_as_dead() {
        let t0 = Instant::now();
        let mut p = Pinger::default();
        p.start(t0);
        for s in (0..120).step_by(10) {
            p.sent(at(t0, s));
        }
        // The oldest ping waits 115 seconds, and only the next ping is due.
        assert_eq!(p.due(at(t0, 115)), Due::Wait);
        assert_eq!(p.deadline(), Some(at(t0, 120)));
        assert_eq!(p.due(at(t0, 120)), Due::Ping);
    }

    #[test]
    fn after_an_answer_twenty_quiet_seconds_mean_a_dead_link() {
        let t0 = Instant::now();
        let mut p = Pinger::default();
        p.start(t0);
        p.sent(t0);
        p.heard(t0 + Duration::from_millis(120));
        assert_eq!(
            p.answer(t0 + Duration::from_millis(120)),
            Some(Duration::from_millis(120))
        );
        assert_eq!(p.latest(), Some(Duration::from_millis(120)));
        // The link drops. The pings at 10 and 20 go out and nothing
        // comes back.
        p.sent(at(t0, 10));
        p.sent(at(t0, 20));
        assert_eq!(p.deadline(), Some(at(t0, 30)));
        assert_eq!(p.due(at(t0, 29)), Due::Wait);
        assert_eq!(p.due(at(t0, 30)), Due::Dead);
    }

    #[test]
    fn bytes_from_the_game_keep_the_link_alive_without_an_answer() {
        let t0 = Instant::now();
        let mut p = Pinger::default();
        p.start(t0);
        p.sent(t0);
        p.answer(at(t0, 0));
        p.sent(at(t0, 10));
        p.heard(at(t0, 25));
        // The ping at 10 waits 21 seconds, but the game spoke at 25.
        assert_eq!(p.due(at(t0, 31)), Due::Ping);
        p.sent(at(t0, 31));
        assert_eq!(p.due(at(t0, 40)), Due::Wait);
    }

    #[test]
    fn an_answer_takes_the_newest_ping_and_none_waits_for_a_script_s() {
        let t0 = Instant::now();
        let mut p = Pinger::default();
        assert_eq!(p.answer(t0), None);
        // The ping at 0 is lost in a hot reboot, and the game answers
        // the one at 10 in 200 ms.
        p.sent(t0);
        p.sent(at(t0, 10));
        let answered = at(t0, 10) + Duration::from_millis(200);
        assert_eq!(p.answer(answered), Some(Duration::from_millis(200)));
        // The lost ping waits no more, so the next answer reads its own.
        p.sent(at(t0, 20));
        let next = at(t0, 20) + Duration::from_millis(150);
        assert_eq!(p.answer(next), Some(Duration::from_millis(150)));
        assert_eq!(p.answer(at(t0, 21)), None);
    }

    #[test]
    fn a_link_that_dies_after_the_game_spoke_still_reads_as_dead() {
        let t0 = Instant::now();
        let mut p = Pinger::default();
        p.start(t0);
        p.sent(t0);
        p.answer(t0 + Duration::from_millis(100));
        // A ping goes at 10, the game prints a line at 11, and the link
        // dies at 12 before it answers.
        p.sent(at(t0, 10));
        p.heard(at(t0, 11));
        p.sent(at(t0, 20));
        p.sent(at(t0, 30));
        // The ping at 20 is the first with nothing from the game since.
        assert_eq!(p.deadline(), Some(at(t0, 40)));
        assert_eq!(p.due(at(t0, 39)), Due::Wait);
        assert_eq!(p.due(at(t0, 40)), Due::Dead);
    }

    #[test]
    fn a_ping_reads_with_or_without_a_body() {
        assert!(is_ping(b"Core.Ping"));
        assert!(is_ping(b"Core.Ping 120"));
        assert!(!is_ping(b"Core.Pinged"));
        assert!(!is_ping(b"Core.Hello {}"));
        let mut want = vec![255, 250, 201];
        want.extend_from_slice(b"Core.Ping 120");
        want.extend_from_slice(&[255, 240]);
        assert_eq!(subnegotiation(Some(Duration::from_millis(120))), want);
        let mut bare = vec![255, 250, 201];
        bare.extend_from_slice(b"Core.Ping");
        bare.extend_from_slice(&[255, 240]);
        assert_eq!(subnegotiation(None), bare);
    }
}
