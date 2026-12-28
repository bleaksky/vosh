import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import {
  BUNDLED_FONTS,
  fontChoices,
  pairChoices,
  panelFontChoices,
  sizeChoicesWithTerminal,
  sizeChoices,
  themeCaption,
} from '../../theme/appearanceSettings';
import { type ColorVision } from '../../theme/gameFit';
import {
  normalizePanelFont,
  PANEL_FONT_DESIGNED,
  PANEL_FONT_SYSTEM,
  PANEL_FONT_TERMINAL,
} from '../../panel/panelFont';
import { normalizePanelSize } from '../../panel/panelSize';
import { snapTextSize, textSizeNote, type FontSizing } from '../../lib/textSize';
import { loadFontSizing, useFontSizing } from '../useFontSizing';
import type { CustomTheme } from '../../ipc/theme';
import {
  listSystemFonts,
  type SystemFontEntry,
  type TerminalLineHeight,
  type ThemeFollow,
  type UiConfig,
} from '../../ipc/uiConfig';
import type { Appearance } from '../../theme/chrome';
import type { SettingsTarget } from '../../lib/settingsNav';
import {
  getDaylight,
  startDaylightStore,
  subscribeDaylight,
} from '../../stores/session/daylightStore';
import {
  activeThemeFor,
  applyThemePrefs,
  daylightShown,
  pickTheme,
  systemPrefersDark,
  systemPrefersMoreContrast,
  themeFollowOf,
  themePrefsOf,
} from '../../theme/theme';
import { parseThemeFile, ThemeFileError } from '../../theme/themeImport';
import { galleryThemes } from '../../theme/themeThumb';
import {
  BUILTIN_THEMES,
  MADE_THEMES,
  customToAppTheme,
  findTheme,
  RETIRED_THEMES,
  setCustomThemes,
  themeShownBy,
} from '../../theme/themes';
import { useSettingsAutoSave } from '../useSettingsAutoSave';
import type { SettingsPageProps } from '../pageTypes';
import { Button, Card, Row, Section, Segmented, Select, Toggle } from '../../ui';
import { CollapseRows } from './CollapseRows';
import { CustomThemeRows } from './CustomThemeRows';
import { FontStackRow } from './FontStackRow';
import { GlowSection } from './GlowRows';
import { GlassSection } from './GlassRows';
import { MapBehindSection } from './MapBehindRows';
import { ThemeColorsSection } from './ThemeColors';
import { ThemeGallery } from './ThemeGallery';
import { fitAndKeep } from './fitAndKeep';

// Theme and Text, two Settings pages that share the font and theme
// work below. Theme holds Import… and the gallery of every theme, with
// a Vision switch that previews the tiles as each color vision sees
// them, a caption that describes the theme on screen and credits its
// colors, then Change the theme automatically, which follows the system
// with a light and dark pair or the game's day with a day and night
// pair. Colors (ThemeColors.tsx) holds whether game text takes the
// theme's colors, bright text in bold and the 16 basic colors. Custom
// themes follows. Text holds the terminal font, its size, the line
// height, whether a line the same as the one before it shows once with
// a count, and the font list. While Show repeated lines once is on, two
// rows under it choose whether the lines of a fight show once, and
// whether attack lines do. A link to either row shows them even while
// it is off, so search lands on them. Panel text holds the font and the
// size that every pane and the status line show in. Fit game colors,
// Color vision, Keep highlight colors readable and Blinking text live
// on Accessibility, with the other settings that help you read. Every
// change saves on its own.

const LINE_HEIGHTS = [
  { value: 'compact', label: 'Compact' },
  { value: 'default', label: 'Default' },
  { value: 'loose', label: 'Loose' },
] as const;

const THEME_FOLLOW_CHOICES = [
  { value: 'off', label: 'Off' },
  { value: 'system', label: 'With the system' },
  { value: 'game', label: 'With the game' },
] as const;

// The four formats parseThemeFile reads. macOS lists every file anyway,
// which Ghostty's theme files need, since they have no extension.
const THEME_FILE_TYPES = '.itermcolors,.conf,.toml,.yml,.yaml';

/** The rows under Show repeated lines once. */
const COLLAPSE_ANCHORS: ReadonlySet<string> = new Set(['collapse-fights', 'collapse-attacks']);

/** The rows under Show repeated lines once show while it is on, and a
 *  link to either shows them while it is off, waiting. */
function showsCollapseRows(config: UiConfig, target: SettingsTarget): boolean {
  return (
    config.collapse_repeats || (target.anchor !== undefined && COLLAPSE_ANCHORS.has(target.anchor))
  );
}

/** The rows of the pair each mode of Change the theme automatically
 *  changes between. */
const PAIR_ANCHORS: Readonly<Record<'system' | 'game', readonly string[]>> = {
  system: ['light-theme', 'dark-theme'],
  game: ['day-theme', 'night-theme'],
};

/** A pair shows while the theme follows its mode, and a link to
 *  either of its rows shows it in any mode, so search lands on it. */
function showsPair(mode: 'system' | 'game', follow: ThemeFollow, target: SettingsTarget): boolean {
  return (
    follow === mode || (target.anchor !== undefined && PAIR_ANCHORS[mode].includes(target.anchor))
  );
}

/** The system that Change the theme automatically names. */
function systemName(): string {
  const platform = typeof document === 'undefined' ? '' : document.documentElement.dataset.platform;
  if (platform === 'macos') return 'macOS';
  if (platform === 'windows') return 'Windows';
  return 'your system';
}

/** What Change the theme automatically says under its label in each
 *  mode. While it follows the system and the system asks for more
 *  contrast, it names the high contrast theme on screen
 *  (`contrastTheme`), since a pick only fills its slot. */
function switchThemesLine(mode: ThemeFollow, contrastTheme?: string): string {
  if (mode === 'system' && contrastTheme !== undefined) {
    const system = systemName();
    const named = system === 'your system' ? 'Your system' : system;
    return `${named} is set to increase contrast, so ${contrastTheme} shows. Your theme shows when that setting is off.`;
  }
  if (mode === 'system') {
    return `Vosh changes between your light and dark theme when ${systemName()} does.`;
  }
  if (mode === 'game')
    return 'The theme changes at dawn and dusk in the game, about every 6 minutes.';
  return 'Change to a light or dark theme when your system does, or at day and night in the game.';
}

const hearNothing = () => () => undefined;

/** The latest config, for work that reads a file or a font first. */
function useConfigRef(config: UiConfig | null) {
  const configRef = useRef<UiConfig | null>(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);
  return configRef;
}

/** The installed fonts, which fill the Font and Panel font selects.
 *  The backend reads them once per launch and keeps the list. */
function useInstalledFonts(): SystemFontEntry[] {
  const [installedFonts, setInstalledFonts] = useState<SystemFontEntry[]>([]);
  useEffect(() => {
    let cancelled = false;
    void listSystemFonts().then((list) => {
      if (!cancelled) setInstalledFonts(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return installedFonts;
}

export function ThemePage({ target, navSeq, config, setConfig, onError }: SettingsPageProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  const [importError, setImportError] = useState<string | null>(null);
  // The vision the gallery previews. It shows the Color vision you
  // picked until you switch it, and it never saves.
  const [preview, setPreview] = useState<ColorVision | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const hintId = useId();
  const configRef = useConfigRef(config);

  // The page hears the game's day or night from the start, so choosing
  // With the game knows whether the game already said, and keeps your
  // theme when it did.
  useEffect(() => {
    startDaylightStore();
  }, []);

  // A custom theme that keeps no fit is fitted once the page opens on
  // your config, and keeps the fit: one imported before Vosh kept fits,
  // one Vosh 0.8.1 saved, which drops the fit, and one whose fit Settings
  // closed before it could keep.
  const loaded = config !== null;
  useEffect(() => {
    for (const theme of configRef.current?.custom_themes ?? []) {
      if (!theme.fitted) fitAndKeep(theme, update);
    }
    // The page asks once, when your config is there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // With the game the gallery rings the theme the game's day or night
  // shows, so the page draws again at each turn.
  const follow = config ? themeFollowOf(config) : 'off';
  useSyncExternalStore(follow === 'game' ? subscribeDaylight : hearNothing, getDaylight);

  if (!config) return null;

  const themes = galleryThemes(
    [...BUILTIN_THEMES, ...MADE_THEMES],
    config.custom_themes.map(customToAppTheme),
  );
  // The id of the theme a saved pick shows. A retired id shows its
  // successor, which the gallery and the selects mark as chosen.
  const shownId = (id: string) => themeShownBy(themes, id)?.id ?? id;
  const shown = shownId(activeThemeFor(config));
  const lightTheme = shownId(config.light_theme);
  const darkTheme = shownId(config.dark_theme);
  // A blank day or night slot shows your theme.
  const dayTheme = shownId(config.day_theme || config.theme);
  const nightTheme = shownId(config.night_theme || config.theme);
  // An id no theme has draws the fallback theme, so the caption names it.
  const shownTheme = themes.find((t) => t.id === shown) ?? findTheme(shown);
  const caption = themeCaption(shownTheme);
  const contrastTheme =
    follow === 'system' && systemPrefersMoreContrast() ? shownTheme.label : undefined;
  // With the system the arrow keys stay among the themes the OS shows
  // now, so stepping through the gallery never fills the other slot and
  // each step lands on the radio it checks. With the game a pick fills
  // the slot showing, whatever its appearance, so every theme counts.
  const arrowAppearance: Appearance | undefined =
    follow === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : undefined;

  // A pick follows pickTheme. Off it becomes your theme. With the system
  // it fills the light or dark entry, and shows only when that matches
  // the OS. With the game it fills the day or night entry showing now.
  const pick = (id: string) => {
    const next = pickTheme(config, id);
    applyThemePrefs(next);
    update(themePrefsOf(next), { now: true });
  };

  // Every theme row saves the seven theme fields together, as
  // THEME_PREFS_CHANGED carries them, so a dark theme the page seeded
  // from your theme saves too.
  const setPrefs = (patch: Partial<UiConfig>) => {
    const next = { ...config, ...patch };
    applyThemePrefs(next);
    update(themePrefsOf(next), { now: true });
  };

  // Choosing With the game starts a blank day or night slot on the
  // theme showing, so nothing changes until you pick. Before the game
  // says day or night your theme shows, so it takes the theme showing
  // too.
  const setFollow = (mode: ThemeFollow) => {
    const patch: Partial<UiConfig> = {
      theme_follow: mode,
      follow_system_appearance: mode === 'system',
    };
    if (mode === 'game') {
      if (config.day_theme === '') patch.day_theme = shown;
      if (config.night_theme === '') patch.night_theme = shown;
      if (daylightShown() === null) patch.theme = shown;
    }
    setPrefs(patch);
  };

  const addTheme = (theme: CustomTheme) => {
    const current = configRef.current;
    if (!current) return;
    const list = [...current.custom_themes, theme];
    setCustomThemes(list.map(customToAppTheme));
    const next = pickTheme({ ...current, custom_themes: list }, theme.id);
    applyThemePrefs(next);
    update({ custom_themes: list, ...themePrefsOf(next) }, { now: true });
  };

  const importFile = async (file: File) => {
    setImportError(null);
    let text: string;
    try {
      text = await file.text();
    } catch {
      setImportError('Vosh could not open that file.');
      return;
    }
    const current = configRef.current;
    if (!current) return;
    // A saved pick may still name a retired id, so an import never takes one.
    const taken = [
      ...BUILTIN_THEMES.map((t) => t.id),
      ...MADE_THEMES.map((t) => t.id),
      ...RETIRED_THEMES.keys(),
      ...current.custom_themes.map((t) => t.id),
    ];
    let theme: CustomTheme;
    try {
      theme = parseThemeFile(file.name, text, taken);
    } catch (e) {
      setImportError(
        e instanceof ThemeFileError ? e.message : 'Vosh could not read that theme file.',
      );
      return;
    }
    // The theme shows at once, and its game colors are fitted once,
    // off the main thread, and kept with it.
    addTheme(theme);
    fitAndKeep(theme, update);
  };

  return (
    <>
      <Section
        id="theme"
        title="Theme"
        card={false}
        help={{ topic: 'make-it-yours.switch-themes', subject: 'themes' }}
        actions={
          <div className="st-import" data-st-anchor="import-theme" data-st-flash="">
            <span id={hintId} className="st-meta">
              Vosh can read themes from Ghostty, iTerm2, Kitty and Alacritty.
            </span>
            <Button aria-describedby={hintId} onClick={() => fileRef.current?.click()}>
              Import…
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept={THEME_FILE_TYPES}
              className="visually-hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Clear the pick so the same file can load again.
                e.target.value = '';
                if (file) void importFile(file);
              }}
            />
          </div>
        }
      >
        {importError && (
          <p className="st-import-error" role="alert">
            {importError}
          </p>
        )}
        <Card>
          <ThemeGallery
            themes={themes}
            selected={shown}
            onPick={pick}
            appearance={arrowAppearance}
            vision={preview ?? config.color_vision}
            onVision={setPreview}
          />
          {caption !== '' && <p className="st-meta st-theme-caption">{caption}</p>}
          <Row
            anchor="switch-themes"
            label="Change the theme automatically"
            description={switchThemesLine(follow, contrastTheme)}
          >
            <Segmented<ThemeFollow>
              options={THEME_FOLLOW_CHOICES}
              value={follow}
              onChange={setFollow}
            />
          </Row>
          {showsPair('system', follow, target) && (
            <>
              <Row anchor="light-theme" label="Light theme">
                <Select
                  value={lightTheme}
                  options={pairChoices(themes, 'light', lightTheme)}
                  onChange={(id) => setPrefs({ light_theme: id })}
                />
              </Row>
              <Row anchor="dark-theme" label="Dark theme">
                <Select
                  value={darkTheme}
                  options={pairChoices(themes, 'dark', darkTheme)}
                  onChange={(id) => setPrefs({ dark_theme: id })}
                />
              </Row>
            </>
          )}
          {showsPair('game', follow, target) && (
            <>
              <Row anchor="day-theme" label="Day theme">
                <Select
                  value={dayTheme}
                  options={pairChoices(themes, null, dayTheme)}
                  onChange={(id) => setPrefs({ day_theme: id })}
                />
              </Row>
              <Row anchor="night-theme" label="Night theme">
                <Select
                  value={nightTheme}
                  options={pairChoices(themes, null, nightTheme)}
                  onChange={(id) => setPrefs({ night_theme: id })}
                />
              </Row>
            </>
          )}
        </Card>
      </Section>

      <ThemeColorsSection config={config} update={update} target={target} navSeq={navSeq} />

      <GlowSection config={config} update={update} />

      <GlassSection config={config} update={update} />

      <MapBehindSection config={config} update={update} />

      <Section id="custom" title="Custom themes">
        <CustomThemeRows config={config} update={update} />
      </Section>
    </>
  );
}

export function TextPage({ target, config, setConfig, onError }: SettingsPageProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  const configRef = useConfigRef(config);
  const installedFonts = useInstalledFonts();

  // What sizes the terminal font and the panel font draw at, for the
  // Size rows.
  const terminalStack = config?.font_family || BUNDLED_FONTS[0].value;
  const termSizing = useFontSizing(terminalStack);
  const panelSizing = useFontSizing(
    panelFontStack(normalizePanelFont(config?.panel_font), terminalStack),
  );

  if (!config) return null;

  const fontValue = config.font_family || BUNDLED_FONTS[0].value;

  // A font that keeps to some sizes takes the sizes it draws at, so a
  // half size you picked for another font lands on one it holds. The
  // command line draws in the terminal font, and so does the panel when
  // it follows it.
  const pickFont = async (family: string) => {
    const sizing = await loadFontSizing(family);
    const current = configRef.current ?? config;
    const panelSize = normalizePanelSize(current.panel_font_size);
    update(
      {
        font_family: family,
        ...snapped('font_size', current.font_size, sizing),
        ...snapped('input_line_size', current.input_line_size, sizing),
        ...(normalizePanelFont(current.panel_font) === PANEL_FONT_TERMINAL &&
          snapped('panel_font_size', panelSize, sizing)),
      },
      { now: true },
    );
  };
  const pickPanelFont = async (pick: string) => {
    const current = configRef.current ?? config;
    const stack = panelFontStack(pick, current.font_family || BUNDLED_FONTS[0].value);
    const sizing = await loadFontSizing(stack);
    update(
      {
        panel_font: pick,
        ...snapped('panel_font_size', normalizePanelSize(current.panel_font_size), sizing),
      },
      { now: true },
    );
  };

  return (
    <>
      <Section id="text" title="Terminal text">
        <Row anchor="font" label="Font">
          <Select
            value={fontValue}
            options={fontChoices(fontValue, installedFonts)}
            onChange={(family) => void pickFont(family)}
          />
        </Row>
        <Row anchor="size" label="Size" description={textSizeNote(termSizing)}>
          <Select
            value={String(config.font_size)}
            options={sizeChoices(config.font_size, termSizing)}
            onChange={(size) => update({ font_size: Number(size) }, { now: true })}
          />
        </Row>
        <Row anchor="line-height" label="Line height">
          <Segmented<TerminalLineHeight>
            options={LINE_HEIGHTS}
            value={config.terminal_line_height}
            onChange={(value) => update({ terminal_line_height: value }, { now: true })}
          />
        </Row>
        <Row
          anchor="collapse-repeats"
          label="Show repeated lines once"
          description="A line that is the same as the line before it shows one time, with a count."
        >
          <Toggle
            checked={config.collapse_repeats}
            onChange={(on) => update({ collapse_repeats: on }, { now: true })}
          />
        </Row>
        {showsCollapseRows(config, target) && <CollapseRows config={config} update={update} />}
        <FontStackRow config={config} update={update} />
      </Section>

      <Section id="panel-text" title="Panel text">
        <Row
          anchor="panel-font"
          label="Font"
          description="All panes and the status line use this font."
        >
          <Select
            value={normalizePanelFont(config.panel_font)}
            options={panelFontChoices(config.panel_font, installedFonts)}
            onChange={(pick) => void pickPanelFont(pick)}
          />
        </Row>
        <Row
          anchor="panel-size"
          label="Size"
          description={[
            'The headers, the rows and the status line change size with it.',
            textSizeNote(panelSizing),
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <Select
            value={String(normalizePanelSize(config.panel_font_size))}
            options={sizeChoicesWithTerminal(
              normalizePanelSize(config.panel_font_size),
              panelSizing,
            )}
            onChange={(size) => update({ panel_font_size: Number(size) }, { now: true })}
          />
        </Row>
      </Section>
    </>
  );
}

/** The font list the panel draws in for the Panel text Font pick, or
 *  null for As designed and the system font, which scale. */
function panelFontStack(pick: string, terminal: string): string | null {
  if (pick === PANEL_FONT_TERMINAL) return terminal;
  if (pick === PANEL_FONT_DESIGNED || pick === PANEL_FONT_SYSTEM) return null;
  return pick;
}

type SizeField = 'font_size' | 'panel_font_size' | 'input_line_size';

/** `{ [field]: size }` on a size a font with `sizing` draws at, or
 *  nothing when `size` is one already. */
function snapped(field: SizeField, size: number, sizing: FontSizing): Partial<UiConfig> {
  const next = snapTextSize(size, sizing);
  return next === size ? {} : { [field]: next };
}
