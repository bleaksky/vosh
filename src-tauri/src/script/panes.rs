//! The panes the plugins of a session draw with `mud.pane`, each kept by
//! its plugin and id with its title, the words beside its name and its
//! blocks. A step marks each pane it changes or removes, and the session
//! sends what changed once per flush on `session://lua-panes`, so the
//! Room.Weather and Char.State that come with every prompt send one
//! event a read. The main window reads every pane as it opens through
//! `lua_panes_get`.

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;
use vosh_script::{GaugeMarks, GaugeText, PaneBlock, PaneColor};

/// One block of a pane as the page reads it, told apart by `kind`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub(crate) enum Block {
    /// `color` goes only when the plugin gave the row one.
    Row {
        label: String,
        value: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        color: Option<Color>,
    },
    /// `color` and `track` go only when the plugin picked one, and
    /// `show` only when the gauge shows more or less than its percent,
    /// with `text` for words of the plugin's own.
    Gauge {
        label: String,
        value: f64,
        max: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        color: Option<Color>,
        #[serde(skip_serializing_if = "Option::is_none")]
        track: Option<Color>,
        #[serde(skip_serializing_if = "Option::is_none")]
        show: Option<&'static str>,
        #[serde(skip_serializing_if = "Option::is_none")]
        text: Option<String>,
        /// True for a gauge drawn as a bar, left out for the thin meter.
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        bar: bool,
        /// `ticks` or `dashes` in place of the thin meter, left out for
        /// the meter.
        #[serde(skip_serializing_if = "Option::is_none")]
        marks: Option<&'static str>,
    },
    /// A chart of `values`, oldest first, each a share of `max`.
    Chart {
        label: String,
        values: Vec<f64>,
        max: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        color: Option<Color>,
    },
    /// A whole number drawn in large pixels.
    Digits {
        label: String,
        value: i64,
        #[serde(skip_serializing_if = "Option::is_none")]
        color: Option<Color>,
    },
    Line {
        text: String,
    },
    Buttons {
        buttons: Vec<Button>,
    },
    Rule,
}

/// One button as the page reads it. `click` is the id `lua_pane_click`
/// takes, left out for a button that runs nothing.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub(crate) struct Button {
    label: String,
    pressed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    color: Option<Color>,
    #[serde(skip_serializing_if = "Option::is_none")]
    click: Option<i64>,
}

/// A color as the page reads it: `#rrggbb`, or a 256 palette index.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub(crate) enum Color {
    Hex(String),
    Index(u8),
}

impl From<PaneColor> for Color {
    fn from(color: PaneColor) -> Self {
        match color {
            PaneColor::Rgb(r, g, b) => Color::Hex(format!("#{r:02x}{g:02x}{b:02x}")),
            PaneColor::Index(n) => Color::Index(n),
        }
    }
}

impl From<PaneBlock> for Block {
    fn from(block: PaneBlock) -> Self {
        match block {
            PaneBlock::Row {
                label,
                value,
                color,
            } => Block::Row {
                label,
                value,
                color: color.map(Color::from),
            },
            PaneBlock::Gauge {
                label,
                value,
                max,
                color,
                track,
                text,
                bar,
                marks,
            } => {
                let (show, text) = match text {
                    GaugeText::Percent => (None, None),
                    GaugeText::Value => (Some("value"), None),
                    GaugeText::None => (Some("none"), None),
                    GaugeText::Own(words) => (Some("text"), Some(words)),
                };
                Block::Gauge {
                    label,
                    value,
                    max,
                    color: color.map(Color::from),
                    track: track.map(Color::from),
                    show,
                    text,
                    bar,
                    marks: marks.map(|m| match m {
                        GaugeMarks::Ticks => "ticks",
                        GaugeMarks::Dashes => "dashes",
                    }),
                }
            }
            PaneBlock::Chart {
                label,
                values,
                max,
                color,
            } => Block::Chart {
                label,
                values,
                max,
                color: color.map(Color::from),
            },
            PaneBlock::Digits {
                label,
                value,
                color,
            } => Block::Digits {
                label,
                value,
                color: color.map(Color::from),
            },
            PaneBlock::Line(text) => Block::Line { text },
            PaneBlock::Buttons(buttons) => Block::Buttons {
                buttons: buttons
                    .into_iter()
                    .map(|button| Button {
                        label: button.label,
                        pressed: button.pressed,
                        color: button.color.map(Color::from),
                        click: button.click,
                    })
                    .collect(),
            },
            PaneBlock::Rule => Block::Rule,
        }
    }
}

/// What a pane shows.
#[derive(Debug, Clone, Default, PartialEq)]
struct Pane {
    title: String,
    /// The words beside the title, empty for none.
    meta: String,
    blocks: Vec<Block>,
}

/// A pane as the page reads it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub(crate) struct LuaPane {
    pub(crate) plugin: String,
    pub(crate) id: String,
    pub(crate) title: String,
    pub(crate) meta: String,
    pub(crate) blocks: Vec<Block>,
}

/// A pane that went, by its plugin and id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) struct PaneId {
    pub(crate) plugin: String,
    pub(crate) id: String,
}

/// What `session://lua-panes` carries beside the session: each pane that
/// changed since the last send, whole, and each one that went.
#[derive(Debug, Default, PartialEq, Serialize)]
pub(crate) struct LuaPanesPayload {
    pub(crate) panes: Vec<LuaPane>,
    pub(crate) removed: Vec<PaneId>,
}

/// The panes of one session's plugins, and which changed since the last
/// send.
#[derive(Debug, Default)]
pub(crate) struct LuaPanes {
    panes: BTreeMap<(String, String), Pane>,
    /// Each pane changed or removed since the last send.
    dirty: BTreeSet<(String, String)>,
}

impl LuaPanes {
    /// The plugin `plugin` draws the pane `id` under `title`. A pane it
    /// draws again keeps what it shows under the new title.
    pub(crate) fn draw(&mut self, plugin: String, id: String, title: String) {
        let key = (plugin, id);
        self.panes.entry(key.clone()).or_default().title = title;
        self.dirty.insert(key);
    }

    /// Replace what the pane `id` of `plugin` shows. Returns false when
    /// the plugin draws no such pane.
    pub(crate) fn set(&mut self, plugin: String, id: String, blocks: Vec<PaneBlock>) -> bool {
        self.change((plugin, id), |pane| {
            pane.blocks = blocks.into_iter().map(Block::from).collect();
        })
    }

    /// Put `text` beside the name of the pane `id` of `plugin`. Returns
    /// false when the plugin draws no such pane.
    pub(crate) fn meta(&mut self, plugin: String, id: String, text: String) -> bool {
        self.change((plugin, id), |pane| pane.meta = text)
    }

    fn change(&mut self, key: (String, String), edit: impl FnOnce(&mut Pane)) -> bool {
        let Some(pane) = self.panes.get_mut(&key) else {
            return false;
        };
        edit(pane);
        self.dirty.insert(key);
        true
    }

    /// Remove every pane of `plugin`, which turned off, stopped or loads
    /// again. Returns whether it drew any.
    pub(crate) fn drop_plugin(&mut self, plugin: &str) -> bool {
        let gone: Vec<(String, String)> = self
            .panes
            .keys()
            .filter(|(owner, _)| owner == plugin)
            .cloned()
            .collect();
        for key in &gone {
            self.panes.remove(key);
        }
        let any = !gone.is_empty();
        self.dirty.extend(gone);
        any
    }

    /// What changed since the last send, which counts as sent now. None
    /// when nothing did.
    pub(crate) fn take_changes(&mut self) -> Option<LuaPanesPayload> {
        if self.dirty.is_empty() {
            return None;
        }
        let mut payload = LuaPanesPayload::default();
        for (plugin, id) in std::mem::take(&mut self.dirty) {
            match self.panes.get(&(plugin.clone(), id.clone())) {
                Some(pane) => payload.panes.push(view(plugin, id, pane)),
                None => payload.removed.push(PaneId { plugin, id }),
            }
        }
        Some(payload)
    }

    /// Every pane, by plugin and then id.
    pub(crate) fn all(&self) -> Vec<LuaPane> {
        self.panes
            .iter()
            .map(|((plugin, id), pane)| view(plugin.clone(), id.clone(), pane))
            .collect()
    }
}

fn view(plugin: String, id: String, pane: &Pane) -> LuaPane {
    LuaPane {
        plugin,
        id,
        title: pane.title.clone(),
        meta: pane.meta.clone(),
        blocks: pane.blocks.clone(),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn blocks_reach_the_page_tagged_by_kind() {
        let blocks: Vec<Block> = vec![
            PaneBlock::Row {
                label: "Sky".into(),
                value: "rainy".into(),
                color: None,
            }
            .into(),
            PaneBlock::Row {
                label: "Chest".into(),
                value: "Damage".into(),
                color: Some(PaneColor::Rgb(0x2e, 0x7d, 0x32)),
            }
            .into(),
            PaneBlock::Gauge {
                label: "Health".into(),
                value: 1020.0,
                max: 1200.0,
                color: None,
                track: None,
                text: GaugeText::Percent,
                bar: false,
                marks: None,
            }
            .into(),
            PaneBlock::Gauge {
                label: "Beast".into(),
                value: 25.0,
                max: 110.0,
                color: Some(PaneColor::Rgb(0x3b, 0x6f, 0xd4)),
                track: Some(PaneColor::Index(5)),
                text: GaugeText::Own("novice".into()),
                bar: false,
                marks: None,
            }
            .into(),
            PaneBlock::Gauge {
                label: "Beast".into(),
                value: 25.0,
                max: 110.0,
                color: None,
                track: None,
                text: GaugeText::Value,
                bar: true,
                marks: Some(GaugeMarks::Dashes),
            }
            .into(),
            PaneBlock::Chart {
                label: "Health".into(),
                values: vec![90.0, 80.0],
                max: 100.0,
                color: None,
            }
            .into(),
            PaneBlock::Digits {
                label: "Tick".into(),
                value: 42,
                color: Some(PaneColor::Index(2)),
            }
            .into(),
            PaneBlock::Line("{red}Coastal North{reset}".into()).into(),
            PaneBlock::Buttons(vec![
                vosh_script::PaneButton {
                    label: "Sneak".into(),
                    pressed: true,
                    color: Some(PaneColor::Rgb(0x3b, 0x6f, 0xd4)),
                    click: Some(41),
                },
                vosh_script::PaneButton {
                    label: "Idle".into(),
                    pressed: false,
                    color: None,
                    click: None,
                },
            ])
            .into(),
            PaneBlock::Rule.into(),
        ];
        assert_eq!(
            serde_json::to_value(&blocks).expect("json"),
            json!([
                {"kind": "row", "label": "Sky", "value": "rainy"},
                {"kind": "row", "label": "Chest", "value": "Damage", "color": "#2e7d32"},
                {"kind": "gauge", "label": "Health", "value": 1020.0, "max": 1200.0},
                {"kind": "gauge", "label": "Beast", "value": 25.0, "max": 110.0,
                 "color": "#3b6fd4", "track": 5, "show": "text", "text": "novice"},
                {"kind": "gauge", "label": "Beast", "value": 25.0, "max": 110.0, "show": "value",
                 "bar": true, "marks": "dashes"},
                {"kind": "chart", "label": "Health", "values": [90.0, 80.0], "max": 100.0},
                {"kind": "digits", "label": "Tick", "value": 42, "color": 2},
                {"kind": "line", "text": "{red}Coastal North{reset}"},
                {"kind": "buttons", "buttons": [
                    {"label": "Sneak", "pressed": true, "color": "#3b6fd4", "click": 41},
                    {"label": "Idle", "pressed": false},
                ]},
                {"kind": "rule"},
            ])
        );
    }

    #[test]
    fn a_change_sends_once_and_a_removal_names_the_pane() {
        let mut panes = LuaPanes::default();
        assert_eq!(panes.take_changes(), None);
        panes.draw("weather_pane".into(), "weather".into(), "Weather".into());
        assert!(panes.meta(
            "weather_pane".into(),
            "weather".into(),
            "Coastal North".into()
        ));
        assert!(!panes.meta("weather_pane".into(), "worth".into(), "x".into()));
        let sent = panes.take_changes().expect("a change");
        assert_eq!(sent.panes.len(), 1);
        assert_eq!(sent.panes[0].meta, "Coastal North");
        assert_eq!(panes.take_changes(), None);
        assert!(!panes.drop_plugin("worth_pane"));
        assert!(panes.drop_plugin("weather_pane"));
        assert_eq!(
            panes.take_changes(),
            Some(LuaPanesPayload {
                panes: Vec::new(),
                removed: vec![PaneId {
                    plugin: "weather_pane".into(),
                    id: "weather".into(),
                }],
            })
        );
        assert_eq!(panes.all(), Vec::new());
    }
}
