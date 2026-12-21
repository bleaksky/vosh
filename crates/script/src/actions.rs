//! Side-effect intents produced by Lua callbacks. The script engine queues
//! these into the per-Lua-state app data; the session loop drains the queue
//! after each callback returns and applies them under the profile lock.

use std::time::Duration;

use vosh_automation::alert::AlertParts;
use vosh_automation::vars::Scope;

use crate::color::PaneColor;
use crate::owner::Owner;

#[derive(Debug, Clone, PartialEq)]
pub enum Action {
    /// Bytes to send to the server, with CRLF appended by the session.
    Send(String),
    /// Run text through the input pipeline (vars, aliases, slash
    /// commands), for the Lua of `owner`, which decides the slash
    /// commands the line may run.
    Input {
        owner: Owner,
        line: String,
    },
    /// Echo a line locally to the terminal pane.
    Echo(String),
    /// Hide the line the trigger that runs now matched, from `mud.gag`.
    Gag,
    /// Draw a bar of `color` beside the line the trigger that runs now
    /// matched, from `mud.mark`, naming `owner` as the one that marked it.
    Mark {
        owner: Owner,
        color: vosh_automation::trigger::MarkColor,
    },
    /// Keep the line the trigger that runs now matched out of the log,
    /// from `mud.skip_log`. The line still shows.
    SkipLog,
    /// Stop writing this session's lines to the log, from
    /// `mud.pause_log`, until `mud.resume_log`.
    PauseLog,
    /// Write this session's lines to the log again, from
    /// `mud.resume_log`.
    ResumeLog,
    /// Show this text in place of the line the trigger that runs now
    /// matched, from `mud.replace`. Its color tokens, like `{red}`, turn
    /// to colors as it shows.
    Replace(String),
    /// Insert or replace an alias you keep, which Vosh saves.
    SetAlias {
        name: String,
        expansion: String,
    },
    RemoveAlias(String),
    /// Make an alias for the plugin `plugin`, which lasts for the
    /// session and is never saved.
    SetPluginAlias {
        plugin: String,
        name: String,
        expansion: String,
    },
    /// Remove the alias `name` when the plugin `plugin` made it.
    RemovePluginAlias {
        plugin: String,
        name: String,
    },
    /// End what the plugin of this name left with the session, its
    /// aliases and its alerts. Vosh adds it itself when the plugin turns
    /// off, stops or loads again.
    DropPlugin(String),
    /// Insert or replace a variable.
    SetVar {
        scope: Scope,
        name: String,
        value: String,
    },
    RemoveVar(String),
    /// Put a list in place, its items in order.
    SetList {
        scope: Scope,
        name: String,
        items: Vec<String>,
    },
    /// Insert or replace a session-scoped "prompt var" — a key/value pair
    /// the vitals template resolver reads with priority over GMCP. Used
    /// by `#prompt`-style triggers to feed hp/mn/mv etc. directly from
    /// parsed prompt text.
    SetPromptVar {
        name: String,
        value: String,
    },
    /// Remove a prompt var by name.
    RemovePromptVar(String),
    /// Toggle a group across the trigger, alias, macro and timer stores.
    /// Same as the `#group <name> on|off` slash command. Mirrors the
    /// unified scope so a single Lua call flips every store sharing
    /// that group name.
    SetGroupEnabled {
        name: String,
        enabled: bool,
    },
    /// Insert or replace a regex trigger that fires a Lua callback by id.
    /// It replaces the trigger of its name that `owner` shares names
    /// with, so two plugins can each have a trigger of the same name.
    SetLuaTrigger {
        owner: Owner,
        name: String,
        pattern: String,
        callback_id: i64,
    },
    /// Remove the Lua trigger `name` that `owner` shares names with.
    RemoveLuaTrigger {
        owner: Owner,
        name: String,
    },
    /// Subscribe a Lua callback to a GMCP package.
    SubscribeGmcp {
        package: String,
        callback_id: i64,
    },
    /// Add a Lua callback that gives words for Tab completion, from
    /// `mud.on_complete`. The engine keeps it, so the session never sees
    /// this action.
    SubscribeComplete {
        callback_id: i64,
    },
    /// Play a sound file once, over any others that play, from
    /// `mud.play_sound`. `file` names a file in the folder of the plugin
    /// that asked, or in `scripts`, and `volume` runs from 0 to 1.
    PlaySound {
        owner: Owner,
        file: String,
        volume: f32,
    },
    /// Play a music file in place of the one that plays, from
    /// `mud.play_music`, over again from the start when `looped`.
    PlayMusic {
        owner: Owner,
        file: String,
        volume: f32,
        looped: bool,
    },
    /// Stop the music, from `mud.stop_music`.
    StopMusic,
    /// Schedule a one-shot Lua callback after a duration.
    Timer {
        delay: Duration,
        callback_id: i64,
        timer_id: u32,
    },
    /// Cancel a previously scheduled timer.
    CancelTimer(u32),
    /// A line from `print` or `mud.log`, for the terminal under the
    /// `[lua]` tag, from the Lua of `owner`, whose call printed it.
    Log {
        owner: Owner,
        text: String,
    },
    /// A Lua error, with its file and line where Lua knows them, or a
    /// line about a stop or the action cap, about the Lua of `owner`.
    /// The terminal shows it under the `[lua]` tag in red. `at` is the
    /// place Lua names, which the Scripts page marks in its editor. Vosh
    /// adds these itself, so no call's action cap counts them.
    Error {
        owner: Owner,
        text: String,
        at: Option<Place>,
    },
    /// A sentence Vosh writes about the Lua of `owner`, such as how long
    /// a stopped plugin stays off. The terminal shows it under the
    /// `[lua]` tag in the default color. Vosh adds these itself, so no
    /// call's action cap counts them.
    Note {
        owner: Owner,
        text: String,
    },
    /// Ring an alert, from `mud.alert`, for the Lua of `owner`, which
    /// ends the alerts of a plugin as the plugin turns off.
    Alert {
        owner: Owner,
        title: String,
        /// What a banner shows under the title with Title and words.
        text: Option<String>,
        parts: AlertParts,
    },
    /// A pane the plugin `plugin` draws, from `mud.pane`. Add a pane
    /// lists it by `title`, and a layout keeps it by `plugin` and `id`.
    Pane {
        plugin: String,
        id: String,
        title: String,
    },
    /// Replace what the pane `id` of the plugin `plugin` shows.
    PaneSet {
        plugin: String,
        id: String,
        blocks: Vec<PaneBlock>,
    },
    /// The words beside the name of the pane `id` of `plugin`.
    PaneMeta {
        plugin: String,
        id: String,
        text: String,
    },
}

/// One button of a pane.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PaneButton {
    pub label: String,
    /// Drawn pressed in, for a state that is on.
    pub pressed: bool,
    /// Its tint, the pane's own when None.
    pub color: Option<PaneColor>,
    /// The id a click sends back, which names the function the button
    /// runs. None for a button with no `on_click`, which rests.
    pub click: Option<i64>,
}

impl PaneBlock {
    /// The click ids of the block's buttons.
    pub(crate) fn clicks(&self) -> impl Iterator<Item = i64> + '_ {
        let buttons: &[PaneButton] = match self {
            PaneBlock::Buttons(buttons) => buttons,
            _ => &[],
        };
        buttons.iter().filter_map(|button| button.click)
    }
}

/// What a gauge shows beside its meter.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum GaugeText {
    /// Its percent, as the Group pane shows.
    #[default]
    Percent,
    /// Its value over its max, like `25 / 110`.
    Value,
    /// Nothing.
    None,
    /// The plugin's own words.
    Own(String),
}

/// The marks a gauge draws in place of its meter, from its `style`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GaugeMarks {
    /// Thin ticks, two pixels apart, the tallest at the value, as the
    /// Ticks vitals draw.
    Ticks,
    /// Eighteen short dashes, the last one filled in part, as the
    /// Dashes vitals draw.
    Dashes,
}

/// One block of a pane a plugin draws, which the page shows as text.
#[derive(Debug, Clone, PartialEq)]
pub enum PaneBlock {
    /// A label and a value on one row. `color` paints the row's ground,
    /// the pane's own when None.
    Row {
        label: String,
        value: String,
        color: Option<PaneColor>,
    },
    /// A row with a meter, filled `value` of `max`. `color` paints the
    /// fill and `track` the part left empty, each the pane's own when
    /// None.
    Gauge {
        label: String,
        value: f64,
        max: f64,
        color: Option<PaneColor>,
        track: Option<PaneColor>,
        text: GaugeText,
        /// Drawn as a bar the width of the row, with the label and the
        /// text inside it, in place of the thin meter.
        bar: bool,
        /// Ticks or dashes in place of the thin meter, None for the meter.
        marks: Option<GaugeMarks>,
    },
    /// A chart of `values`, oldest first, each a share of `max`, as a
    /// line over a dithered area. `color` paints both, the pane's own
    /// when None.
    Chart {
        label: String,
        values: Vec<f64>,
        max: f64,
        color: Option<PaneColor>,
    },
    /// A whole number of up to four characters, minus sign included,
    /// drawn in large pixels under its label.
    Digits {
        label: String,
        value: i64,
        color: Option<PaneColor>,
    },
    /// A line in the terminal font, with Vosh color codes.
    Line(String),
    /// One row of buttons.
    Buttons(Vec<PaneButton>),
    /// A thin line between blocks.
    Rule,
}

impl PaneBlock {
    /// How many bytes of text the block holds.
    fn text_len(&self) -> usize {
        match self {
            PaneBlock::Row { label, value, .. } => label.len() + value.len(),
            PaneBlock::Gauge { label, text, .. } => {
                label.len()
                    + match text {
                        GaugeText::Own(words) => words.len(),
                        _ => 0,
                    }
            }
            PaneBlock::Chart { label, values, .. } => label.len() + 8 * values.len(),
            PaneBlock::Digits { label, .. } | PaneBlock::Line(label) => label.len(),
            PaneBlock::Buttons(buttons) => buttons.iter().map(|b| b.label.len()).sum(),
            PaneBlock::Rule => 0,
        }
    }
}

/// Where in your Lua an error or a stop happened: the chunk as Lua
/// names it in a message, like `vitals_alert/main.lua` or `#lua`, and
/// the line.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Place {
    pub source: String,
    pub line: u32,
}

impl Action {
    /// How many bytes of text the action holds, which the text a call
    /// may queue counts.
    pub(crate) fn text_len(&self) -> usize {
        match self {
            Action::Send(text)
            | Action::Input { line: text, .. }
            | Action::Echo(text)
            | Action::Replace(text)
            | Action::RemoveAlias(text)
            | Action::DropPlugin(text)
            | Action::RemoveVar(text)
            | Action::RemovePromptVar(text)
            | Action::Log { text, .. }
            | Action::Error { text, .. }
            | Action::Note { text, .. } => text.len(),
            Action::SetAlias { name, expansion } => name.len() + expansion.len(),
            Action::SetPluginAlias {
                plugin,
                name,
                expansion,
            } => plugin.len() + name.len() + expansion.len(),
            Action::RemovePluginAlias { plugin, name } => plugin.len() + name.len(),
            Action::SetVar { name, value, .. } | Action::SetPromptVar { name, value } => {
                name.len() + value.len()
            }
            Action::SetList { name, items, .. } => {
                name.len() + items.iter().map(String::len).sum::<usize>()
            }
            Action::SetGroupEnabled { name, .. } | Action::RemoveLuaTrigger { name, .. } => {
                name.len()
            }
            Action::SetLuaTrigger { name, pattern, .. } => name.len() + pattern.len(),
            Action::SubscribeGmcp { package, .. } => package.len(),
            Action::PlaySound { file, .. } | Action::PlayMusic { file, .. } => file.len(),
            Action::SubscribeComplete { .. }
            | Action::StopMusic
            | Action::Timer { .. }
            | Action::CancelTimer(_)
            | Action::Gag
            | Action::Mark { .. }
            | Action::SkipLog
            | Action::PauseLog
            | Action::ResumeLog => 0,
            Action::Alert {
                title, text, parts, ..
            } => {
                title.len()
                    + text.as_ref().map_or(0, String::len)
                    + parts.sound.as_ref().map_or(0, String::len)
            }
            Action::Pane { plugin, id, title } => plugin.len() + id.len() + title.len(),
            Action::PaneSet { plugin, id, blocks } => {
                plugin.len() + id.len() + blocks.iter().map(PaneBlock::text_len).sum::<usize>()
            }
            Action::PaneMeta { plugin, id, text } => plugin.len() + id.len() + text.len(),
        }
    }

    /// True for an action that registers something for its owner or
    /// takes a registration away, which a failed load takes back so the
    /// owner keeps what it had.
    pub(crate) fn registers(&self) -> bool {
        matches!(
            self,
            Action::SetLuaTrigger { .. }
                | Action::RemoveLuaTrigger { .. }
                | Action::SubscribeGmcp { .. }
                | Action::SubscribeComplete { .. }
                | Action::Timer { .. }
                | Action::SetPluginAlias { .. }
                | Action::RemovePluginAlias { .. }
                | Action::Pane { .. }
        )
    }
}
