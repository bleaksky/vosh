// The active profile's pane layout, which the backend saves and sends
// when it changes outside this window, and the reset of any profile's
// panes. panel/paneLayout.ts sanitizes every tree it reads. Each call
// returns the Tauri promise as it is. Then the panes a session's plugins
// draw with mud.pane, which stores/session/luaPanesStore.ts keeps.

import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { PaneLayout } from '../panel/paneLayout';
import { LUA_PANES, PANE_LAYOUT_CHANGED } from './events';
import { sessionOf } from './session';

/** The active profile's pane layout, as the backend sends it. Pages
 *  read it through getPaneLayout in panel/paneLayout.ts, which cleans it. */
export function paneLayoutGet(): Promise<unknown> {
  return invoke<unknown>('pane_layout_get');
}

/** Save the active profile's pane layout, with the generation the
 *  edited tree was read at. False when the backend refused it, since the
 *  profile it came from has been swapped out since. Pages save through
 *  setPaneLayout in panel/paneLayout.ts, which batches a drag and keeps
 *  the save from coming back as a change. */
export function paneLayoutSet(save: {
  layout: PaneLayout;
  generation: number | null;
}): Promise<boolean> {
  return invoke<boolean>('pane_layout_set', { ...save });
}

/** Put a profile's panes back to the stock map over affects tree,
 *  keeping whether its panel shows and how wide it is. Returns the new
 *  layout as the backend sends it. The live profile saves it at once and
 *  every window hears it through vosh://pane-layout-changed. Pages reset
 *  through resetPaneLayout in panel/paneLayout.ts, which cleans the tree. */
export function paneLayoutReset(profile?: string | null): Promise<unknown> {
  return invoke<unknown>('pane_layout_reset', { profile: profile ?? null });
}

/** Give the profile `profile` the panel and sidebar trees of `layout`,
 *  keeping whether its panel shows and how wide it is, as a move in
 *  Settings > Characters does. Saves and tells the windows as
 *  paneLayoutReset does. Done in arrange mode sets `arranged`, so the
 *  layout it replaces always joins the earlier ones. Pages move through
 *  setProfileTrees in panel/paneLayout.ts, which cleans the tree. */
export function paneTreesSet(
  profile: string,
  layout: PaneLayout,
  arranged = false,
): Promise<unknown> {
  return invoke<unknown>('pane_trees_set', { profile, layout, arranged });
}

/** Why a layout gave way, `Why` in src-tauri/src/profile/layout_history.rs. */
export type EarlierWhy = 'change' | 'arrange' | 'reset' | 'restore' | 'update';

/** A layout a profile had before, `Earlier` in
 *  src-tauri/src/profile/layout_history.rs. `until` is when it gave way,
 *  in Unix milliseconds, and names it. `version` is the version that
 *  started, for an update. */
export interface EarlierLayout {
  until: number;
  why: EarlierWhy;
  version?: string;
  panes: unknown;
}

/** The layouts the profile `profile` had before, or the selected
 *  session's, newest first. */
export function paneHistoryGet(profile?: string | null): Promise<EarlierLayout[]> {
  return invoke<EarlierLayout[]>('pane_history_get', { profile: profile ?? null });
}

/** Put back the earlier layout `until` names on the profile `profile`,
 *  or the selected session's, keeping whether its panel shows and how
 *  wide it is. Returns the new layout as the backend sends it, and the
 *  windows hear it as they do a reset. */
export function paneHistoryRestore(profile: string | null, until: number): Promise<unknown> {
  return invoke<unknown>('pane_history_restore', { profile, until });
}

/** Hear a pane layout saved outside this window. Pages hear it through
 *  subscribePaneLayout in panel/paneLayout.ts, which cleans it and holds
 *  it back while a save of their own is out. */
export function subscribePaneLayoutChanged(cb: (payload: unknown) => void): Promise<UnlistenFn> {
  return listen<unknown>(PANE_LAYOUT_CHANGED, (event) => cb(event.payload));
}

/** A color a plugin picked: `#rrggbb`, or a 256 palette index, whose
 *  first sixteen follow your theme. */
export type LuaColor = string | number;

/** What a gauge shows beside its meter: its percent, its value over its
 *  max, nothing, or the plugin's own words in `text`. */
export type LuaGaugeShow = 'percent' | 'value' | 'none' | 'text';

/** One block of a Lua pane, `Block` in src-tauri/src/script/panes.rs.
 *  A line carries Vosh color codes like {red}. A gauge left without a
 *  color, a track or a show draws as the Group pane does, with its
 *  percent. A row with a color draws on that color. */
export type LuaBlock =
  | { kind: 'row'; label: string; value: string; color?: LuaColor }
  | {
      kind: 'gauge';
      label: string;
      value: number;
      max: number;
      color?: LuaColor;
      track?: LuaColor;
      show?: LuaGaugeShow;
      text?: string;
      /** Drawn as a bar the width of the row, its label and words
       *  inside it. */
      bar?: boolean;
      /** Ticks or dashes in place of the thin meter. */
      marks?: 'ticks' | 'dashes';
    }
  | { kind: 'chart'; label: string; values: number[]; max: number; color?: LuaColor }
  | { kind: 'digits'; label: string; value: number; color?: LuaColor }
  | { kind: 'line'; text: string }
  | { kind: 'buttons'; buttons: LuaButton[] }
  | { kind: 'rule' };

/** One button of a Lua pane. `click` is the id luaPaneClick takes, left
 *  out for a button that runs nothing. Each time the plugin draws the
 *  pane its buttons get new ids, so a click on an old one runs nothing. */
export interface LuaButton {
  label: string;
  pressed: boolean;
  color?: LuaColor;
  click?: number;
}

/** A pane a plugin draws, by its plugin and the id mud.pane took, with
 *  its title, the words beside it, empty for none, and its blocks. */
export interface LuaPane {
  plugin: string;
  id: string;
  title: string;
  meta: string;
  blocks: LuaBlock[];
}

/** Run the function of the button `click` names, in `session` or the
 *  selected session. What it sends goes to the game. */
export function luaPaneClick(click: number, session?: number): Promise<void> {
  return invoke('lua_pane_click', { click, session });
}

/** The words the `mud.on_complete` functions of `session` give for
 *  `word`, the word before the caret, in `line`, the whole command line,
 *  which Tab offers first. */
export function luaComplete(word: string, line: string, session?: number): Promise<string[]> {
  return invoke('lua_complete', { word, line, session });
}

/** What changed in a session's Lua panes since the last send: each pane
 *  that changed, whole, and each one that went. */
export interface LuaPanesChange {
  panes: LuaPane[];
  removed: { plugin: string; id: string }[];
}

/** Every pane the plugins of `session` draw, by plugin and then id. */
export function luaPanesGet(session?: number): Promise<LuaPane[]> {
  return invoke<LuaPane[]>('lua_panes_get', { session });
}

/** Hear what the plugins of a session changed in their panes, once per
 *  flush, with that session. */
export function onLuaPanes(
  cb: (change: LuaPanesChange, session: number) => void,
): Promise<UnlistenFn> {
  return listen<LuaPanesChange & { session?: number }>(LUA_PANES, (event) => {
    const { panes, removed } = event.payload;
    cb({ panes, removed }, sessionOf(event.payload));
  });
}
