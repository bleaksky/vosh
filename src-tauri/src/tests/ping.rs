//! `Core.Ping` through the real session against the fake game, on fast
//! pings: the game that answers and then goes quiet loses its link, which
//! starts the redial, and a game that never answers keeps it.

use std::time::Duration;

use serde_json::json;
use tokio::sync::{mpsc, oneshot};
use vosh_prompt::testkit::{Build, Options};

use super::fake_mud::harness::Harness;
use crate::sessions::SessionId;

/// Pings every 100 ms, and the link counts as dead after 500 ms.
const FAST: (Duration, Duration) = (Duration::from_millis(100), Duration::from_millis(500));

/// Pings every second, and the link counts as dead only after a minute,
/// so the round trip has its two seconds to read.
const SLOW_DEATH: (Duration, Duration) = (Duration::from_secs(1), Duration::from_secs(60));

/// The bytes of a bare `Core.Ping`, as Vosh sends it before it has a
/// usual round trip and as the game answers.
const PING: &[u8] = &[
    255, 250, 201, b'C', b'o', b'r', b'e', b'.', b'P', b'i', b'n', b'g',
];

async fn playing(timing: (Duration, Duration)) -> Harness {
    let h = Harness::new(Options {
        name: "Orla".into(),
        ..Options::new(Build::New)
    })
    .await;
    *h.state.ping_timing.lock().expect("the timing") = Some(timing);
    h.connect().await;
    h.until_shown("Welcome to the fake Aabahran, Orla.").await;
    h
}

/// How many pings the game has heard.
fn pings(h: &Harness) -> usize {
    let got = h.servers[0].received.lock().expect("the bytes").clone();
    got.windows(PING.len()).filter(|w| *w == PING).count()
}

fn disconnects(h: &Harness) -> Vec<serde_json::Value> {
    h.events_of(h.first, "session://state")
        .into_iter()
        .filter(|s| s["kind"] == "disconnected")
        .collect()
}

/// Hold the redial clock, so a test reads the first wait a series asks
/// for and the series goes no further.
fn hold_redials(
    h: &Harness,
) -> mpsc::UnboundedReceiver<(SessionId, Duration, oneshot::Sender<()>)> {
    let (tx, rx) = mpsc::unbounded_channel();
    *h.state.redial_clock.lock().expect("the clock") = Some(tx);
    rx
}

#[allow(clippy::await_holding_lock)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_game_that_answered_and_went_quiet_loses_its_link_and_the_redial_starts() {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let h = playing(FAST).await;
    let mut redials = hold_redials(&h);
    h.until("the first ping", |h| pings(h) >= 1).await;
    // The game answers once, then hears nothing more and says nothing.
    h.servers[0].push(&[&[255, 250, 201][..], b"Core.Ping", &[255, 240]].concat());
    h.until("the link closes", |h| !disconnects(h).is_empty())
        .await;
    assert_eq!(
        disconnects(&h),
        [json!({"kind": "disconnected", "reason": "no answer from the game for 20 seconds"})]
    );
    let (session, wait, done) = tokio::time::timeout(Duration::from_secs(5), redials.recv())
        .await
        .expect("a redial came")
        .expect("the clock is held");
    assert_eq!((session, wait), (h.first, Duration::from_secs(3)));
    let _ = done.send(());
    h.finish(grid).await;
}

#[allow(clippy::await_holding_lock)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_game_that_never_answers_keeps_its_link() {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let h = playing(FAST).await;
    h.until("several pings", |h| pings(h) >= 8).await;
    assert!(disconnects(&h).is_empty(), "{:?}", disconnects(&h));
    h.finish(grid).await;
}

#[allow(clippy::await_holding_lock)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_round_trip_reads_the_game_s_answer() {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let h = playing(SLOW_DEATH).await;
    h.until("the first ping", |h| pings(h) >= 1).await;
    // The game takes 300 ms to answer, where the system sees a local
    // socket answer in a millisecond.
    tokio::time::sleep(Duration::from_millis(300)).await;
    h.servers[0].push(&[&[255, 250, 201][..], b"Core.Ping", &[255, 240]].concat());
    h.until("a reading of the answer", |h| {
        h.events_of(h.first, crate::app::events::ROUND_TRIP)
            .iter()
            .any(|r| r["ms"].as_u64().is_some_and(|ms| ms >= 300))
    })
    .await;
    // The answer goes no further than the pinger, so Lua and the panes
    // never hear it.
    assert!(!h.screen().iter().any(|row| row.contains("Core.Ping")));
    h.finish(grid).await;
}
