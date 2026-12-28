//! The rooms each character walked, from the game's packets to the file
//! and the page.

use serde_json::json;
use vosh_prompt::testkit::{gmcp, Build, Options};

use super::fake_mud::harness::Harness;
use crate::app::events::EXPLORED_ROOMS;

fn rooms(h: &Harness) -> Option<Vec<i64>> {
    let session = h.state.session(Some(h.first)).expect("the session");
    session.explored.all()
}

// The guard keeps other tests off the shared native grid, which every
// session output also feeds. No task of the session takes it.
#[allow(clippy::await_holding_lock)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn each_character_finds_the_rooms_it_walked_again() {
    let grid = crate::native::grid::lock_shared_grid_for_test();
    let h = Harness::new(Options {
        wizi: 60,
        ..Options::new(Build::New)
    })
    .await;
    let path = crate::disk::paths::explored_path(h.dir.path());
    h.state.explored_file.open(&path).expect("the file opens");
    h.connect().await;
    // The bank Tester logs in at, then a walk and a room it knows.
    h.until("the login room", |h| rooms(h) == Some(vec![5279]))
        .await;
    h.type_line("goto 6909").await;
    h.type_line("east").await;
    h.type_line("west").await;
    h.until("the walk", |h| rooms(h) == Some(vec![5279, 6909, 6910]))
        .await;

    // Another character from the menu. Its room comes before its name.
    h.type_line("quit menu").await;
    h.until_shown("return to your account menu").await;
    h.servers[0].push(&gmcp("Room.Info", r#"{"num":3001,"exits":{}}"#));
    h.servers[0].push(&gmcp("Char.Status", r#"{"name":"Orla"}"#));
    h.until("the rooms of Orla", |h| rooms(h) == Some(vec![3001]))
        .await;
    assert_eq!(
        h.events_of(h.first, EXPLORED_ROOMS),
        [
            json!({ "rooms": [] }),
            json!({ "room": 5279, "total": 1 }),
            json!({ "room": 6909, "total": 2 }),
            json!({ "room": 6910, "total": 3 }),
            json!({ "rooms": [3001] }),
        ]
    );

    // Tester again on a new link, from the file.
    h.disconnect().await;
    assert_eq!(rooms(&h), Some(vec![3001]), "the map stays, so they do");
    h.connect().await;
    h.until("the rooms of Tester", |h| {
        rooms(h) == Some(vec![5279, 6909, 6910])
    })
    .await;
    h.finish(grid).await;
}
