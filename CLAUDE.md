# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Read This First

`docs/requirements.md` says what Vosh is and what 1.0 must do. `docs/refactor-plan.md` is the milestone plan. It holds every plan item, the status of each, and the decisions taken. Read both before doing anything. This file holds the stack, the rules that govern how you work, and where things live. `docs/architecture.md` maps the code as it stands.

## Stack

- App shell. Tauri 2.
- Backend. Rust with Tokio for async. rustls for TLS.
- Frontend. TypeScript and React, bundled by Vite.
- Renderer. A native Metal surface under the web view on macOS, described in `docs/renderer.md`. xterm.js on Windows and Linux.
- Map. HTML canvas with a layer abstraction. WebGL only if rooms-per-second profiling demands it.
- Scripting. Lua via mlua. QuickJS as a possible secondary later.
- IPC. Tauri commands and events between Rust and the web view, with a typed event bus on top.
- Storage. SQLite via rusqlite for logs. TOML for human edited profile config. `docs/data-files.md` lists every file Vosh writes.
- License. GPL v3.
- CI. GitHub Actions matrix across macOS (arm64 and x86_64), Windows, and Linux.

## Repo Layout

```
mudclient/
  CLAUDE.md            Stack and workflow rules. This file.
  README.md            What Vosh is, the protocols it speaks, how to build it.
  CONTRIBUTING.md      How to develop, lint, test, commit.
  CHANGES.md           Release notes.
  HELP.md              The one copy of the help text. The Help window reads it.
  LICENSE              GPL v3.
  Cargo.toml           Rust workspace root, with Cargo.lock.
  rust-toolchain.toml  The pinned Rust version.
  rustfmt.toml         Rust format settings.
  package.json         Frontend dependencies and scripts, with package-lock.json.
  vite.config.ts       Frontend bundler config.
  tsconfig.json        TypeScript config, with tsconfig.node.json.
  eslint.config.js     Lint config. Prettier reads .prettierrc.json.
  knip.ts              Knip config for the unused code check.
  index.html           Vite entry point.
  docs/                requirements.md, architecture.md, renderer.md,
                       data-files.md, refactor-plan.md, and history/ for
                       the kickoff prompt and the renderer milestones.
  src/                 React frontend, one folder per job.
    shell/             The main window, its title band, status line and overlays.
    settings/          The Settings window, one folder per page.
    help/              The Help window and the HELP.md reader.
    ipc/               Every call into Rust and every event, one file per topic.
    stores/            Live data in memory, in gmcp/, config/ and session/.
    terminal/          The game output, with xterm/ and native/.
    input/             The command line and its hooks.
    panel/             The right panel and each pane.
    prompt/            The pinned prompt dock and the prompt card.
    writing/           The writing card.
    theme/             Colors, built in themes and the theme runtime.
    automation/        Trigger, alias, macro, timer, preset and loadout logic.
    ui/                The kit every window shares.
    lib/               Small helpers used in several places.
    styles/            The sheets, loaded through styles/index.css.
    test/              Shared test fixtures and the Tauri mock.
  src-tauri/           Rust app crate (vosh-app), Tauri config, capabilities.
  crates/              Rust library crates.
    automation/        Aliases, variables and triggers.
    log/               logs.sqlite.
    prompt/            The prompt engine and the fake MUD test kit.
    protocol/          Telnet, ANSI and GMCP on the wire.
    script/            The sandboxed Lua engine.
  fixtures/            Byte streams, game lines and shared test cases.
  examples/lua/        A sample script.
  plugins/             A sample plugin.
  public/              Bundled fonts and the theme credits.
  scripts/             css-usage.mjs, the unused class check.
  .github/workflows/   CI for the three platforms and the release build.
  .githooks/           Project pre-commit hook.
```

## Common Commands

These work once `npm install` and `cargo fetch` have run at least once.

- `npm run dev` runs Vite alone for frontend iteration.
- `npm run tauri dev` runs the full app (Rust backend plus web view).
- `npm run tauri build` builds release binaries for the host platform.
- `npm run lint`, `npm run format:check`, `npm run typecheck` cover frontend checks. `npm test` runs the frontend tests.
- `npm run knip` and `npm run css:usage` find unused code, dependencies and CSS classes.
- `cargo fmt --all -- --check` and `cargo clippy --all-targets --all-features -- -D warnings` cover Rust checks.
- `npm run build` builds the page, which the app crate embeds. Run it before the Rust tests.
- `cargo test --workspace` runs Rust tests. Single test by name: `cargo test --workspace <test_name>`.

## Workflow Rules (Non-Negotiable)

This is an **approval gated project**, built in milestones and plan items. `docs/refactor-plan.md` lists the items. Read, propose, wait for approval, then implement. Never skip an item.

1. Stop at every item close. Each item ends with a working build, a short demo, and an approval checkpoint. Do not start the next item without explicit approval in the chat.
2. Surface architecture decisions. When two valid implementation paths exist and the choice affects architecture, stop and ask.
3. Stop conditions. Pause for human review when a file would be permanently deleted, a new external service or API needs integration, an error cannot be resolved in two attempts, the task requires changes outside the stated scope, or an item closes.
4. Commits are small and single concern. Conventional Commits format.

## Forbidden Actions

- Modifying files outside the working directory.
- Pushing to a remote without explicit approval.
- Deleting files without showing a diff first.
- Adding dependencies that pull in trackers, telemetry, or required cloud services.
- Shipping features that require a server we do not control.
- Adding a feature outside the approved plan items for the current session.

## Quality Bars

- Protocol parsers (telnet, ANSI, GMCP) get unit tests against byte stream fixtures in `fixtures/`. The fixtures are synthetic, built from the lines the Aabahran server sends, and each says so. Real captures land only with your approval.
- Integration tests use a fake MUD server fixture.
- Run `cargo clippy`, `cargo fmt`, `eslint`, and `prettier` on every commit. The pre-commit hook in `.githooks/pre-commit` enforces this. Enable it once with `git config core.hooksPath .githooks`.
- Crash reports are local only and opt in.
- Responsiveness comes first. A key press, a click and a line from the game reach the screen at once, and no feature may slow that path. A look, pane or check that runs often is measured against main before it lands, and it does no work while it is off.

## Writing Style for User-Visible Text

Applies to README, CONTRIBUTING, settings labels, error messages, commit messages, and any prose the user will read.

- Active voice. Address the user as "you".
- No dashes of any kind in prose, no semicolons, no colons in body sentences, no asterisks for emphasis, no emojis.
- Direct and concise. Vary sentence length for rhythm.
- Concrete and specific over abstract. Definitive statements over conditionals.
- No filler phrases ("it's important to note", "let's explore", "streamline", and similar).
- HELP.md follows ASD-STE100 Simplified Technical English within these rules.

## Current State

Vosh 0.99.15 is cut. The refactor before 1.0 follows `docs/refactor-plan.md`, which holds the status of every item and track. Every item through R26 is built. R26 proved on October 8 that a run by hand builds every package and that Gatekeeper accepts the signed and notarized Mac app, and your install of each package from that run waits for you. The status bar styles of October 9, the panel side of October 10, the status bar fixes, Duplicate, the Stats pane and sidebar panes of October 14, the layouts that last, layout history, arrange mode and folding panes of October 15 are built and wait for your check. Picking many automation items and renaming a group, built October 23, passed your check on October 24 and are in main. You approved seven items before 1.0 on October 27, and all seven, command history that outlives a restart, the tick offset with a reset from what you send, JSON and regex in Lua, showing and restoring a profile file, pacing what automation sends, `#list` and text encoding per profile, are in main and ship in 0.96.0. You approved gauges and buttons on December 6 as three items on feat/lua-gauges. G2, a color, a track and its text on a Lua pane gauge with `mud.blend`, is built and passed your check that day. G1, a hex color of your own on a vital with Theme colors only, is built and passed your check that day. G3, buttons in Lua panes that run a function of the plugin on a click, is built and passed your check that day. G4, a gauge drawn as a bar and a row on a color, passed your check that day too. All four are in main and ship in 0.97.0. K1, quick keys saved in the profile, built December 10 on feat/qkeys-profile, passed your check that day. K2, two lines in the terminal that say what a connection came to, and K3, a small icon in place of the mode pill on the command line, were built that day and passed your check. The three are in main and ship in 0.98.0. T1, a trigger match on the name of your target in any line, H1, `#highlight` with hex colors, `#help <command>` and a fuller slash command reference, S1, commands from aliases and trigger sends with `#trigger <name> on|off` and switches for a time, D1, `#delay`, C1, `#help` in a card, and C2, the lists of `#triggers` and its kin in cards, were built December 10. You checked the cards in the app that day. All six are in main and ship in 0.98.1. Six fixes to the scrollback split on xterm, from a Windows report on 0.98.1, were built December 12: the split starts at the divider, the history text holds still while the divider moves, Wheel speed under Logs, line arrows on the history scrollbar, a history pane kept for the next open, and the lines around a log search match. All six are in main and ship in 0.98.2, and your check of them in the app waits. The preset fix for the time of day and weather lines the game reworded on November 3, built November 4, went into main on December 13. SP2, a scrollback history that slides smoothly, and SP3, a history pane loaded ahead of the split in slices, from the same player's report on 0.98.2, were built December 13. SP4, the same slide on the native Mac renderer, which you approved December 14, was built that day, and the three passed your check in the dev window that day. A fix so `#trigger ... replace` saves the colors of tokens such as `{red}`, as the Settings form does, was built December 14. Foxberry, a built in light theme you asked for, was built December 12, and Foxberry Night, the dark Foxberry you made from Foxberry and Nord, joined it on December 14. All of these went into main on December 14 and ship in 0.99.0, and your check of the color tokens and the two themes in the app waits. L1, `mud.gag()` and `mud.replace(text)` for the Lua of a trigger with `#gag`, `#ungag` and `#gags`, R1, `#loop` and `#<count>` with braces that keep the commands in them, and a fix so Help draws a `####` line as a subheading, all approved and built December 14, went into main that day and ship in 0.99.0. W1, menu items, card buttons and the menu bar written in STE100, which you approved that day, was built that day, went into main and ships in 0.99.0, and your check of it in the app waits. W2, the chapters of HELP and four of its topic titles named in STE100, with twenty odd lines rewritten, which you approved that day, was built that day, passed your look at its review page that day, went into main and ships in 0.99.5. D2, half seconds and milliseconds in `#delay` and in the time of a switch, which you approved that day, was built that day, went into main and ships in 0.99.5, and your check of it in the app waits. V1, five looks for the command line and a fill for the band of your prompt, which you approved December 16, was built that day, passed your check in the dev window with three fixes, went into main and ships in 0.99.5. V2, a band behind the commands you send and a `❯` mark, which you approved that day, was built that day, passed your check in the dev window, went into main and ships in 0.99.5. V3, the Classic and Inset looks of the first vitals, color by how full in five steps and glyph pairs for Blocks, in the panel, the status bar and the prompt, which you approved that day, was built that day, passed your check in the dev window with a fix that carries Classic and Inset to the status line, went into main and ships in 0.99.5. E5, Lua types for your editor written to a types folder at each launch, the first of E1 to E5 that you approved that day, was built that day, went into main and ships in 0.99.5. E4, `mud.skip_log`, `mud.pause_log` and `mud.resume_log`, was built that day, went into main and ships in 0.99.5. E3, words for Tab completion from Lua with `mud.on_complete`, was built that day, went into main and ships in 0.99.5. E1, sound files and music from Lua with `mud.play_sound` and `mud.play_music` on the rodio crate, was built that day, went into main and ships in 0.99.5. E2, a bar beside each line a trigger marks with `mud.mark` for Lua, was built that day, went into main and ships in 0.99.5. C3, copying items to another profile, which you approved that day, passed your look at its mockup that day, and its Rust half was built that day, went into main and ships in 0.99.5. In loadout mode only timers copy, as the mockup said. Your check of E2 in the app passed that day. Three fixes that day, a race in the tests that run a session, bright red for low health text in place of dark red, and a line on the cards in loadout mode, were built on fix/dec16, passed your check in the dev window that day, went into main and ship in 0.99.5. P1, a Parts row in the prompt card with groups that wait on a value, one color for a group and moves of several parts, which you approved December 18, was built that day on feat/prompt-parts with two fixes, staff queues that read applications and `apps`, and every underline kind on the band on a Mac. On your look that day the Parts row gave way to the editor you chose from four on a mockup page, your design as text with values as chips, and the card keeps one size while you edit. With a fix to a drag that went on after a click and chips in your terminal font, P1 passed your check in the dev window on December 19 and went into main that day. T2, a variable in the pattern and the send of a trigger, which you approved December 19, was built that day on feat/pattern-vars. F1, from a player report on December 19, no empty row above a line Vosh prints, two rows under Sent commands that quiet the switch lines of your automation and echo what triggers and Lua send, and a pane color Vosh cannot read that draws in its usual color with a line that names it, which you approved that day, was built that day on fix/plugin-hex. On your word that day, T2 and F1 went into main before your check of them. M1 to M12, bars, charts and a Phosphor theme from a dashboard you found, and Settings in smaller groups with STE100 labels, which you asked for and approved on December 20, were built that day on feat/bars-settings. M12 gives fourteen Settings pages with STE100 labels. M1 brings Ticks and Dashes to the panel and the status line, M2 Slats, M3 ticks and dashes in the prompt that Vosh draws itself, M4 a spark of your recent vitals and moon icons in the prompt, M5 a dithered fill under Traces and a History pane, M6 the fight chart for your opponent, M7 Dotted tails in the Group pane, M8 Dashes and Dotted tails in the Affects pane, M9 Split bars in the Stats pane, M10 ticks, dashes, charts and large digits for Lua panes with a Pixels tick, and M11 the Phosphor theme in a glow color you pick, with a glow around text and scan lines. M13, a bar for the experience to your next level from the `tnl_total` your game now sends in Char.Worth, which you approved that day, was built that day on the same branch. On your look at a mockup that day, the Stats pane took three styles, Rows, Readout and Tiles, in place of its four, with armor shown as the share of each hit it takes off from the `ac_hit` and `ac_soak` your game now sends in Char.Stats. Fixes from your checks that day went onto the same branch: a selection drag above the top of the terminal scrolls back on a Mac, glow and scan lines for each pane and the status line apart, panes that redraw in a new Phosphor glow, a pinned prompt that reaches the right edge after the page reloads, Ticks and Dashes on the status line laid out as Strip, and Readout bars that stay in a wide game face. You checked the branch in the dev window through the day, and on your word on December 20 it went into main and ships in 0.99.7 with P1, T2 and F1. GA1, no empty row after a GA or a notice, built December 19 on fix/ga-row-end, went into main on your word on December 21 and ships in 0.99.7 in place of the first draft. AG1, a guard so an exception macOS throws while it handles an event no longer quits Vosh, and Writing Tools off in every Vosh window, from the crash you sent on December 21, was built that day on fix/appkit-guard and went into main on your word that day. GS1, your desktop through the main window with a blur and a shade across the ground, from mockups you approved December 21, was built that day on feat/glass-shade, passed your check in the dev window with four fixes, and went into main on your word that day. LK1, a GMCP `Core.Ping` every 10 seconds that closes a link the game stopped answering for 20 seconds so the reconnect starts, and gives the round trip, from the brief of the game's owner that you approved on December 21 with LK2, a link through Cloudflare, was built that day on feat/link-ping, passed your check against the game that day, and went into main. LK2, the switch that connects through Cloudflare, was built that day on feat/ws-proxy with a fix so a connection with `Use TLS` no longer panics before the updater's first check and a fix that joins the frames of one write of the game so no empty row shows before a pinned prompt, passed your check that day, and went into main. AG1, GS1, LK1 and LK2 ship in 0.99.8, and the game's proxy passes the GA on as `Proxy.GA` since that day. Two fixes to the prompt editor from your report on 0.99.8, a selection kept inside the design so a delete no longer stops the card with an error, and the list of values kept inside the card near its right edge, were built that day on fix/prompt-editor-crash, went into main on your word, and ship in 0.99.9. Two fixes to GS1 on Windows from your check on December 22, the grounds xterm paints made clear under glass and a shade, and a shade drawn with the fade and grain of the native renderer in place of a gradient Chromium dithers into dots, were built that day on fix/glass-xterm, went into main on your word, and ship in 0.99.10, and your check of them on Windows waits. PE1 to PE5, a prompt editor in blocks with a script under it, which you chose from mockups on December 24, is built one item at a time on feat/prompt-editor. PE1, the script in the prompt engine with the conversion of old designs, was built that day and passed your look at its page. PE2, the Blocks editor, was built that day and passed your look at its page. PE3, the Script view, and the menu of PE4 were built that day, and passed your look in the dev window with a fix that keeps the menus of the editor solid under Glass. The editor in its own window in front of the game, from a mockup you approved that day, was built that day on feat/prompt-window, and passed your look in the dev window. Your prompt at the top of the editor, where a click on a part picks its block, and a color wheel with a hex field, from a mockup you approved that day, were built that day on the same branch, and passed your look in the dev window with a fix that holds the settings still as you drag. Your vitals text in the same editor, in a window of its own, from a mockup you approved that day, was built that day on the same branch, and passed your look on December 25. PE1 to PE5, a prompt editor in blocks with a script under it, which you asked for on December 24 and picked from mockups, were built December 24 and 25 on feat/prompt-window. PE1 is the script in the prompt engine, PE2 the blocks, PE3 the Script view, and PE4 the menu, the first steps and your vitals text, each editor in a window of its own with a preview and a color wheel, with the older card's editor removed. PE5 is the Help pages, `Edit the prompt` at 4.11 and `Prompt script` at 9.3. The blocks, the windows and the vitals text passed your checks, the script page of Help was written again after your look, and on your word on December 25 all of it went into main and ships in 0.99.11. MB1, the map in thin lines behind the text at the right side of the terminal, in a layer of its own that later backgrounds can use, with rows under Theme, from a mockup you approved on December 27, was built that day on feat/map-behind, with a zoom you asked for and approved on the mockup that day. Two fixes from your report that day, a selection drag up from the newest text that opens the split on Windows and Linux in place of scrolling the live pane away, and a drag scroll on a Mac that stops once the pointer is back over the text, both at a slower drag scroll, were built that day on the same branch. All of it passed your check in the dev window that day, went into main on your word and ships in 0.99.12, and a look at it on Windows waits. A fix from your report on December 28, a band behind a lifted or a pinned prompt that covers the empty part of a bar at the end of a row, was built that day on fix/band-bar-end. EX1, explore mode on the map with terrain colors behind the text, from a mockup you approved on December 28, and EX2, `flip` for a bar that fills the other way, were built that day on feat/explore-mode on top of that fix. EX1 shows the rooms each character walked, which Vosh keeps in `explored.sqlite`, so the game needs no change. After your look in the dev window that day, EX1 took a quieter look you picked from three on a mockup page, `Filled in`, your normal map with each room you explored filled, built that day. EX1 passed your check in the dev window that day, the three went into main on your word and ship in 0.99.13, and your check of `flip` and the band fix waits. A fix from your report that day, vitals text that broke at every space after a change from `Ticks` to `Text`, was built that day on fix/vitals-text-width, went into main on your word, and ships in 0.99.14, and your check of it waits. A fix from your report on December 29, two empty rows above a pinned prompt when a reply such as a `look` came in two reads, was built that day on fix/pinned-split-reply, passed your check in the dev window on December 30, went into main on your word that day, and ships in 0.99.15. PF1, glow, strong glow, flash, tint, pill and gradients for the pinned prompt and your vitals text, with a hex color in each place that takes a color, from a mockup you approved December 30, was built that day on feat/prompt-formats, passed your check in the dev window that day, went into main on your word, and ships in 0.99.15. Fixes from a Windows report on December 30, a history that moved a line for each step of the divider and for each line of the game once the scrollback was full, a page key that landed a row off after a wheel scroll, and a drag of the live scrollbar that fought the game and now opens the split, were built that day on fix/history-holds-still and went into main on your word, and your check of them on Windows waits. VT1, VT2, LL1, FL1, DF1 and QT1, the look before 1.0 from mockups you approved December 30, are built one item at a time. VT1, your vitals as a pane with Health first, Full bars and One chart, red low health in those three, and Health first for new installs, was built that day on feat/vitals-pane. VT2, the new Vitals page in Settings, where a click on a vital changes only that vital and twelve designs give a start, was built December 30 and 31 on feat/vitals-page on top of VT1. You said they look good on December 31, and on your word both went into main that day. You looked at them in the dev window that day, and two fixes from it, a hint on the Vitals page that no longer jumps as you scroll and the meter `None` with no error notice, were built that day and passed your look. LL1, a lost link that keeps your last values dimmed, with one line at the bottom in place of the notice and the toasts, was built December 31 on feat/lost-link, passed your check in the dev window that day, and went into main on your word with the two fixes. FL1, a first launch card in the middle that welcomes you with Connect at its top, and plain words in empty panes, was built December 31 on feat/first-launch, and waits for your check. DF1, a new install with Chat in the panel, green health and blue mana, was built December 31 on feat/new-install-defaults on top of FL1, and waits for your check. The last commit of each item updates this section.
