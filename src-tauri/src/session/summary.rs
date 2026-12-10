//! What Vosh says in the terminal as a connection ends: when it opened
//! and how long it ran, the round trip over the whole of it, what you
//! sent and how long ago, what the game sent, and the redials since you
//! connected. Two faint lines, after the reason on a drop.

use std::time::Duration;

use chrono::NaiveTime;

use super::round_trip::{shown, span, Whole};

/// What a connection counted by the time it ended.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Ended {
    /// When it opened on your local clock.
    pub(crate) connected_at: NaiveTime,
    pub(crate) lasted: Duration,
    /// The round trip over the whole connection, None where the system
    /// gives no reading or none came.
    pub(crate) round_trip: Option<Whole>,
    /// The lines that left for the game, yours and those your automation
    /// sent.
    pub(crate) lines_out: u64,
    /// How long ago the last of them left, None when none did.
    pub(crate) idle: Option<Duration>,
    pub(crate) lines_in: u64,
    pub(crate) bytes_in: u64,
    /// The redials that reached the game since you connected.
    pub(crate) redials: u32,
}

/// The two lines of `ended`, faint.
pub(crate) fn lines(ended: &Ended) -> Vec<String> {
    let opened = format!(
        "Connected at {} for {}.",
        ended.connected_at.format("%H:%M"),
        span(ended.lasted)
    );
    let round_trip = match ended.round_trip {
        Some(whole) if whole.least == whole.most => {
            format!(" Round trip {}.", shown(whole.mean))
        }
        Some(whole) => format!(
            " Round trip {} on average, from {} to {}.",
            shown(whole.mean),
            shown(whole.least),
            shown(whole.most)
        ),
        None => String::new(),
    };
    let yours = match (ended.lines_out, ended.idle) {
        (0, _) => "You sent nothing.".to_string(),
        (n, Some(idle)) => format!(
            "You sent {}, the last {} ago.",
            counted(n, "line"),
            span(idle)
        ),
        (n, None) => format!("You sent {}.", counted(n, "line")),
    };
    let games = format!(
        " The game sent {}, {}.",
        counted(ended.lines_in, "line"),
        size(ended.bytes_in)
    );
    let redials = match ended.redials {
        0 => String::new(),
        n => format!(" Vosh reconnected {}.", counted(u64::from(n), "time")),
    };
    [
        format!("{opened}{round_trip}"),
        format!("{yours}{games}{redials}"),
    ]
    .into_iter()
    .map(|line| format!("\x1b[2m[{line}]\x1b[0m"))
    .collect()
}

/// `n` of `what`, with a comma at each thousand: `1 line`, `1,204 lines`.
fn counted(n: u64, what: &str) -> String {
    let digits = n.to_string();
    let mut out = String::new();
    for (i, digit) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(digit);
    }
    let s = if n == 1 { "" } else { "s" };
    format!("{out} {what}{s}")
}

/// A count of bytes as you read it: `812 bytes`, `14 KB`, `2.1 MB`.
fn size(bytes: u64) -> String {
    const KB: u64 = 1024;
    const MB: u64 = KB * 1024;
    #[allow(clippy::cast_precision_loss)]
    match bytes {
        0..KB => counted(bytes, "byte"),
        KB..MB => format!("{} KB", (bytes + KB / 2) / KB),
        _ => format!("{:.1} MB", bytes as f64 / MB as f64),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ended() -> Ended {
        Ended {
            connected_at: NaiveTime::from_hms_opt(19, 42, 5).unwrap(),
            lasted: Duration::from_secs(2 * 3600 + 14 * 60),
            round_trip: Some(Whole {
                mean: Duration::from_millis(48),
                least: Duration::from_millis(31),
                most: Duration::from_millis(212),
            }),
            lines_out: 1204,
            idle: Some(Duration::from_secs(31 * 60 + 5)),
            lines_in: 18330,
            bytes_in: 2_202_010,
            redials: 2,
        }
    }

    #[test]
    fn a_long_connection_says_all_of_it_in_two_faint_lines() {
        assert_eq!(
            lines(&ended()),
            [
                "\x1b[2m[Connected at 19:42 for 2h 14m. \
                 Round trip 48ms on average, from 31ms to 212ms.]\x1b[0m",
                "\x1b[2m[You sent 1,204 lines, the last 31m 5s ago. \
                 The game sent 18,330 lines, 2.1 MB. Vosh reconnected 2 times.]\x1b[0m",
            ]
        );
    }

    #[test]
    fn a_short_one_leaves_out_what_it_has_no_figure_for() {
        let short = Ended {
            lasted: Duration::from_secs(4),
            round_trip: None,
            lines_out: 0,
            idle: None,
            lines_in: 1,
            bytes_in: 812,
            redials: 0,
            ..ended()
        };
        assert_eq!(
            lines(&short),
            [
                "\x1b[2m[Connected at 19:42 for 4s.]\x1b[0m",
                "\x1b[2m[You sent nothing. The game sent 1 line, 812 bytes.]\x1b[0m",
            ]
        );
        // One reading has no range, and one redial is one time.
        let one = Ended {
            round_trip: Some(Whole {
                mean: Duration::from_millis(40),
                least: Duration::from_millis(40),
                most: Duration::from_millis(40),
            }),
            lines_out: 1,
            idle: Some(Duration::from_secs(2)),
            bytes_in: 14_500,
            redials: 1,
            ..short
        };
        assert_eq!(
            lines(&one),
            [
                "\x1b[2m[Connected at 19:42 for 4s. Round trip 40ms.]\x1b[0m",
                "\x1b[2m[You sent 1 line, the last 2s ago. \
                 The game sent 1 line, 14 KB. Vosh reconnected 1 time.]\x1b[0m",
            ]
        );
    }
}
