// The broadcast that tells every other window which UI config fields
// changed, and the follower that keeps a window on a config the backend
// replaced.

import { emit, type UnlistenFn } from '@tauri-apps/api/event';
import { activeThemeFor, themePrefsOf } from '../theme/theme';
import { resolveThemeTerminalColors } from '../theme/themes';
import { affectsDisplayOf } from './affects';
import {
  AFFECTS_DISPLAY_CHANGED,
  BASE_ANSI_CHANGED,
  BLINK_TEXT_CHANGED,
  SCROLLBACK_LINES_CHANGED,
  WHEEL_LINES_CHANGED,
  SCREEN_READER_CHANGED,
  BRIGHT_BOLD_CHANGED,
  CHIP_STYLE_CHANGED,
  COLOR_VISION_CHANGED,
  CUSTOM_THEMES_CHANGED,
  ECHO_MACROS_CHANGED,
  FIT_GAME_COLORS_CHANGED,
  FONT_CHANGED,
  GAME_TIME_CHANGED,
  STATUS_STYLE_CHANGED,
  PANEL_SIDE_CHANGED,
  STATS_STYLE_CHANGED,
  GROUP_STYLE_CHANGED,
  INPUT_CURSOR_STYLE_CHANGED,
  INPUT_ECHO_COLOR_CHANGED,
  INPUT_ECHO_MARK_CHANGED,
  INPUT_LINE_LOOK_CHANGED,
  INPUT_LINE_MARK_CHANGED,
  INPUT_TYPE_COLORS_CHANGED,
  KEEP_LAST_CHANGED,
  PASTE_LINE_DELAY_CHANGED,
  READABLE_HIGHLIGHTS_CHANGED,
  SPELLCHECK_PROMPT_CHANGED,
  WRITING_OFFER_CHANGED,
  WRITING_ASK_POST_CHANGED,
  SPLIT_DIVIDER_CHANGED,
  TERMINAL_LINE_HEIGHT_CHANGED,
  THEME_CHANGED,
  THEME_PREFS_CHANGED,
  THEME_TERMINAL_COLORS_CHANGED,
  TICK_COUNT_CHANGED,
  TRACKED_AFFECTS_CHANGED,
  VITALS_OPTIONS_CHANGED,
  VITALS_TEXT_CHANGED,
  PHOSPHOR_LOOK_CHANGED,
  GLASS_LOOK_CHANGED,
  MAP_BEHIND_CHANGED,
} from './events';
import { phosphorLookOf } from './phosphorLook';
import { glassLookOf } from './glassLook';
import { mapBehindOf, type MapBehind } from './mapBehind';
import { screenReaderOf } from './screenReader';
import {
  fetchUiConfig,
  subscribeUiConfigReplaced,
  type StatusStyle,
  type UiConfig,
} from './uiConfig';
import { type FontChange } from './uiConfigEvents';
import { echoMarkOptionsOf, lineLookOf, typeColorsOf } from './uiConfigInput';
import {
  vitalsOptionsOf,
  vitalsTextOf,
  type VitalsOptions,
  type VitalsTextChange,
} from './uiConfigVitals';

function fontChangeOf(config: UiConfig): FontChange {
  return {
    family: config.font_family,
    size: config.font_size,
    panel: config.panel_font,
    panelSize: config.panel_font_size,
  };
}

async function emitChanged<T>(
  event: string,
  value: T,
  prevValue: T | undefined,
  equal: (a: T, b: T) => boolean = Object.is,
): Promise<void> {
  if (prevValue !== undefined && equal(value, prevValue)) return;
  try {
    await emit(event, value);
  } catch {
    // Tauri bus unavailable (dev preview, window not yet ready); the
    // same-window in-process state is already updated by the caller.
  }
}

// Cheap deep-equality for the structured fields. Each one, like
// custom_themes, is a small bounded object, so JSON round-trip is
// faster (and more predictable) than a hand-rolled walker.
function deepEqual<T>(a: T, b: T): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Fire the cross-window `vosh://*-changed` event fan-out for every
// field in `config` that differs from `before`, or for every field when
// there is no `before`. The Settings save passes what its fields held
// before your edits, so a font size nudge sends only the font, and the
// main window's followReplacedUiConfig sends every field after a
// replace, so every window's per-field subscriber sees the new value.
export async function broadcastUiConfigChanges(config: UiConfig, before?: UiConfig): Promise<void> {
  // Custom themes go out first so any other window's theme registry is
  // current by the time `theme-changed` points at a custom theme id.
  await emitChanged(CUSTOM_THEMES_CHANGED, config.custom_themes, before?.custom_themes, deepEqual);
  // The seven theme fields go out whole so Settings and the palette keep
  // current copies. theme-changed carries the id they resolve to, which
  // is `theme` unless follow is on.
  const prefs = themePrefsOf(config);
  const prevPrefs = before ? themePrefsOf(before) : undefined;
  await emitChanged(THEME_PREFS_CHANGED, prefs, prevPrefs, deepEqual);
  const shown = activeThemeFor(config);
  const prevShown = before ? activeThemeFor(before) : undefined;
  await emitChanged(THEME_CHANGED, shown, prevShown);
  await emitChanged<FontChange>(
    FONT_CHANGED,
    fontChangeOf(config),
    before ? fontChangeOf(before) : undefined,
    (a, b) =>
      a.family === b.family &&
      a.size === b.size &&
      a.panel === b.panel &&
      a.panelSize === b.panelSize,
  );
  await emitChanged(
    TERMINAL_LINE_HEIGHT_CHANGED,
    config.terminal_line_height,
    before?.terminal_line_height,
  );
  await emitChanged(KEEP_LAST_CHANGED, config.keep_last_command, before?.keep_last_command);
  // The event carries the RESOLVED boolean so listeners never see the
  // tri-state. Resolving both sides of the diff means a theme switch
  // with the setting on auto also fires this event when the effective
  // value flips.
  await emitChanged(
    THEME_TERMINAL_COLORS_CHANGED,
    resolveThemeTerminalColors(config.theme_terminal_colors),
    before ? resolveThemeTerminalColors(before.theme_terminal_colors) : undefined,
  );
  await emitChanged(BRIGHT_BOLD_CHANGED, config.bright_bold, before?.bright_bold);
  // Your choice as you made it. Each window reads its own system's
  // reduce motion setting to resolve none.
  await emitChanged(BLINK_TEXT_CHANGED, config.blink_text, before?.blink_text);
  await emitChanged(SCROLLBACK_LINES_CHANGED, config.scrollback_lines, before?.scrollback_lines);
  await emitChanged(WHEEL_LINES_CHANGED, config.wheel_lines, before?.wheel_lines);
  await emitChanged(FIT_GAME_COLORS_CHANGED, config.fit_game_colors, before?.fit_game_colors);
  await emitChanged(COLOR_VISION_CHANGED, config.color_vision, before?.color_vision);
  await emitChanged(
    READABLE_HIGHLIGHTS_CHANGED,
    config.readable_highlights,
    before?.readable_highlights,
  );
  // The four reader choices go out as one, so the page reads lines,
  // the prompt and the burst by the same choices.
  await emitChanged(
    SCREEN_READER_CHANGED,
    screenReaderOf(config),
    before ? screenReaderOf(before) : undefined,
    deepEqual,
  );
  await emitChanged(
    BASE_ANSI_CHANGED,
    config.terminal_base_ansi,
    before?.terminal_base_ansi,
    deepEqual,
  );
  await emitChanged(SPLIT_DIVIDER_CHANGED, config.split_divider_color, before?.split_divider_color);
  await emitChanged(INPUT_ECHO_COLOR_CHANGED, config.input_echo_color, before?.input_echo_color);
  await emitChanged(ECHO_MACROS_CHANGED, config.echo_macros, before?.echo_macros);
  // The mark, its text, its color and Dim go out as one, so an echo
  // never mixes an old mark with a new color.
  await emitChanged(
    INPUT_ECHO_MARK_CHANGED,
    echoMarkOptionsOf(config),
    before ? echoMarkOptionsOf(before) : undefined,
    deepEqual,
  );
  await emitChanged(INPUT_LINE_MARK_CHANGED, config.input_line_mark, before?.input_line_mark);
  // The look and the coloring each go out as one, so the command line
  // never draws an old caret color over a new background.
  await emitChanged(
    INPUT_LINE_LOOK_CHANGED,
    lineLookOf(config),
    before ? lineLookOf(before) : undefined,
    deepEqual,
  );
  await emitChanged(
    INPUT_TYPE_COLORS_CHANGED,
    typeColorsOf(config),
    before ? typeColorsOf(before) : undefined,
    deepEqual,
  );
  await emitChanged(
    PASTE_LINE_DELAY_CHANGED,
    config.paste_line_delay_ms,
    before?.paste_line_delay_ms,
  );
  await emitChanged(SPELLCHECK_PROMPT_CHANGED, config.spellcheck_prompt, before?.spellcheck_prompt);
  await emitChanged(WRITING_OFFER_CHANGED, config.writing_offer, before?.writing_offer);
  await emitChanged(WRITING_ASK_POST_CHANGED, config.writing_ask_post, before?.writing_ask_post);
  await emitChanged(
    INPUT_CURSOR_STYLE_CHANGED,
    config.input_cursor_style,
    before?.input_cursor_style,
  );
  // Your style and every vitals choice go out as one, so a pick moves
  // the footer, the status line and the menu together.
  await emitChanged(
    VITALS_OPTIONS_CHANGED,
    vitalsOptionsOf(config),
    before ? vitalsOptionsOf(before) : undefined,
    deepEqual,
  );
  await emitChanged(
    PHOSPHOR_LOOK_CHANGED,
    phosphorLookOf(config),
    before ? phosphorLookOf(before) : undefined,
    deepEqual,
  );
  await emitChanged(
    GLASS_LOOK_CHANGED,
    glassLookOf(config),
    before ? glassLookOf(before) : undefined,
    deepEqual,
  );
  await emitChanged(
    MAP_BEHIND_CHANGED,
    mapBehindOf(config),
    before ? mapBehindOf(before) : undefined,
    deepEqual,
  );
  await emitChanged(
    VITALS_TEXT_CHANGED,
    vitalsTextOf(config),
    before ? vitalsTextOf(before) : undefined,
    deepEqual,
  );
  await emitChanged(CHIP_STYLE_CHANGED, config.chip_style, before?.chip_style);
  await emitChanged(STATUS_STYLE_CHANGED, config.status_style, before?.status_style);
  await emitChanged(PANEL_SIDE_CHANGED, config.panel_side, before?.panel_side);
  await emitChanged(STATS_STYLE_CHANGED, config.stats_style, before?.stats_style);
  await emitChanged(GROUP_STYLE_CHANGED, config.group_style, before?.group_style);
  await emitChanged(TICK_COUNT_CHANGED, config.tick_count, before?.tick_count);
  await emitChanged(GAME_TIME_CHANGED, config.game_time, before?.game_time);
  const display = affectsDisplayOf(config);
  const prevDisplay = before ? affectsDisplayOf(before) : undefined;
  await emitChanged(AFFECTS_DISPLAY_CHANGED, display, prevDisplay, deepEqual);
  await emitChanged(
    TRACKED_AFFECTS_CHANGED,
    config.tracked_affects,
    before?.tracked_affects,
    deepEqual,
  );
}

/** Tell every window, this one included, your vitals options after
 *  the vitals menu saved a pick, so the footer, the status line and
 *  Settings follow at once. */
export async function broadcastVitalsOptions(options: VitalsOptions): Promise<void> {
  await emitChanged(VITALS_OPTIONS_CHANGED, options, undefined);
}

/** Tell every window, this one included, the explore mode the Map pane's
 *  menu set. */
export async function broadcastMapBehind(next: MapBehind): Promise<void> {
  await emitChanged(MAP_BEHIND_CHANGED, next, undefined);
}

/** Tell every window, this one included, the status line style a
 *  vitals menu pick of Classic or Inset set. */
export async function broadcastStatusStyle(style: StatusStyle): Promise<void> {
  await emitChanged(STATUS_STYLE_CHANGED, style, undefined);
}

/** Tell every window, this one included, your vitals text after the
 *  vitals text card saved it, so Settings shows it. */
export async function broadcastVitalsText(change: VitalsTextChange): Promise<void> {
  await emitChanged(VITALS_TEXT_CHANGED, change, undefined);
}

/** How followReplacedUiConfig hands a window the replaced config. */
export interface FollowReplacedOptions {
  /** After `apply`, send every field to every window. The main window
   *  does this, since Input, the vitals, the prompt, and the other
   *  per-field listeners follow those events, and the backend sends
   *  only a few of them. */
  broadcast?: boolean;
}

/** Keep a window on the live profile's UI config. The backend replaces
 *  it on a profile switch, a #profile load or reset, or an import.
 *  Every replace reads the config again, never sharing a read that
 *  started before it, and hands it to `apply`. Only the newest read
 *  applies. The main window passes `broadcast` and sends every field to
 *  the other windows. */
export async function followReplacedUiConfig(
  apply: (config: UiConfig) => void,
  onError: (error: unknown) => void,
  options: FollowReplacedOptions = {},
): Promise<UnlistenFn> {
  let latestRead = 0;
  const reread = () => {
    const mine = ++latestRead;
    fetchUiConfig()
      .then(async (config) => {
        if (mine !== latestRead) return;
        apply(config);
        if (options.broadcast) await broadcastUiConfigChanges(config);
      })
      .catch(onError);
  };
  return subscribeUiConfigReplaced(reread);
}
