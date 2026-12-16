//! The sound files Lua plays with `mud.play_sound` and `mud.play_music`.
//!
//! One thread owns the output device and every player, and the session
//! hands it what to do over a channel. The thread starts with the first
//! request, and it opens the device with the first sound, so Vosh never
//! touches the device while no script plays a sound. Sounds mix over one
//! another, at most [`SOUNDS_AT_ONCE`] at a time, and the music is one
//! track that a new one takes the place of. A file plays from the folder
//! of the plugin that asked, or from `scripts`, and no path leaves it.

use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::OnceLock;

use tauri::{AppHandle, Manager};
use tracing::warn;
use vosh_script::Owner;

use crate::app::state::SharedState;
use crate::disk::paths;
use crate::sessions::SessionId;

/// The most sounds that play at once. A new one past it stops the oldest.
const SOUNDS_AT_ONCE: usize = 16;

/// The largest sound file Vosh plays.
const FILE_BYTES: u64 = 50 * 1024 * 1024;

/// What a session asks the player for, as Lua asked.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum Ask {
    /// Play `file` of `owner` once, at `volume` from 0 to 1.
    Sound {
        owner: Owner,
        file: String,
        volume: f32,
    },
    /// Play `file` of `owner` as the music, at `volume`, from the start
    /// again when it ends while `looped`.
    Music {
        owner: Owner,
        file: String,
        volume: f32,
        looped: bool,
    },
    /// Stop the music.
    StopMusic,
}

/// What the thread does.
enum Command {
    Sound {
        path: PathBuf,
        volume: f32,
    },
    Music {
        session: SessionId,
        tag: String,
        path: PathBuf,
        volume: f32,
        looped: bool,
    },
    StopMusic,
    /// Stop the music when the session started it, and the owner with
    /// this tag when one is named.
    End {
        session: SessionId,
        tag: Option<String>,
    },
    /// How loud every sound plays, from 0 to 1, from Script sound.
    Level(f32),
}

static PLAYER: OnceLock<Sender<Command>> = OnceLock::new();

fn send(command: Command) {
    let player = PLAYER.get_or_init(|| {
        let (tx, rx) = channel();
        let spawned = std::thread::Builder::new()
            .name("vosh-audio".into())
            .spawn(move || run(rx));
        if let Err(e) = spawned {
            warn!(error = %e, "the sound thread could not start");
        }
        tx
    });
    // A thread that never started drops every request, and Vosh plays
    // nothing.
    let _ = player.send(command);
}

/// The file `file` names in the folder of `owner`: the plugin's own
/// folder, or `scripts` for any other Lua. Lua let through only a
/// relative path of plain names, and this checks again, so no request
/// reads outside the folder. Returns the line that says why it cannot
/// play.
pub(crate) fn resolve(app_data: &Path, owner: &Owner, file: &str) -> Result<PathBuf, String> {
    let folder = match owner {
        Owner::Plugin(name) => paths::plugins_dir(app_data).join(name),
        _ => paths::scripts_dir(app_data),
    };
    let relative = Path::new(file);
    let plain = relative
        .components()
        .all(|part| matches!(part, std::path::Component::Normal(_)));
    if !plain || file.is_empty() {
        return Err(format!(
            "Vosh plays no file outside its folder, so {file} stays quiet."
        ));
    }
    let path = folder.join(relative);
    match std::fs::metadata(&path) {
        Ok(meta) if meta.is_file() && meta.len() <= FILE_BYTES => Ok(path),
        Ok(meta) if meta.is_file() => Err(format!(
            "{file} is over {} MB, so Vosh does not play it.",
            FILE_BYTES / (1024 * 1024)
        )),
        _ => Err(format!(
            "Vosh found no sound file {file} in {}.",
            folder.display()
        )),
    }
}

/// Hand the thread what `asks` asks for, at the volume `level`, from 0
/// to 1, that Script sound sets. Returns a line for each file that
/// cannot play.
pub(crate) fn play<R: tauri::Runtime>(
    app: &AppHandle<R>,
    session: SessionId,
    asks: Vec<Ask>,
    level: f32,
) -> Vec<String> {
    if asks.is_empty() {
        return Vec::new();
    }
    let Some(app_data) = app
        .try_state::<SharedState>()
        .and_then(|state| state.app_data.get().cloned())
    else {
        return Vec::new();
    };
    send(Command::Level(level));
    let mut missed = Vec::new();
    for ask in asks {
        match ask {
            Ask::Sound {
                owner,
                file,
                volume,
            } => match resolve(&app_data, &owner, &file) {
                Ok(path) => send(Command::Sound { path, volume }),
                Err(line) => missed.push(line),
            },
            Ask::Music {
                owner,
                file,
                volume,
                looped,
            } => match resolve(&app_data, &owner, &file) {
                Ok(path) => send(Command::Music {
                    session,
                    tag: owner.tag(),
                    path,
                    volume,
                    looped,
                }),
                Err(line) => missed.push(line),
            },
            Ask::StopMusic => send(Command::StopMusic),
        }
    }
    missed
}

/// Stop the music the owner tagged `tag` started in `session`, as its
/// plugin turns off, stops or loads again. Does nothing when no sound
/// ever played.
pub(crate) fn end_owner(session: SessionId, tag: &str) {
    if PLAYER.get().is_some() {
        send(Command::End {
            session,
            tag: Some(tag.to_string()),
        });
    }
}

/// Stop the music `session` started, as it closes. Does nothing when
/// no sound ever played.
pub(crate) fn end_session(session: SessionId) {
    if PLAYER.get().is_some() {
        send(Command::End { session, tag: None });
    }
}

/// Set how loud every sound plays from Script sound: `on` and `volume`
/// from 0 to 100. Off stops the music. Does nothing when no sound ever
/// played.
pub(crate) fn set_level(on: bool, volume: u32) {
    if PLAYER.get().is_none() {
        return;
    }
    if on {
        send(Command::Level(level_of(true, volume)));
    } else {
        send(Command::StopMusic);
        send(Command::Level(0.0));
    }
}

/// The level, from 0 to 1, that Script sound gives.
pub(crate) fn level_of(on: bool, volume: u32) -> f32 {
    if on {
        f32::from(u16::try_from(volume.min(100)).unwrap_or(100)) / 100.0
    } else {
        0.0
    }
}

/// The music that plays: whose it is, its player, and the volume Lua
/// gave it.
struct Music {
    session: SessionId,
    tag: String,
    player: rodio::Player,
    volume: f32,
}

/// The thread: take each command in turn until Vosh quits.
fn run(rx: Receiver<Command>) {
    let mut device: Option<rodio::stream::MixerDeviceSink> = None;
    let mut failed = false;
    let mut sounds: Vec<(rodio::Player, f32)> = Vec::new();
    let mut music: Option<Music> = None;
    let mut level = 1.0_f32;
    for command in rx {
        sounds.retain(|(player, _)| !player.empty());
        match command {
            Command::Level(next) => {
                level = next;
                for (player, volume) in &sounds {
                    player.set_volume(volume * level);
                }
                if let Some(music) = &music {
                    music.player.set_volume(music.volume * level);
                }
            }
            Command::StopMusic => {
                if let Some(music) = music.take() {
                    music.player.stop();
                }
            }
            Command::End { session, tag } => {
                let ends = |m: &Music| {
                    m.session == session
                        && match &tag {
                            Some(tag) => &m.tag == tag,
                            None => true,
                        }
                };
                if music.as_ref().is_some_and(ends) {
                    if let Some(music) = music.take() {
                        music.player.stop();
                    }
                }
            }
            Command::Sound { path, volume } => {
                let Some(mixer) = open(&mut device, &mut failed) else {
                    continue;
                };
                let Some(player) = start(mixer, &path, false) else {
                    continue;
                };
                player.set_volume(volume * level);
                if sounds.len() >= SOUNDS_AT_ONCE {
                    let (oldest, _) = sounds.remove(0);
                    oldest.stop();
                }
                sounds.push((player, volume));
            }
            Command::Music {
                session,
                tag,
                path,
                volume,
                looped,
            } => {
                let Some(mixer) = open(&mut device, &mut failed) else {
                    continue;
                };
                let Some(player) = start(mixer, &path, looped) else {
                    continue;
                };
                player.set_volume(volume * level);
                if let Some(old) = music.replace(Music {
                    session,
                    tag,
                    player,
                    volume,
                }) {
                    old.player.stop();
                }
            }
        }
    }
}

/// The mixer of the default output device, opened the first time. A
/// device that does not open says so once and plays nothing after.
fn open<'a>(
    device: &'a mut Option<rodio::stream::MixerDeviceSink>,
    failed: &mut bool,
) -> Option<&'a rodio::mixer::Mixer> {
    if device.is_none() && !*failed {
        match rodio::stream::DeviceSinkBuilder::open_default_sink() {
            Ok(mut sink) => {
                sink.log_on_drop(false);
                *device = Some(sink);
            }
            Err(e) => {
                *failed = true;
                warn!(error = %e, "no sound output, so Lua sounds stay quiet");
            }
        }
    }
    device.as_ref().map(rodio::stream::MixerDeviceSink::mixer)
}

/// A player on `mixer` with the file at `path`, played over again when
/// `looped`. A file that does not open or decode leaves a warning.
fn start(mixer: &rodio::mixer::Mixer, path: &Path, looped: bool) -> Option<rodio::Player> {
    let file = match File::open(path) {
        Ok(file) => file,
        Err(e) => {
            warn!(error = %e, path = %path.display(), "a Lua sound would not open");
            return None;
        }
    };
    let player = rodio::Player::connect_new(mixer);
    let decoded = if looped {
        rodio::Decoder::new_looped(std::io::BufReader::new(file)).map(|d| player.append(d))
    } else {
        rodio::Decoder::try_from(file).map(|d| player.append(d))
    };
    match decoded {
        Ok(()) => Some(player),
        Err(e) => {
            warn!(error = %e, path = %path.display(), "a Lua sound would not decode");
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plugin_plays_from_its_folder_and_other_lua_from_scripts() {
        let dir = tempfile::tempdir().expect("a folder");
        let data = dir.path();
        let rain = paths::plugins_dir(data).join("weather").join("sounds");
        std::fs::create_dir_all(&rain).unwrap();
        std::fs::write(rain.join("rain.ogg"), b"ogg").unwrap();
        std::fs::create_dir_all(paths::scripts_dir(data)).unwrap();
        std::fs::write(paths::scripts_dir(data).join("hit.wav"), b"wav").unwrap();

        let weather = Owner::Plugin("weather".into());
        assert_eq!(
            resolve(data, &weather, "sounds/rain.ogg").unwrap(),
            rain.join("rain.ogg")
        );
        assert_eq!(
            resolve(data, &Owner::Typed, "hit.wav").unwrap(),
            paths::scripts_dir(data).join("hit.wav")
        );
        // Each folder holds its own files only.
        assert!(resolve(data, &weather, "hit.wav").is_err());
        assert!(resolve(data, &Owner::Typed, "sounds/rain.ogg").is_err());
        assert!(
            resolve(data, &Owner::Typed, "../plugins/weather/sounds/rain.ogg")
                .unwrap_err()
                .contains("outside its folder")
        );
        assert!(resolve(data, &Owner::Typed, "/etc/hosts").is_err());
        assert!(resolve(data, &Owner::Typed, "gone.wav")
            .unwrap_err()
            .starts_with("Vosh found no sound file gone.wav"));
    }

    /// A short wav of silence, 16 bit mono at 8000 Hz.
    fn wav(frames: u32) -> Vec<u8> {
        let data = frames * 2;
        let mut out = Vec::new();
        out.extend_from_slice(b"RIFF");
        out.extend_from_slice(&(36 + data).to_le_bytes());
        out.extend_from_slice(b"WAVEfmt ");
        out.extend_from_slice(&16u32.to_le_bytes());
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&8000u32.to_le_bytes());
        out.extend_from_slice(&16000u32.to_le_bytes());
        out.extend_from_slice(&2u16.to_le_bytes());
        out.extend_from_slice(&16u16.to_le_bytes());
        out.extend_from_slice(b"data");
        out.extend_from_slice(&data.to_le_bytes());
        out.resize(out.len() + data as usize, 0);
        out
    }

    #[test]
    fn a_wav_plays_once_or_over_and_a_file_of_another_kind_does_not() {
        let dir = tempfile::tempdir().expect("a folder");
        let hit = dir.path().join("hit.wav");
        std::fs::write(&hit, wav(800)).unwrap();
        let fake = dir.path().join("fake.ogg");
        std::fs::write(&fake, b"not a sound").unwrap();
        let (mixer, _source) = rodio::mixer::mixer(
            std::num::NonZero::new(2).unwrap(),
            std::num::NonZero::new(44_100).unwrap(),
        );
        let once = start(&mixer, &hit, false).expect("the wav plays");
        assert_eq!(once.len(), 1);
        assert!(start(&mixer, &hit, true).is_some());
        assert!(start(&mixer, &fake, false).is_none());
        assert!(start(&mixer, &dir.path().join("gone.wav"), false).is_none());
    }

    #[test]
    fn script_sound_sets_the_level() {
        assert_eq!(level_of(true, 100), 1.0);
        assert_eq!(level_of(true, 40), 0.4);
        assert_eq!(level_of(true, 250), 1.0);
        assert_eq!(level_of(false, 100), 0.0);
    }
}
