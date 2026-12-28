//! The rooms each character walked, for explore mode on the map.
//!
//! The game names your room in Room.Info each time it shows you one, and
//! Vosh keeps each number once for the character you play, in
//! `<app_data_dir>/explored.sqlite`, [`ExploredFile`]. It counts whether
//! or not the map shows explore mode, so the mode knows the rooms you
//! walked before you turned it on. A room you know costs one lookup, and
//! a new one is written off the session's loop.
//!
//! At a login the game shows your first room and names your character
//! after it (`comm.c` 3160). So a room that comes while you do not play
//! waits, and goes to the character the game names next. Without that,
//! the first room of a character would count for the one you left at the
//! account menu.
//!
//! The rooms stay when the link drops, as the map does, until the game
//! names another character. The page asks for them once with
//! `explored_get`, and hears each change on [`EXPLORED_ROOMS`].

use std::collections::HashSet;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use rusqlite::{params, Connection};
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager};
use tracing::warn;

use crate::app::events::EXPLORED_ROOMS;
use crate::app::state::SharedState;
use crate::profile::worlds::{host_key, known_world};
use crate::sessions::Session;

/// A character on a world, as the file keeps one.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Who {
    /// `{host}:{port}`. Every host of a world Vosh knows reads as its
    /// domain, so the rooms stay when you change the host.
    world: String,
    /// In lower case.
    character: String,
}

impl Who {
    fn new(host: &str, port: u16, character: &str) -> Self {
        let host = known_world(host).map_or_else(|| host_key(host), |w| w.domain.to_string());
        Self {
            world: format!("{host}:{port}"),
            character: character.trim().to_lowercase(),
        }
    }
}

/// The file every session writes to, behind a leaf lock. One per app, in
/// [`crate::app::state::AppState`]. While it is not open, as in tests
/// that open none, the rooms last until you quit.
#[derive(Debug, Clone, Default)]
pub(crate) struct ExploredFile {
    conn: Arc<Mutex<Option<Connection>>>,
}

impl ExploredFile {
    fn lock(&self) -> MutexGuard<'_, Option<Connection>> {
        self.conn.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Open or create the file at `path`.
    pub(crate) fn open(&self, path: &Path) -> rusqlite::Result<()> {
        let conn = Connection::open(path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA wal_autocheckpoint = 100;
             CREATE TABLE IF NOT EXISTS explored (
                 world TEXT NOT NULL,
                 character TEXT NOT NULL,
                 room INTEGER NOT NULL,
                 PRIMARY KEY (world, character, room)
             ) WITHOUT ROWID;",
        )?;
        *self.lock() = Some(conn);
        Ok(())
    }

    /// The rooms `who` walked.
    fn rooms(&self, who: &Who) -> HashSet<i64> {
        let conn = self.lock();
        let Some(conn) = conn.as_ref() else {
            return HashSet::new();
        };
        let read = || -> rusqlite::Result<HashSet<i64>> {
            conn.prepare("SELECT room FROM explored WHERE world = ?1 AND character = ?2")?
                .query_map(params![who.world, who.character], |row| row.get(0))?
                .collect()
        };
        read().unwrap_or_else(|e| {
            warn!(error = %e, "could not read the rooms you explored");
            HashSet::new()
        })
    }

    fn add(&self, who: &Who, rooms: &[i64]) {
        let mut conn = self.lock();
        let Some(conn) = conn.as_mut() else {
            return;
        };
        let write = |conn: &mut Connection| -> rusqlite::Result<()> {
            let tx = conn.transaction()?;
            for room in rooms {
                tx.execute(
                    "INSERT OR IGNORE INTO explored (world, character, room) VALUES (?1, ?2, ?3)",
                    params![who.world, who.character, room],
                )?;
            }
            tx.commit()
        };
        if let Err(e) = write(conn) {
            warn!(error = %e, "could not save a room you explored");
        }
    }
}

/// The rooms of one session. Each [`Session`] holds one.
#[derive(Debug, Default)]
pub(crate) struct Explored {
    inner: Mutex<Inner>,
}

#[derive(Debug, Default)]
struct Inner {
    /// Whose rooms these are, None until the game names a character.
    who: Option<Who>,
    rooms: HashSet<i64>,
    /// The name the game gave since you began to play, None before it.
    name: Option<String>,
    /// The rooms that came before that name.
    waiting: HashSet<i64>,
}

/// What the page hears: every room as the character changes, or one new
/// room.
#[derive(Serialize)]
#[serde(untagged)]
enum Payload<'a> {
    All {
        rooms: &'a [i64],
    },
    /// `total` counts the rooms with this one, so a page that missed one
    /// asks for them all again.
    One {
        room: i64,
        total: usize,
    },
}

impl Explored {
    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Every room of the character, in order, or None until the game
    /// names one.
    pub(crate) fn all(&self) -> Option<Vec<i64>> {
        let inner = self.lock();
        inner.who.as_ref()?;
        let mut rooms: Vec<i64> = inner.rooms.iter().copied().collect();
        rooms.sort_unstable();
        Some(rooms)
    }

    /// The game showed you `room`. `playing` is whether it said you play.
    /// Returns whose room it is and how many there are now when it is new.
    fn walked(&self, room: i64, playing: bool) -> Option<(Who, usize)> {
        // The game names no room, or room 0 while a song hides it.
        if room <= 0 {
            return None;
        }
        let mut inner = self.lock();
        if !playing {
            inner.name = None;
            inner.waiting.clear();
        }
        if inner.name.is_none() {
            inner.waiting.insert(room);
            return None;
        }
        let who = inner.who.clone()?;
        inner.rooms.insert(room).then(|| (who, inner.rooms.len()))
    }

    /// The game named the character you play, `who` with `name` as the
    /// game wrote it. The rooms that waited go to it. Returns the new ones
    /// of them, to save, or None when nothing changed.
    fn named(&self, file: &ExploredFile, name: &str, who: &Who) -> Option<Vec<i64>> {
        let mut inner = self.lock();
        inner.name = Some(name.to_string());
        let changed = inner.who.as_ref() != Some(who);
        if changed {
            inner.rooms = file.rooms(who);
            inner.who = Some(who.clone());
        }
        let waiting = std::mem::take(&mut inner.waiting);
        let new: Vec<i64> = waiting
            .into_iter()
            .filter(|&room| inner.rooms.insert(room))
            .collect();
        (changed || !new.is_empty()).then_some(new)
    }

    /// The name the game gave since you began to play is `name`.
    fn knows(&self, name: &str) -> bool {
        self.lock().name.as_deref() == Some(name)
    }

    /// A new connection starts, so the next name may be another's.
    pub(crate) fn connect(&self) {
        let mut inner = self.lock();
        inner.name = None;
        inner.waiting.clear();
    }
}

/// The game sent Room.Info on `session`. `playing` is whether it said you
/// play before this packet.
pub(crate) fn room_info<R: tauri::Runtime>(
    app: &AppHandle<R>,
    session: &Session,
    data: &Value,
    playing: bool,
) {
    let Some(room) = data.get("num").and_then(Value::as_i64) else {
        return;
    };
    if let Some((who, total)) = session.explored.walked(room, playing) {
        save(app, who, vec![room]);
        session.emit(app, EXPLORED_ROOMS, &Payload::One { room, total });
    }
}

/// The game named the character `session` plays. Char.Status comes on
/// every vitals update, and a name it gave before returns at once.
pub(crate) fn character_named<R: tauri::Runtime>(
    app: &AppHandle<R>,
    state: &SharedState,
    session: &Session,
    name: &str,
) {
    if session.explored.knows(name) {
        return;
    }
    let Some((host, port)) = session
        .current_connection
        .lock()
        .ok()
        .and_then(|g| g.clone())
    else {
        return;
    };
    let who = Who::new(&host, port, name);
    let Some(new) = session.explored.named(&state.explored_file, name, &who) else {
        return;
    };
    if !new.is_empty() {
        save(app, who, new);
    }
    let rooms = session.explored.all().unwrap_or_default();
    session.emit(app, EXPLORED_ROOMS, &Payload::All { rooms: &rooms });
}

/// Write `rooms` for `who` on a thread that may wait on the disk.
fn save<R: tauri::Runtime>(app: &AppHandle<R>, who: Who, rooms: Vec<i64>) {
    let file = app.state::<SharedState>().explored_file.clone();
    tauri::async_runtime::spawn_blocking(move || file.add(&who, &rooms));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file_in(dir: &tempfile::TempDir) -> ExploredFile {
        let file = ExploredFile::default();
        file.open(&crate::disk::paths::explored_path(dir.path()))
            .expect("the file opens");
        file
    }

    fn who(character: &str) -> Who {
        Who::new("play.theforsakenlands.com", 1848, character)
    }

    /// Log in as `name`, as the game does: the room, then the name.
    fn log_in(rooms: &Explored, file: &ExploredFile, name: &str, room: i64) {
        assert_eq!(rooms.walked(room, false), None);
        if let Some(new) = rooms.named(file, name, &who(name)) {
            file.add(&who(name), &new);
        }
    }

    #[test]
    fn a_room_counts_once_and_a_hidden_one_never() {
        let file = ExploredFile::default();
        let rooms = Explored::default();
        assert_eq!(rooms.all(), None);
        log_in(&rooms, &file, "Ilsabet", 3001);
        assert_eq!(rooms.walked(3005, true), Some((who("Ilsabet"), 2)));
        assert_eq!(rooms.walked(3005, true), None);
        assert_eq!(rooms.walked(0, true), None);
        assert_eq!(rooms.all(), Some(vec![3001, 3005]));
    }

    #[test]
    fn each_character_keeps_its_own_rooms_after_a_restart() {
        let dir = tempfile::tempdir().unwrap();
        let file = file_in(&dir);
        let rooms = Explored::default();
        log_in(&rooms, &file, "Ilsabet", 3001);
        // Back to the menu, then another character on the same link. Its
        // first room comes before its name.
        log_in(&rooms, &file, "Tolliver", 8180);
        assert_eq!(rooms.all(), Some(vec![8180]));
        drop((file, rooms));

        let file = file_in(&dir);
        assert_eq!(file.rooms(&who("ilsabet")), HashSet::from([3001]));
        assert_eq!(file.rooms(&who("Tolliver")), HashSet::from([8180]));
        // The build port is another game.
        let build = Who::new("play.theforsakenlands.com", 1825, "Ilsabet");
        assert!(file.rooms(&build).is_empty());
    }

    #[test]
    fn the_same_character_again_keeps_its_rooms_and_adds_the_first_one() {
        let file = ExploredFile::default();
        let rooms = Explored::default();
        log_in(&rooms, &file, "Ilsabet", 3001);
        assert_eq!(rooms.walked(3010, false), None);
        assert_eq!(
            rooms.named(&file, "Ilsabet", &who("Ilsabet")),
            Some(vec![3010])
        );
        assert_eq!(rooms.all(), Some(vec![3001, 3010]));
        // Char.Status comes again and again, and changes nothing.
        assert_eq!(rooms.named(&file, "Ilsabet", &who("Ilsabet")), None);
    }

    #[test]
    fn a_new_link_waits_for_a_name_before_it_counts() {
        let file = ExploredFile::default();
        let rooms = Explored::default();
        log_in(&rooms, &file, "Ilsabet", 3001);
        rooms.connect();
        assert!(!rooms.knows("Ilsabet"));
        // The vitals said you play, and the name is still to come.
        assert_eq!(rooms.walked(8180, true), None);
        rooms.named(&file, "Tolliver", &who("Tolliver"));
        assert_eq!(rooms.all(), Some(vec![8180]));
    }

    #[test]
    fn every_host_of_a_known_world_is_one_world() {
        assert_eq!(
            Who::new("TheForsakenLands.com.", 1848, " Ilsabet "),
            who("ilsabet")
        );
        assert_eq!(Who::new("127.0.0.1", 4000, "a").world, "127.0.0.1:4000");
    }
}
