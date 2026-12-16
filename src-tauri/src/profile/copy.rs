//! Copy to other profiles… in Settings > Automation. The page sends the
//! items you picked as JSON in the form a save writes them, and this
//! reads them, says which of them each other profile already has, and
//! puts them in a profile a session plays or in the file of one no
//! session plays.
//!
//! An item is taken in a profile when the profile has one the copy would
//! replace: a trigger or an alias of the same name in the same group, a
//! macro of yours on the same key, or a timer of the same name in the
//! same group, or for a timer with no name, of the same interval and
//! command. A copy never deletes anything else.

use std::collections::BTreeSet;

use serde::Deserialize;
use vosh_automation::alias::Alias;
use vosh_automation::trigger::{Trigger, TriggerStore};

use crate::loadouts::presets::{hold_profile_keys, hold_taken_keys};
use crate::profile::file::ProfileConfig;
use crate::profile::live::{Macro, Profile, Timer};

/// A timer as the page sends it. Its id belongs to the profile it came
/// from, so the copy takes a new one.
#[derive(Debug, Clone, Deserialize)]
struct SentTimer {
    #[serde(default)]
    name: String,
    interval_secs: u32,
    command: String,
    #[serde(default)]
    enabled: bool,
    #[serde(default)]
    group: Option<String>,
}

/// The items of one kind that a copy carries, cleaned the way a save
/// cleans them.
#[derive(Debug, Clone)]
pub(crate) enum CopyItems {
    Triggers(Vec<Trigger>),
    Aliases(Vec<Alias>),
    Macros(Vec<Macro>),
    Timers(Vec<Timer>),
}

/// A trimmed group, None for a blank one.
fn group_of(group: Option<&str>) -> Option<String> {
    group
        .map(str::trim)
        .filter(|g| !g.is_empty())
        .map(str::to_string)
}

/// What a timer is known by in a copy, see the module notes.
fn timer_id(t: &Timer) -> (Option<&str>, &str, u32, &str) {
    let group = t.group.as_deref();
    if t.name.is_empty() {
        (group, "", t.interval_secs, t.command.as_str())
    } else {
        (group, t.name.as_str(), 0, "")
    }
}

impl CopyItems {
    /// Read `json`, the items of `kind`, which is `triggers`, `aliases`,
    /// `macros` or `timers`. An item a preset added stays out, since its
    /// preset brings it to any profile that turns the preset on. A
    /// trigger whose pattern does not compile, or a macro or timer with
    /// nothing to send, is an error in a sentence, and nothing copies.
    pub(crate) fn parse(kind: &str, json: &str) -> Result<Self, String> {
        let bad = |e: serde_json::Error| format!("Vosh couldn't read the items to copy. {e}");
        match kind {
            "triggers" => {
                let sent: Vec<Trigger> = serde_json::from_str(json).map_err(bad)?;
                let mut out = Vec::with_capacity(sent.len());
                for t in sent.into_iter().filter(|t| t.preset.is_none()) {
                    let mut check = TriggerStore::new();
                    check
                        .set(t.clone())
                        .map_err(|e| format!("The trigger {} can't be copied. {e}", t.label()))?;
                    out.push(t);
                }
                Ok(Self::Triggers(out))
            }
            "aliases" => {
                let sent: Vec<Alias> = serde_json::from_str(json).map_err(bad)?;
                let mut out = Vec::with_capacity(sent.len());
                for mut a in sent {
                    a.name = a.name.trim().to_string();
                    a.group = group_of(a.group.as_deref());
                    if a.name.is_empty() {
                        return Err("An alias with no name can't be copied.".into());
                    }
                    out.push(a);
                }
                Ok(Self::Aliases(out))
            }
            "macros" => {
                let sent: Vec<Macro> = serde_json::from_str(json).map_err(bad)?;
                let mut out = Vec::with_capacity(sent.len());
                for mut m in sent.into_iter().filter(|m| m.preset.is_none()) {
                    m.key = m.key.trim().to_string();
                    m.command = m.command.trim().to_string();
                    m.group = group_of(m.group.as_deref());
                    if m.key.is_empty() || m.command.is_empty() {
                        return Err("A macro needs a key and a command to be copied.".into());
                    }
                    out.push(m);
                }
                Ok(Self::Macros(out))
            }
            "timers" => {
                let sent: Vec<SentTimer> = serde_json::from_str(json).map_err(bad)?;
                let mut out = Vec::with_capacity(sent.len());
                for t in sent {
                    let command = t.command.trim().to_string();
                    if command.is_empty() {
                        return Err("A timer needs a command to be copied.".into());
                    }
                    out.push(Timer {
                        id: 0,
                        name: t.name.trim().to_string(),
                        interval_secs: t.interval_secs.max(1),
                        command,
                        enabled: t.enabled,
                        group: group_of(t.group.as_deref()),
                    });
                }
                Ok(Self::Timers(out))
            }
            other => Err(format!("Vosh can't copy {other}.")),
        }
    }

    /// Whether every character shares this kind in loadout mode, so there
    /// is no other profile to copy it to. Timers stay per profile.
    pub(crate) fn shared_in_loadouts(&self) -> bool {
        !matches!(self, Self::Timers(_))
    }

    /// Which of the items, by place in the list, the live profile `p` has.
    pub(crate) fn taken_live(&self, p: &Profile) -> Vec<usize> {
        match self {
            Self::Triggers(items) => taken(items, |t| {
                let (group, name) = t.id();
                p.triggers.get_in(group, name).is_some()
            }),
            Self::Aliases(items) => taken(items, |a| {
                let (group, name) = a.id();
                p.aliases.get_in(group, name).is_some()
            }),
            Self::Macros(items) => taken(items, |m| yours_on(&p.macros, &m.key).is_some()),
            Self::Timers(items) => taken(items, |t| same_timer(&p.timers, t).is_some()),
        }
    }

    /// Which of the items, by place in the list, the profile file `c` has.
    pub(crate) fn taken_file(&self, c: &ProfileConfig) -> Vec<usize> {
        match self {
            Self::Triggers(items) => taken(items, |t| c.triggers.iter().any(|x| x.id() == t.id())),
            Self::Aliases(items) => taken(items, |a| c.aliases.iter().any(|x| x.id() == a.id())),
            Self::Macros(items) => taken(items, |m| yours_on(&c.macros, &m.key).is_some()),
            Self::Timers(items) => taken(items, |t| same_timer(&c.timers, t).is_some()),
        }
    }

    /// Put the items in the live profile `p`. One it has already takes
    /// the copy's place when `replace` is on, and stays as it is when it
    /// is off. Answers how many went in.
    pub(crate) fn copy_live(&self, p: &mut Profile, replace: bool) -> usize {
        let skip = self.taken_live(p);
        let wanted = |i: usize| replace || !skip.contains(&i);
        let mut count = 0;
        match self {
            Self::Triggers(items) => {
                for (i, t) in items.iter().enumerate() {
                    if wanted(i) && p.triggers.set(t.clone()).is_ok() {
                        count += 1;
                    }
                }
            }
            Self::Aliases(items) => {
                for (i, a) in items.iter().enumerate() {
                    if wanted(i) {
                        p.aliases.set(a.clone());
                        count += 1;
                    }
                }
            }
            Self::Macros(items) => {
                count = put_macros(&mut p.macros, items, wanted);
                hold_profile_keys(p);
            }
            Self::Timers(items) => count = put_timers(&mut p.timers, items, wanted),
        }
        count
    }

    /// Put the items in the profile file `c`, as [`CopyItems::copy_live`]
    /// does in a live profile.
    pub(crate) fn copy_file(&self, c: &mut ProfileConfig, replace: bool) -> usize {
        let skip = self.taken_file(c);
        let wanted = |i: usize| replace || !skip.contains(&i);
        match self {
            Self::Triggers(items) => {
                put_by_id(&mut c.triggers, items, wanted, |a, b| a.id() == b.id())
            }
            Self::Aliases(items) => {
                put_by_id(&mut c.aliases, items, wanted, |a, b| a.id() == b.id())
            }
            Self::Macros(items) => {
                let count = put_macros(&mut c.macros, items, wanted);
                // Loadout mode refuses macros, so no group is kept off
                // across characters here, see `hold_profile_keys`.
                hold_taken_keys(&mut c.macros, &BTreeSet::new());
                count
            }
            Self::Timers(items) => put_timers(&mut c.timers, items, wanted),
        }
    }
}

/// The places in `items` where `has` holds.
fn taken<T>(items: &[T], has: impl Fn(&T) -> bool) -> Vec<usize> {
    items
        .iter()
        .enumerate()
        .filter(|(_, item)| has(item))
        .map(|(i, _)| i)
        .collect()
}

/// The items of `items` whose place `wanted` takes.
fn wanted_items<'a, T>(
    items: &'a [T],
    wanted: &'a impl Fn(usize) -> bool,
) -> impl Iterator<Item = &'a T> {
    items
        .iter()
        .enumerate()
        .filter(|(i, _)| wanted(*i))
        .map(|(_, item)| item)
}

/// Where the macro of yours on `key` sits in `macros`.
fn yours_on(macros: &[Macro], key: &str) -> Option<usize> {
    macros
        .iter()
        .position(|m| m.preset.is_none() && m.key == key)
}

/// The timer in `timers` a copy of `t` would replace.
fn same_timer(timers: &[Timer], t: &Timer) -> Option<usize> {
    timers.iter().position(|x| timer_id(x) == timer_id(t))
}

/// Put each wanted item of `items` in `list`, in the place of the one
/// `same` finds or at the end. Answers how many went in.
fn put_by_id<T: Clone>(
    list: &mut Vec<T>,
    items: &[T],
    wanted: impl Fn(usize) -> bool,
    same: impl Fn(&T, &T) -> bool,
) -> usize {
    let mut count = 0;
    for item in wanted_items(items, &wanted) {
        match list.iter().position(|x| same(x, item)) {
            Some(at) => list[at] = item.clone(),
            None => list.push(item.clone()),
        }
        count += 1;
    }
    count
}

/// Put each wanted macro of `items` in `macros`, over yours on its key
/// or at the end. A preset's macro on the key stays, and the caller holds
/// it off.
fn put_macros(macros: &mut Vec<Macro>, items: &[Macro], wanted: impl Fn(usize) -> bool) -> usize {
    let mut count = 0;
    for m in wanted_items(items, &wanted) {
        match yours_on(macros, &m.key) {
            Some(at) => macros[at] = m.clone(),
            None => macros.push(m.clone()),
        }
        count += 1;
    }
    count
}

/// Put each wanted timer of `items` in `timers`. One that replaces a
/// timer keeps that timer's id, so its next firing holds, and a new one
/// takes the next free id.
fn put_timers(timers: &mut Vec<Timer>, items: &[Timer], wanted: impl Fn(usize) -> bool) -> usize {
    let mut count = 0;
    for t in wanted_items(items, &wanted) {
        match same_timer(timers, t) {
            Some(at) => {
                let id = timers[at].id;
                timers[at] = Timer { id, ..t.clone() };
            }
            None => {
                let id = timers.iter().map(|x| x.id).max().unwrap_or(0) + 1;
                timers.push(Timer { id, ..t.clone() });
            }
        }
        count += 1;
    }
    count
}

#[cfg(test)]
mod tests;
