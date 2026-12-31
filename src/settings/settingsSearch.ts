import { PRESET_CATEGORIES, PRESETS } from '../automation/presets';
import {
  formatSettingsTarget,
  settingsGroupLabel,
  type SettingsGroup,
  type SettingsTarget,
} from '../lib/settingsNav';

// The Settings search index. Search finds rows, not groups: each entry
// is one row or block with its label, the words people remember it
// by, and the target it opens. A page marks the matching element with
// the same anchor (Row `anchor`, Section `id`), and the frame scrolls
// to it and flashes it. When a page does not draw the anchor, the
// frame falls back to the section. Add an entry here with every row a
// page adds.

export interface SettingsRowEntry {
  /** The label the page shows, in sentence case. */
  label: string;
  /** The row description, when the page shows one. */
  description?: string;
  /** More words that should find the row. */
  keywords?: string;
  target: SettingsTarget;
  /** Rows that exist only in loadout mode, or only off macOS. */
  only?: 'path-b' | 'not-macos';
}

export interface SettingsSearchEnv {
  /** Loadout mode (Path B) is on. */
  pathB: boolean;
  mac: boolean;
}

const at = (group: SettingsGroup, section?: string, anchor?: string): SettingsTarget => {
  const target: SettingsTarget = { group };
  if (section) target.section = section;
  if (anchor) target.anchor = anchor;
  return target;
};

export const SETTINGS_ROWS: readonly SettingsRowEntry[] = [
  // General. Session logs, Scrollback and the two pages inside Logs keep
  // their place in this list, since search breaks a tie by it, and name
  // the Logs tab.
  {
    label: 'World',
    keywords: 'connect connection mud server session port build',
    target: at('general', 'connection', 'world'),
  },
  {
    label: 'Host and port',
    keywords: 'connect connection address server session',
    target: at('general', 'connection', 'host'),
  },
  {
    label: 'Use TLS',
    keywords: 'connect connection secure ssl encrypted session',
    target: at('general', 'connection', 'tls'),
  },
  {
    label: 'Text encoding',
    description:
      'Most worlds use UTF-8, and Vosh also shows the accented letters of older worlds. Pick Latin 1 if the game shows your accented letters incorrectly.',
    keywords: 'charset encoding utf8 latin1 iso 8859 windows 1252 accents accented letters garbled',
    target: at('general', 'connection', 'charset'),
  },
  {
    label: 'Connect again if the connection stops',
    description:
      'Vosh tries up to 8 times in about 5 minutes. You log in yourself. The game closes its login prompt after about 2 minutes.',
    keywords:
      'reconnect redial auto automatic drop dropped link dead disconnect retry reconnect when the link drops',
    target: at('general', 'connection', 'reconnect'),
  },
  {
    label: 'Connect through Cloudflare',
    description:
      'For an unstable connection. When your connection drops, the game keeps your character for 5 minutes, and you get the text you missed when Vosh connects again. Starts at your next connection.',
    keywords:
      'cloudflare proxy websocket web socket unstable lag drop dropped link dead hold resume europe asia far away',
    target: at('general', 'connection', 'cloudflare'),
  },
  {
    label: 'Check for updates',
    keywords: 'update version install restart',
    target: at('general', 'updates'),
  },
  {
    label: 'Check for updates when Vosh opens',
    keywords: 'update automatic launch start',
    target: at('general', 'updates', 'auto-update'),
  },
  {
    label: 'Use the same settings for all characters',
    description: 'Turn one off, and each character keeps its own.',
    keywords:
      'scope global profile share theme font size keep last command updates keep the same for every character',
    target: at('general', 'scope'),
  },
  {
    label: 'Session logs',
    keywords: 'log logs saved sessions history lines',
    target: at('logs', 'session-logs'),
  },
  {
    label: 'Keep a log of each session',
    keywords: 'log logging record save sessions localhost log sessions',
    target: at('logs', 'session-logs', 'log-sessions'),
  },
  {
    label: 'Keep logs for',
    keywords: 'log logs retention delete old days year forever space disk',
    target: at('logs', 'session-logs', 'keep-logs'),
  },
  {
    label: 'Lines in the scrollback',
    keywords: 'scrollback history lines terminal buffer memory scrollback size',
    target: at('logs', 'scrollback', 'scrollback-size'),
  },
  {
    label: 'Wheel speed',
    keywords: 'mouse wheel scroll speed lines notch click scrollback history fast slow',
    target: at('logs', 'scrollback', 'wheel-speed'),
    only: 'not-macos',
  },
  {
    label: 'Search logs',
    keywords: 'log history find copy text save file export download txt colors',
    target: at('logs', 'search'),
  },
  {
    label: 'Save a scene',
    keywords: 'scene log share export html web page roleplay story download transcript',
    target: at('logs', 'scene'),
  },
  {
    label: 'GPU rendering',
    keywords: 'advanced webgl performance renderer graphics',
    target: at('general', 'advanced', 'gpu'),
    only: 'not-macos',
  },

  // Theme and Text.
  {
    label: 'Theme',
    keywords: 'colors palette gallery dark light nord ember rubric vellum one everforest',
    target: at('theme', 'theme'),
  },
  {
    label: 'Import a theme',
    description: 'Vosh can read themes from Ghostty, iTerm2, Kitty and Alacritty.',
    keywords: 'file',
    target: at('theme', 'theme', 'import-theme'),
  },
  {
    label: 'Change the theme automatically',
    description:
      'Change to a light or dark theme when your system does, or at day and night in the game.',
    keywords:
      'follow system appearance dark mode light mode automatic with the system with the game day night switch themes',
    target: at('theme', 'theme', 'switch-themes'),
  },
  { label: 'Light theme', target: at('theme', 'theme', 'light-theme') },
  { label: 'Dark theme', target: at('theme', 'theme', 'dark-theme') },
  { label: 'Day theme', target: at('theme', 'theme', 'day-theme') },
  { label: 'Night theme', target: at('theme', 'theme', 'night-theme') },
  {
    label: 'Font',
    keywords: 'typeface family terminal text monospace',
    target: at('text', 'text', 'font'),
  },
  {
    label: 'Size',
    keywords: 'font size points terminal text bigger smaller',
    target: at('text', 'text', 'size'),
  },
  {
    label: 'Line height',
    keywords: 'spacing compact loose terminal text',
    target: at('text', 'text', 'line-height'),
  },
  {
    label: 'Use theme colors for game text',
    description: 'Turn this off to show the exact colors that the game sends.',
    keywords: 'ansi tint use the themes colors for mud text',
    target: at('theme', 'colors', 'theme-colors'),
  },
  {
    label: 'Make faint game colors clear',
    description:
      'When you play, Vosh changes the game colors that are faint on the theme. Settings shows the theme without changes.',
    keywords: 'contrast faint legible readable ansi room names published play fit game colors',
    target: at('accessibility', 'color', 'fit-game-colors'),
  },
  {
    label: 'Color vision',
    description:
      'Vosh changes the colors that your eyes confuse into colors that they can tell apart, as color blind modes in games do.',
    keywords:
      'color blind colorblind deuteranopia protanopia tritanopia red green blue yellow orange violet purple pink swap mode cvd accessibility danger warn success status window hue',
    target: at('accessibility', 'color', 'color-vision'),
  },
  {
    label: 'Make highlight colors easy to read',
    description: 'Vosh makes a trigger color darker or lighter if the theme makes it faint.',
    keywords:
      'contrast trigger highlight faint legible true color hex keep highlight colors readable',
    target: at('accessibility', 'color', 'readable-highlights'),
  },
  {
    label: 'Show repeated lines once',
    description: 'A line that is the same as the line before it shows one time, with a count.',
    keywords:
      'spam duplicate repeat repeated same lines count squash fold compress collapse repeated lines',
    target: at('text', 'text', 'collapse-repeats'),
  },
  {
    label: 'In a fight',
    description: 'Each line that comes while you fight.',
    keywords: 'collapse repeated combat battle round target count',
    target: at('text', 'text', 'collapse-fights'),
  },
  {
    label: 'Attack lines',
    description: 'Each hit and miss that the game shows you, in a fight or not.',
    keywords: 'collapse repeated damage hits misses verbs dismembers combat count',
    target: at('text', 'text', 'collapse-attacks'),
  },
  // Panel text shows Font and Size, named here for the panel so search
  // tells them from the terminal's.
  {
    label: 'Panel font',
    description: 'All panes and the status line use this font.',
    keywords:
      'typeface family panel text panes status line map affects group chat vitals designed terminal system',
    target: at('text', 'panel-text', 'panel-font'),
  },
  {
    label: 'Panel size',
    description: 'The headers, the rows and the status line change size with it.',
    keywords:
      'font size points panel text panes status line map affects group chat vitals bigger smaller',
    target: at('text', 'panel-text', 'panel-size'),
  },
  {
    label: 'Custom themes',
    description: 'Start from the theme you see now, then change a color.',
    keywords: 'advanced new edit delete rename theme editor',
    target: at('theme', 'custom', 'custom-theme'),
  },
  {
    label: 'Glow color',
    description: 'The Phosphor theme shows all text in this color.',
    keywords: 'phosphor glow hue arctic green amber violet crt monochrome one color',
    target: at('theme', 'glow', 'glow-color'),
  },
  {
    label: 'Keep red and yellow',
    description:
      'Red and yellow keep their own colors, so low health and warnings stand out. Turn this off to show them in the glow color too.',
    keywords: 'phosphor monochrome mono one color all colors danger warning red yellow',
    target: at('theme', 'glow', 'red-yellow'),
  },
  {
    label: 'Text glow',
    description: 'Puts a soft light around the text in the terminal and your prompt.',
    keywords: 'glow bloom halo phosphor crt soft strong',
    target: at('theme', 'glow', 'text-glow'),
  },
  {
    label: 'Glow on the status line',
    description:
      'Puts a soft light around the text in the status line. To put it on a pane, choose Glow in the menu of the pane.',
    keywords: 'glow bloom halo phosphor crt status bar panes panel',
    target: at('theme', 'glow', 'status-glow'),
  },
  {
    label: 'Scan lines',
    description: 'Shows thin dark lines across the terminal, as an old screen does.',
    keywords: 'scanlines crt old screen stripes phosphor',
    target: at('theme', 'glow', 'scan-lines'),
  },
  {
    label: 'Scan lines on the status line',
    description:
      'Shows thin dark lines across the status line. To put them on a pane, choose Scan lines in the menu of the pane.',
    keywords: 'scanlines crt old screen stripes phosphor status bar panes panel',
    target: at('theme', 'glow', 'status-scan-lines'),
  },
  {
    label: 'Shows through',
    description:
      'Lets your desktop show through the main window. Choose the whole window, the terminal only or the panels only.',
    keywords: 'glass translucent transparent translucence see through desktop window frosted',
    target: at('theme', 'glass', 'glass'),
  },
  {
    label: 'Opacity',
    description: 'How much of its color each part that shows through keeps.',
    keywords: 'glass translucent transparent alpha opacity see through',
    target: at('theme', 'glass', 'glass-opacity'),
  },
  {
    label: 'Blur',
    description: 'Makes your desktop soft behind the window, so the text is easier to read.',
    keywords: 'glass blur frosted vibrancy acrylic translucent',
    target: at('theme', 'glass', 'glass-blur'),
  },
  {
    label: 'Shade',
    description:
      'Makes the ground under the text darker on one side or at the edges. The text keeps its brightness.',
    keywords: 'shade gradient vignette dark edges left right hue',
    target: at('theme', 'glass', 'shade'),
  },
  {
    label: 'Shade strength',
    description: 'How dark the shade gets.',
    keywords: 'shade gradient vignette strength dark',
    target: at('theme', 'glass', 'shade-strength'),
  },
  {
    label: 'Shade covers',
    description: 'Puts the shade on the terminal only or on the whole window.',
    keywords: 'shade gradient vignette terminal whole window',
    target: at('theme', 'glass', 'shade-covers'),
  },
  {
    label: 'Map behind the text',
    description: 'Draws the map at the right side of the terminal.',
    keywords: 'map background overlay behind terminal rooms',
    target: at('theme', 'map-behind', 'map-behind'),
  },
  {
    label: 'Brightness of the map behind the text',
    description: 'How bright the map is.',
    keywords: 'map background behind bright dim opacity',
    target: at('theme', 'map-behind', 'map-behind-brightness'),
  },
  {
    label: 'Zoom of the map behind the text',
    description: 'Makes the rooms larger, so you see fewer of them.',
    keywords: 'map background behind zoom scale size larger rooms',
    target: at('theme', 'map-behind', 'map-behind-zoom'),
  },
  {
    label: 'Dim in a fight',
    description: 'Makes the map behind the text less bright while you fight.',
    keywords: 'map background behind fight combat pk dim',
    target: at('theme', 'map-behind', 'map-behind-dim'),
  },
  {
    label: 'Explore mode',
    description: 'Shows on the map which rooms you explored.',
    keywords: 'map explore explored rooms fog discover visited filled',
    target: at('theme', 'map-behind', 'map-explore'),
  },
  {
    label: 'The 16 basic colors',
    description: 'Game text uses these colors when you turn off theme colors.',
    keywords: 'advanced terminal ansi base palette',
    target: at('theme', 'colors', 'base-palette'),
  },
  {
    label: 'Bright text in bold',
    description: 'On macOS, bright colors show in the bold weight of your font.',
    keywords: 'advanced ansi',
    target: at('theme', 'colors', 'bright-bold'),
  },
  {
    label: 'Text that blinks',
    description:
      'Text that the game or your prompt sets to blink flashes. This is off at first if your system reduces motion.',
    keywords: 'advanced blink flash sgr reduce motion animation blinking text',
    target: at('accessibility', 'motion', 'blink-text'),
  },
  {
    label: 'Font list',
    description: 'Vosh uses the first font in this list that you have.',
    keywords: 'advanced family fallback css typeface font stack',
    target: at('text', 'text', 'font-stack'),
  },

  // Layout.
  {
    label: 'Show the panel',
    description: 'When you hide it, your vitals move to the status line.',
    keywords: 'hide panel sidebar right',
    target: at('layout', 'panel', 'show-panel'),
  },
  {
    label: 'Width',
    description: 'You can also drag the edge of the panel.',
    keywords: 'panel width size wide narrow points',
    target: at('layout', 'panel', 'panel-width'),
  },
  {
    label: 'Side',
    description: 'Put the panel on the left and your sessions on the right.',
    keywords: 'panel side left right mirror swap flip sessions sidebar',
    target: at('layout', 'panel', 'panel-side'),
  },
  {
    label: 'Panes and the affects you track',
    description: 'Vosh saves these for each character.',
    keywords: 'panel panes layout map affects characters panes and tracked affects',
    target: at('layout', 'panel', 'panes'),
  },
  {
    label: 'Start from a design',
    description:
      'A design changes all your vitals at the same time. Then you can change each vital.',
    keywords:
      'vitals style gallery health first full bars one chart rows gauges one line ledger classic inset dials rings text look density compact mana moves',
    target: at('vitals', undefined, 'style'),
  },
  {
    label: 'Show each vital',
    description: 'Click a vital to change it. Drag a vital to move it.',
    keywords: 'customize vitals order drag move reorder hide show off health mana moves',
    target: at('vitals', 'customize-vitals', 'vitals-order'),
  },
  {
    label: 'Meter',
    description: 'The meter shows how full the vital is.',
    keywords:
      'vitals bar ticks dashes blocks pips ladder band candle dial ring orb vial slats gauge thick thin health mana moves',
    target: at('vitals', 'customize-vitals', 'meter'),
  },
  {
    label: 'Characters for Blocks',
    description: 'All vitals that use Blocks show these characters.',
    keywords: 'vitals blocks glyphs characters shade braille line bar glyphs',
    target: at('vitals', 'customize-vitals', 'vitals-glyphs'),
  },
  {
    label: 'Show the last minute',
    description: 'A small chart shows how the vital changed.',
    keywords: 'vitals chart trace history graph health mana moves',
    target: at('vitals', 'customize-vitals', 'last-minute'),
  },
  {
    label: 'Size of a vital',
    description: 'The size of the number.',
    keywords: 'vitals number big large small medium health mana moves',
    target: at('vitals', 'customize-vitals', 'vital-size'),
  },
  {
    label: 'Width of a vital',
    description: 'The part of the row that the vital uses.',
    keywords: 'vitals half third full column health mana moves',
    target: at('vitals', 'customize-vitals', 'vital-width'),
  },
  {
    label: 'Number',
    description: 'Current and max, current, or percent.',
    keywords: 'vitals values numbers max maximum percentage health mana moves',
    target: at('vitals', 'customize-vitals', 'values'),
  },
  {
    label: 'Color of a vital',
    description: 'The color of the name and the meter.',
    keywords: 'vitals colors colours swatch custom hex rgb health mana moves',
    target: at('vitals', 'customize-vitals', 'vitals-color'),
  },
  {
    label: 'Warnings',
    description: 'The vital changes color below these limits. A limit of 0 is off.',
    keywords: 'warn before you run low vitals danger thirds yellow red limit health mana moves',
    target: at('vitals', 'customize-vitals', 'warn-low'),
  },
  {
    label: 'Your opponent',
    description: 'In a fight, you see its name and its health.',
    keywords: 'customize vitals opponent enemy mob fight health',
    target: at('vitals', 'customize-vitals', 'opponent'),
  },
  {
    label: 'Show your opponent as',
    description: 'A row, or a fight chart with a column for each round.',
    keywords: 'vitals opponent fight chart rounds columns enemy mob combat row',
    target: at('vitals', 'customize-vitals', 'opponent-fight'),
  },
  {
    label: 'Position of your opponent',
    description: 'Above or below your vitals.',
    keywords: 'vitals opponent enemy mob top bottom fight',
    target: at('vitals', 'customize-vitals', 'opponent-place'),
  },
  {
    label: 'Show each hit',
    description: 'After a hit, the lost part stays pale for a short time.',
    keywords: 'vitals hit trail pale drain heal peak health mana moves',
    target: at('vitals', 'where', 'show-each-hit'),
  },
  {
    label: 'Show your vitals in',
    description: 'The panel or the status line. The status line is below the terminal.',
    keywords: 'vitals place panel pane status line footer where health mana moves',
    target: at('vitals', 'where', 'place'),
  },
  {
    label: 'Hide vitals while your prompt is pinned',
    description: 'The other panes then use the space.',
    keywords: 'vitals hide pinned prompt band panel footer health mana moves',
    target: at('vitals', 'where', 'hide-pinned'),
  },
  {
    label: 'Color by how full',
    description: 'Each vital goes from green to yellow, orange and red as it goes down.',
    keywords: 'vitals color fill percent ramp classic health mana moves',
    target: at('vitals', 'where', 'color-by-fill'),
  },
  {
    label: 'Theme colors only',
    description: 'Your vitals use only the 16 colors of your theme, so they change with the theme.',
    keywords: 'vitals color custom hex rgb own swatch theme health mana moves',
    target: at('vitals', 'where', 'vitals-theme-only'),
  },
  {
    label: 'Divider color',
    keywords: 'split terminal scrollback divider line',
    target: at('layout', 'split', 'divider-color'),
  },
  {
    label: 'Tick and time',
    description: 'How the tick, the game time and the moons show when the status line is Compact.',
    keywords: 'chip style caption icon value clock sun moon moons phase',
    target: at('layout', 'status', 'tick-time'),
  },
  {
    label: 'Game time',
    description: 'How the game time shows in the status line, as 18:00 or 6:00 PM.',
    keywords: 'clock 12 24 hour hours am pm time of day military',
    target: at('layout', 'status', 'game-time'),
  },
  {
    label: 'Tick count',
    description:
      'Up shows the seconds since the last tick. Down shows the seconds until the next tick and stops at 0 if the game is late. Down past 0 counts below zero until the tick comes.',
    keywords:
      'tick count countdown count down up direction reverse late negative minus below zero tick counts',
    target: at('layout', 'status', 'tick-counts'),
  },
  {
    label: 'Status bar style',
    description:
      'Meters fills the bar with your vitals and the tick, Compact is a quiet row of values, Strip sits on a raised ground, and Dashboard puts a caption over each value.',
    keywords: 'status bar look meters compact strip dashboard',
    target: at('layout', 'status', 'status-style'),
  },
  // The Affects card sits above Split terminal on the page. Its rows come last
  // here, since search breaks a tie by this order and `chip style`
  // should still find Tick and time, whose saved name it is.
  {
    label: 'Style',
    description:
      'Timers first keeps your slots. Countdown sorts by the hours left. Grouped chips puts what to cast again first. Draining chips colors only the hours that are left.',
    keywords: 'affects pane layout timers first countdown grouped draining chips drain list order',
    target: at('panes', 'affects', 'affects-style'),
  },
  {
    label: 'Marker',
    description:
      'It is next to each affect you track. Its color shows if the affect is up, low or missing.',
    keywords: 'affects dot circle square plus minus none mark indicator',
    target: at('panes', 'affects', 'affects-marker'),
  },
  {
    label: 'Color the affects to cast again',
    description:
      'A missing affect has a red background. An affect that is almost gone has a yellow or red background.',
    keywords: 'affects tint wash background recast missing expiring drop color tint what to recast',
    target: at('panes', 'affects', 'affects-tint'),
  },
  {
    label: 'Low at',
    description:
      'At this many hours or fewer, the hours of an affect turn yellow. An affect you track then counts as low.',
    keywords:
      'affects warn warning threshold hours running out yellow expiring soon running out at',
    target: at('panes', 'affects', 'affects-running-out'),
  },
  {
    label: 'Very low at',
    description:
      'At this many hours or fewer, the hours turn bold red. The affects bar of the game turns red at 1.',
    keywords: 'affects almost gone red threshold hours danger critical last almost gone at',
    target: at('panes', 'affects', 'affects-almost-gone'),
  },
  {
    label: 'Group style',
    description: 'Meters or Dotted tails, the way the Group pane shows each member.',
    keywords: 'group pane members health mana moves meter dotted tails party',
    target: at('panes', 'group', 'group-style'),
  },
  {
    label: 'Stats style',
    description: 'Rows, Readout or Tiles, the way the Stats pane lays out your score sheet.',
    keywords:
      'stats pane score sheet rows readout tiles ledger split bars strength luck hitroll damroll armor saves',
    target: at('panes', 'stats', 'stats-style'),
  },

  // Input.
  {
    label: 'Mark before your commands',
    description: 'Vosh does not add it after a prompt that ends in >.',
    keywords: 'echo caret arrow prefix mark symbol sent input',
    target: at('sent', 'sent-look', 'mark-commands'),
  },
  {
    label: 'Mark color',
    keywords: 'echo mark caret color grey',
    target: at('sent', 'sent-look', 'mark-color'),
  },
  {
    label: 'Command color',
    keywords: 'echo local command typed sent color',
    target: at('sent', 'sent-look', 'sent-color'),
  },
  {
    label: 'Background',
    description: 'A band shows behind each command that you send, from your mark to the edge.',
    keywords: 'echo band background fill highlight sent command',
    target: at('sent', 'sent-look', 'sent-band'),
  },
  {
    label: 'Show your commands dim',
    description: 'Your commands are faint, so the lines of the game are easy to see.',
    keywords: 'echo faint dim grey sent dim sent commands',
    target: at('sent', 'sent-look', 'sent-dim'),
  },
  {
    label: 'Use the same mark in the command line',
    description: 'The line where you type starts with your mark.',
    keywords: 'prompt glyph mark command line',
    target: at('sent', 'sent-look', 'mark-line'),
  },
  {
    label: 'Show the commands your macros send',
    keywords: 'macro echo keys',
    target: at('sent', 'sent-shows', 'echo-macros'),
  },
  {
    label: 'Show the commands triggers and Lua send',
    description: 'This includes what a plugin button sends.',
    keywords: 'echo trigger send plugin button',
    target: at('sent', 'sent-shows', 'echo-automation'),
  },
  {
    label: 'Show when automation turns a trigger or group on or off',
    description:
      'Lines such as [trigger tells is off] from your triggers, timers and Lua. A command that you type always shows its line.',
    keywords:
      'trigger group switch on off quiet timer show trigger and group switches you didnt type',
    target: at('sent', 'sent-shows', 'echo-switches'),
  },
  {
    label: 'Caret shape',
    keywords: 'cursor block outline underline pipe command line',
    target: at('command-line', 'cursor', 'caret'),
  },
  {
    label: 'Caret blinks',
    keywords: 'cursor blink flash steady',
    target: at('command-line', 'cursor', 'caret-blink'),
  },
  {
    label: 'Caret color',
    keywords: 'cursor color accent',
    target: at('command-line', 'cursor', 'caret-color'),
  },
  {
    label: 'Text color',
    keywords: 'command line input typed color foreground',
    target: at('command-line', 'style', 'line-color'),
  },
  {
    label: 'Style',
    description: 'Fills the width of the terminal.',
    keywords: 'command line input look style box outline lines rule border edge band look',
    target: at('command-line', 'style', 'line-look'),
  },
  {
    label: 'Background',
    keywords: 'command line input band tint background',
    target: at('command-line', 'style', 'line-bg'),
  },
  {
    label: 'Size',
    keywords: 'command line input font size bigger smaller',
    target: at('command-line', 'style', 'line-size'),
  },
  // The four colors show only while the switch is on, so search names
  // the switch.
  {
    label: 'Color commands as you type',
    description:
      'Aliases, Vosh commands and chat each get a color. A # command that Vosh does not know turns red.',
    keywords: 'syntax highlight fish color alias hash chat unknown',
    target: at('command-line', 'typing', 'type-colors'),
  },
  {
    label: 'Keep your last command',
    description: 'Your last command stays in the line and is selected, so Enter sends it again.',
    keywords: 'history resend repeat keep last command',
    target: at('command-line', 'typing', 'keep-last'),
  },
  {
    label: 'Check spelling when you chat',
    description: 'Vosh checks only lines that start with say, tell, reply or a channel name.',
    keywords: 'spell check spelling',
    target: at('command-line', 'typing', 'spellcheck'),
  },
  {
    label: 'Offer the card when the game’s editor opens',
    description:
      'Type note edit or description edit, and Vosh offers to open it in the writing card.',
    keywords: 'writing card editor note description history notice offer',
    target: at('command-line', 'writing', 'writing-offer'),
  },
  {
    label: 'Ask before you post',
    description:
      'When this is off, Post sends your note immediately. Vosh still asks if a report would record a different room from the room where you started.',
    keywords: 'writing card note post confirm ask sure',
    target: at('command-line', 'writing', 'writing-ask-post'),
  },
  {
    label: 'Wait between pasted lines',
    keywords: 'advanced paste pacing delay flood milliseconds',
    target: at('sent', 'speed', 'paste-delay'),
  },
  {
    label: 'Slow down what triggers and timers send',
    description:
      'When triggers, timers or scripts send many lines, the first 10 go immediately and the rest go at the speed below. What you type never waits.',
    keywords:
      'advanced pace throttle flood rate burst lines second pace sends from triggers and timers',
    target: at('sent', 'speed', 'send-pace'),
  },

  // Prompt, the section that left Input.
  {
    label: "Your game's prompt",
    description: 'Your prompt setting in the game. Vosh reads its codes.',
    keywords: 'prompt codes setting fight prompt fprompt capture pattern point line',
    target: at('prompt', undefined, 'prompt-game'),
  },
  {
    label: 'Draw your own prompt',
    description: 'It takes the place of the prompt the game sends.',
    keywords: 'custom prompt design template customize gag replace preview',
    target: at('prompt'),
  },
  {
    label: 'Where your prompt shows',
    description: 'Your prompt shows in the text, where the game sends it.',
    keywords: 'prompt pin pinned lift lifted raise band chip bottom',
    target: at('prompt', undefined, 'prompt-show'),
  },
  {
    label: 'Background of the band',
    keywords: 'prompt band background fill color none tint pinned lifted band background',
    target: at('prompt', undefined, 'prompt-band'),
  },

  // Automation.
  {
    label: 'Triggers',
    keywords:
      'trigger pattern highlight gag replace route wash regex text starts with match mode alert banner notification sound tone chime bell knock bounce flash group character',
    target: at('automation', 'triggers'),
  },
  {
    label: 'Aliases',
    keywords: 'alias shortcut expansion command group character',
    target: at('automation', 'aliases'),
  },
  {
    label: 'Macros',
    keywords: 'macro key binding keyboard shortcut numpad',
    target: at('automation', 'macros'),
  },
  {
    label: 'Timers',
    keywords: 'timer interval repeat every seconds',
    target: at('automation', 'timers'),
  },
  {
    label: 'Tick',
    keywords: 'tick timer warn auto fire reset',
    target: at('automation', 'timers', 'tick'),
  },
  {
    label: 'Presets',
    keywords:
      'preset triggers macros built in numpad movement walk keys alerts tells name attacked health connection banner notification sound',
    target: at('automation', 'presets'),
  },
  // Each preset of the library, on its own card, which holds its colors,
  // Your changes and Reset to preset. The alert presets come from Rust,
  // so the Presets row finds them.
  ...PRESETS.map(
    (preset): SettingsRowEntry => ({
      label: preset.name,
      description: preset.description,
      keywords: [
        'preset',
        PRESET_CATEGORIES[preset.category].toLowerCase(),
        Object.keys(preset.colors).length > 0 ? 'colors swatch swatches' : '',
        'your changes edits edited reset to preset',
      ]
        .filter(Boolean)
        .join(' '),
      target: at('automation', 'presets', `presets:${preset.id}`),
    }),
  ),
  {
    label: 'Loadouts',
    keywords: 'loadout groups active catalog',
    target: at('automation', 'loadouts'),
    only: 'path-b',
  },
  {
    label: 'Import from another client',
    keywords: 'import tintin mushclient mudlet gmud cmud zmud migrate',
    target: at('automation', undefined, 'import'),
  },
  {
    label: 'Edit all as JSON',
    keywords: 'json raw bulk',
    target: at('automation', undefined, 'json'),
  },

  // Scripts. A section here names a plugin, so each row is an anchor on
  // the list page.
  {
    label: 'Plugins',
    keywords: 'lua script plugin install new',
    target: at('scripts', undefined, 'plugins'),
  },
  {
    label: 'Play sounds from scripts',
    keywords: 'lua sound music audio play mute',
    target: at('scripts', undefined, 'script-sound'),
  },
  {
    label: 'Script sound volume',
    keywords: 'lua sound music audio loud quiet',
    target: at('scripts', undefined, 'script-volume'),
  },
  {
    label: 'Console',
    keywords: 'lua print run output errors',
    target: at('scripts', undefined, 'console'),
  },

  // Characters. No section means the active profile.
  {
    label: 'Profiles',
    keywords:
      'profile character rename duplicate delete switch backup restore file finder explorer',
    target: at('characters'),
  },
  {
    label: 'New profile',
    keywords: 'profile character create add',
    target: at('characters', undefined, 'new-profile'),
  },
  {
    label: 'Import a profile',
    keywords: 'import export toml share',
    target: at('characters', undefined, 'import-profile'),
  },
  {
    label: 'Use this profile when you log in',
    keywords: 'auto match login character automatic switch',
    target: at('characters', undefined, 'login'),
  },
  {
    label: 'World',
    keywords: 'mud host port server',
    target: at('characters', undefined, 'world'),
  },
  {
    label: 'Tracked affects',
    description: 'The Affects pane marks these and shows any you are missing.',
    keywords: 'affects spells missing',
    target: at('characters', undefined, 'tracked'),
  },
  {
    label: 'Panel layout',
    description: 'Vosh saves the panes you arrange for each character.',
    keywords: 'panes reset default',
    target: at('characters', undefined, 'layout'),
  },

  // Screen reader, on top of Accessibility (board 13, Settings layout
  // Q5). These rows came last, so they sit last and win no tie an
  // older row won.
  {
    label: 'Read new game lines',
    description: 'VoiceOver reads each line that the game sends, after your gags and routes.',
    keywords: 'screen reader voiceover narrator speech speak announce blind accessibility aria',
    target: at('accessibility', 'screen-reader', 'read-game-lines'),
  },
  {
    label: 'Read in the background',
    description: 'VoiceOver continues to read when you use a different app.',
    keywords: 'screen reader voiceover speech unfocused other app window behind',
    target: at('accessibility', 'screen-reader', 'read-in-background'),
  },
  {
    label: 'Read your prompt',
    description:
      'Your prompt comes at each pulse. When this is off, VoiceOver reads it only when you press its key.',
    keywords: 'screen reader voiceover speech prompt pulse shortcut key',
    target: at('accessibility', 'screen-reader', 'read-your-prompt'),
  },
  {
    label: 'Many lines at one time',
    description:
      'If more lines than this come at one time, VoiceOver reads how many came and the last line.',
    keywords: 'screen reader voiceover speech flood many lines count long bursts',
    target: at('accessibility', 'screen-reader', 'long-bursts'),
  },
];

/** A stable key for a row, its target as a deep link string. */
export function settingsRowKey(row: SettingsRowEntry): string {
  return formatSettingsTarget(row.target);
}

const fold = (text: string) =>
  text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/** Rows matching `query`, best first. Every word must appear in the
 *  label, description, keywords, or group name. A label that starts
 *  with the query ranks first, then a label word that starts with it,
 *  then a label that contains it, then everything else, each in index
 *  order. An empty query finds nothing. */
export function searchSettingsRows(
  query: string,
  env: SettingsSearchEnv,
  rows: readonly SettingsRowEntry[] = SETTINGS_ROWS,
): SettingsRowEntry[] {
  const q = fold(query);
  if (!q) return [];
  const words = q.split(' ');
  const hits: { row: SettingsRowEntry; score: number; index: number }[] = [];
  rows.forEach((row, index) => {
    if (row.only === 'path-b' && !env.pathB) return;
    if (row.only === 'not-macos' && env.mac) return;
    const label = fold(row.label);
    const haystack = fold(
      [row.label, row.description, row.keywords, settingsGroupLabel(row.target.group)]
        .filter(Boolean)
        .join(' '),
    );
    if (!words.every((word) => haystack.includes(word))) return;
    const score = label.startsWith(q)
      ? 0
      : label.split(' ').some((word) => word.startsWith(q))
        ? 1
        : label.includes(q)
          ? 2
          : 3;
    hits.push({ row, score, index });
  });
  hits.sort((a, b) => a.score - b.score || a.index - b.index);
  return hits.map((hit) => hit.row);
}
