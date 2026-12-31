# Vosh help

This file is the help. The Help window reads it when Vosh is built, so the window shows what you read here. To open the Help window, press `Cmd+/` on macOS or `Ctrl+/` on Windows and Linux. You can also choose Help in the menu bar, Settings in the right click menu of the terminal, or Open help in the command palette.

---

## Connections

### 1.1 Connect to a world

<!-- id: get-connected.connect -->

You connect from the session button. It sits in the middle of the title band, over the terminal. While you aren't connected, it reads `Not connected` beside a status dot.

- Click the session button and choose the `Connect to` row. You can also press `Cmd+R` on macOS or `Ctrl+R` on Windows and Linux. Vosh dials the world this session keeps. Until you save another world, that is `play.theforsakenlands.com` on port `1848`.
- To play on another world in this session, first choose `Edit the connection…`. Type the `Host` and the `Port`. Turn on `Use TLS` when your server offers TLS. Click `Save`. From then on, the session dials that world.
- To play in a second session next to this one, choose `New session…` instead. It opens a new row with a form. The form starts from the world you saved last.
- Watch the dot change from connecting to connected.
- At the login prompt, type your character name and press `Enter`.
- When the server asks for a password, the command line changes to a masked field. A lock shows at its start, and the field reads `Password` until you type. What you type doesn't show on screen. It doesn't echo to the terminal, go into command history, or go into the session log. Vosh sends it exactly as you type it, with no aliases, variables, or `#` commands. Press `Enter` to send it. Here `Shift+Enter` also sends it and doesn't add a line.

While you're connected, the button shows your character name and the world. If a saved profile matches the host and port you dialed, Vosh changes to that profile before it connects. A profile set to log in as your character takes over right after login, when the server tells Vosh who you are.

Vosh reads the text of the game as UTF-8, which most worlds send. If a byte isn't UTF-8, Vosh reads it as Latin 1, so the accented letters of an older world show correctly. If the game shows the accented letters you send incorrectly, set `Text encoding` to `Latin 1` in Settings under General, then Connection. Vosh then reads all the text of the game as Latin 1 and sends your text as Latin 1. The change starts immediately. A profile that you keep for one character changes the encoding when that character logs in.

To disconnect, click the session button and choose `Disconnect`.

### 1.2 Reconnect

<!-- id: get-connected.reconnect -->

The status dot on the session button shows the state of the connection. When the connection fails, the dot changes to its error state. The reason shows in the terminal in square brackets, and also when you point at the button. When the session closes cleanly, the dot goes back to idle.

- To dial the same world again, click the session button and choose the `Connect to` row. You can also press `Cmd+R` on macOS or `Ctrl+R` on Windows and Linux.
- To read the output from before the drop, scroll up or press `PageUp`. The terminal scrollback stays after a disconnect. Only `Clear the scrollback` clears it, and only when you choose it.
- To prepare commands while you're offline, type the first command. Press `Shift+Enter` to add more lines under it. Leave the block in the command line. After you reconnect, press `Enter` once. Vosh sends each line separately, in order.

When the connection drops while you play, Vosh dials the same world again on its own. The first try comes 3 seconds after the drop. Each next try waits twice as long as the one before it, 6, 12, 24, and 48 seconds. The last three tries come 60 seconds apart. That makes 8 tries in about five minutes.

Sometimes a connection stops with no error, for example when your network changes. Vosh finds this quickly. Every 10 seconds, it sends the game a small message that the game answers at once. When an answer is 20 seconds late and nothing else came from the game, Vosh closes the connection. The terminal shows `[no answer from the game for 20 seconds]`, and Vosh dials again. Vosh does this only after the game answers one message, so a game that never answers keeps its connection. The answers also give the round trip time that the status line and `#lag` show.

If your connection drops often, you can connect to The Forsaken Lands through Cloudflare. Turn on `Connect through Cloudflare` in Settings under General, then Connection. The row shows only when the session connects to the game on port `1848`. The change starts at your next connection. Your connection then goes to a Cloudflare site near you. When it drops, the game keeps your character for 5 minutes. Vosh connects again and shows `[back through Cloudflare, the game kept your character]`, then the text that you missed. After 5 minutes, Vosh shows `[the session Cloudflare held has ended, log in again]`. On this connection, the game does not get the size of your window.

For each try that fails, the terminal shows a `[reconnect]` line with the reason. Vosh stops at the first try that connects. It sends nothing there, so the game waits at its prompt for about two minutes for you to log in.

Some events start no new tries. Vosh never dials again after your `Disconnect`, after a `quit` you typed, or after a line from the game that ends your visit. An example of that line is `You have escaped from the Forsaken Lands.` A drop at the account menu or at the login prompt also starts nothing. When another session logs in as the character this one plays, the game closes this connection. Vosh then leaves it closed.

While the connection is down, a line at the bottom of the window takes the place of the status line. It tells you what happened and what Vosh does next, such as `The connection stopped.`, `Vosh connects again in 6s`, and `Try 2 of 8`. To connect immediately, click `Connect now`, press `Cmd+R` on macOS or `Ctrl+R` on Windows and Linux, or choose the `Connect to` row. `Cancel` or `Disconnect` stops the tries. During a try, the line reads `Vosh connects now`. When all 8 tries fail, it reads `Vosh stopped after 8 tries`. To try one more time, click `Connect now`. When a connection that you start does not reach the game, the line reads `Vosh could not connect.` To see the status line again, click `Close`.

Your panes keep their last values while the connection is down. The map, your chat, your affects, and your vitals are dim, because they show the time before the connection stopped. The title band keeps the name of your character. When you log in, the game sends new values and the panes are bright again. Your `Disconnect` clears your affects, your vitals, your group, and your stats.

When you or the game ends the session, Vosh does not connect again. It clears the same values. The line tells you why, such as `You quit.`, `The game banned this account.`, or `Another session took Orla.`

To stop the automatic reconnect for a profile, turn off `Connect again if the connection stops` in Settings under General, then Connection. The line then reads only `The connection stopped.`, and you click `Connect now` when you want to connect. You can also turn on the `Connection` alert preset, in Get alerts at 3.9. Vosh then gets your attention when the connection drops, when a reconnect gets to the login, and when Vosh stops trying.

Two things reset between connections. The chat pane empties when you choose `Disconnect` or connect to another world. A drop keeps it, so your tells are still there when Vosh reconnects. Session variables set with `#var` clear when the next connection opens, so they never last longer than a connection. Aliases, triggers, macros, and profile variables stay loaded, because they are part of your profile and not of the connection.

`Disconnect` is in three places. They are the session button while you're connected, the Session menu in the macOS menu bar, and the command palette (`Cmd+K`).

### 1.3 Save your profile

<!-- id: get-connected.profile-save -->

`#profile save` writes the current client state to the file of the profile your session plays. The profile loads again at startup with no more steps. The file is a TOML snapshot under `~/Library/Application Support/com.aabahran.vosh`.

- Set up the client state you want to keep. Aliases, triggers, macros, variables, and tick settings all count.
- Type `#profile save` in the command line. Vosh writes the snapshot to the TOML file of that profile.
- Or choose `Save profile` in the Session menu of the macOS menu bar, or in the command palette (`Cmd+K`). It sends the same command.

The snapshot holds the connection defaults, aliases, profile variables, triggers, tick configuration, macros, ui settings, and enabled plugins. It also holds the groups you turned off.

Variables set with `#var` have session scope. They clear when the next connection opens, and they never go into the file. To keep a value, put it in the `profile_vars` table of your profile file. That file is `profiles/<name>.toml` in the app data folder. Edit it there while Vosh is closed, or set the value from Lua with `mud.set_profile_var`.

`#profile load` reads the saved file back into the profile. `#profile reset` sets the profile back to its defaults. Both commands reach every session that plays the profile. Each of the other sessions prints a line that names the session where you typed the command, such as `Tolliver loaded this profile from its file.` In loadout mode the profile commands only show notices, because loadout mode saves your changes automatically.

### 1.4 Play in more than one session

<!-- id: get-connected.sessions -->

Each session is one connection to a game. It has its own terminal, command line, and command history. While two or more sessions are open, the sessions sidebar shows on the side of the window across from the panel, with one row for each session. At first that is the left side. With one session, the sidebar hides on its own, unless it holds a pane. Section 4.1 tells how to put panes in the sidebar.

Each row has two lines. The first line starts with a mark that shows the state of the session. Then comes its name. At the end is a count when something waits for you there. The second line tells what the session is doing.

- Click a row to bring its session to the front. The terminal, the command line, the title band, and the panes show that session at once.
- Press `Cmd+1` to `Cmd+9` to bring the first nine rows to the front. Press `Cmd+Shift+]` for the next row and `Cmd+Shift+[` for the row before. After the last row, they go round to the first. Hold `Cmd` for a moment and each row shows its key. On macOS the Session menu also has `Next session` and `Previous session`.
- The sessions behind keep playing. Their triggers, timers, and Lua run as usual. Only the drawing waits until you look.
- To hide the sidebar in this window, click the sidebar button at the top left of the window. On macOS it sits just after the window buttons. Click it again to show the sidebar. The button never moves, and it is brighter while the sidebar shows. The sidebar stays hidden when you open another session.
- On macOS `Ctrl+Cmd+S` also hides and shows the sidebar. On Windows and Linux the key is `Ctrl+Shift+S`. `Hide the sessions` and `Show the sessions` in the command palette (`Cmd+K`) do the same. On macOS they are also in the View menu. While the sidebar holds a pane, they say `Hide the sidebar` and `Show the sidebar`.
- Right click a row to open its menu. It has `Rename the session…`, `Edit the connection…`, `Disconnect` while the session is connected, and `Close the session`. Each item acts on the session of that row. `Rename the session…` and `Edit the connection…` first bring that session to the front.

`Sessions` is the heading of the list. It shows how many sessions are open, such as `Sessions 3`. When there are more rows than fit, they scroll under the heading. A thin line shows under the heading when a row has scrolled under it.

To move a row, drag it up or down. The other rows make room, and an accent line shows where it goes. `Cmd+1` to `Cmd+9` follow the new order, and so does your next launch.

To make the sidebar wider or narrower, drag the line at its right edge. The width goes from 180 to 320 pixels. Double click the line to go back to 220. Vosh keeps the width for your next launch.

Sometimes the window is too narrow to hold the sidebar, a terminal 320 pixels wide, and the panel. Then the panel first gets narrower, down to its narrowest. After that, the sidebar folds away. When you make the window wider, it comes back.

While the sidebar is folded away, the sidebar button slides it in over the terminal. It slides away when you choose a row, click the button again, or press `Escape`. The caret then goes back to the command line.

While the sidebar is folded, in a narrow window or after you hide it, the menu of the session button lists every session. They are at its top under `Sessions`. Each session shows the same two lines as its row. The session in front has a check. A session where something waits shows its count, and any other session shows its key, such as `Cmd+2`.

Click a session to bring it to the front. To close it, point at it and click the cross. The session button adds up what waits in your other sessions, such as `2` after the arrow. The number goes away when you have looked at each session.

To open a session, press `Cmd+T`. You can also choose `New session…` from the session button, the command palette (`Cmd+K`), or the Session menu on macOS. Or click `New session`, the plus at the top of the sidebar. Vosh adds a row that reads `New session`. It brings the row to the front and opens its form under the title.

- `Host` and `Port` start from the world you saved last or dialed last from a form. The caret waits in `Port`, so you can type the build port and keep the host.
- `Profile` starts on a profile pinned to that host and port. If there is none, it starts on a profile that claims the host on any port. If there is none, it starts on the profile you were playing. It chooses again when you change the address, until you choose a profile yourself. The window takes the layout of the profile it shows.
- Click `Connect` to dial. The session plays the profile the form shows, and no other profile matches first. The session keeps the address as its own.
- Click `Cancel` or press `Escape` to close the new row. Vosh writes nothing.

The line under `Profile` tells you why that profile shows. `Build is pinned to The Forsaken Lands 1825.` names the pin. When another session plays the same profile, the line names that session, such as `Tolliver's session plays Default too. An edit in either reaches both.` Two sessions on one profile share its aliases, triggers, and settings. An edit in either session saves one time. Each session keeps its own connection, command history, and Lua.

Another session can be connected to the main port of the world, such as `1848` for The Forsaken Lands. When you dial that port too, a note quotes the game, such as `Tolliver is connected to this world. HELP MULTI lists “Having more than one character logged on at once.”` The build port, `1825`, never shows this note. Vosh still connects when you click `Connect`, and the game decides what happens next.

Each row names its session by the first of these that it has.

- A name you gave it, such as `Builder`.
- The character it plays, such as `Tolliver`. The row keeps this name through a drop, every try to dial again, and a disconnect. It keeps it until you connect again yourself.
- Before you log in, the world it plays, such as `The Forsaken Lands`.
- `New session` while it has no world yet.

A port that isn't the main port of the world shows in grey beside the name. So Orla on the build port reads `Orla` with `1825` beside it. A row named by its world puts the port in its name instead, as `The Forsaken Lands 1825`. When the row is too short, the world ends in an ellipsis and the port stays. On a host that Vosh doesn't know by name, the port shows only while another session plays on the same host.

The second line tells what the session is doing. While you play, it shows the room, such as `Thickening Woods`. During a fight it shows who you fight, such as `Fighting a Blackwatch guard`. Your health shows at the right, such as `91%`. Health turns red when it gets low.

In some places the game hides your vitals, and then the line shows no health. At other times, the line tells what happened.

- `Waiting for your login` while the game waits for you to log in.
- `Connecting…` while Vosh dials, and `Reconnecting, try 2 of 8` while it dials again after a drop.
- `Couldn’t connect` when the first dial fails.
- `Dropped 4 min ago` when the connection dropped and Vosh doesn't dial again.
- The world it dials, such as `The Forsaken Lands`, while the session isn't connected.

When you named a row, its second line starts with the character it plays. So you always see who plays it.

Point at a row for half a second, and a card opens beside it with more about the session. It names the world and the profile, such as `The Forsaken Lands 1825, profile Build`. Then it shows the room, the area, who you fight, and your health, mana, and moves. It also shows how long you have been online and what waits for you.

A session that isn't connected shows when it last played. When you point at the next row, the card moves there at once. The card ends with `Double click the name to rename`. It closes when the pointer leaves the rows, when you click, and when you press a key.

To name a session, double click its name in the row. When a row has the keyboard focus, `Enter` or `F2` also does this. A row gets the focus when `Tab` or the arrow keys bring you into the sidebar. When the command line has the focus, `F2` does not do this, so you can use `F2` for a macro.

You can also right click the row and choose `Rename the session…`. It shows `F2` beside it when the row has the focus. The session button, the command palette (`Cmd+K`), and the Session menu on macOS have `Rename the session…` for the session in front.

The name then changes to a field with its text selected. The mark stays, and the second line reads `Return saves, Esc cancels`. To keep what you typed, press `Enter` or click somewhere else. To leave the row as it was, press `Escape`.

If you clear the field, the row shows the character again. A name helps you tell apart two rows that play one character. An example is `Tolliver` on the play port and `Builder` for Tolliver on the build port.

With one session there is no sidebar. So `Rename the session…` opens a form under the title with one `Name` field. Click `Save` to keep what you typed.

The name shows in place of the character in the row, the title band, the window title, and the command palette. It also shows in the questions before a close. The card beside the row still names the character with the world, such as `Tolliver on The Forsaken Lands 1825, profile Build`. The name stays with the session through a reconnect, another character, and your next launch.

The selected row is the filled one. The title band and the window title follow it. They add the port after the world in the same way, so the band reads `Orla` and `The Forsaken Lands 1825`.

A row tells you when something happens in a session you aren't looking at. Its name gets brighter when the game prints a new line there. A prompt alone doesn't count. A count in an accent pill shows at the right of the first line when something for you happens there. It counts each tell, each line with your name, and each fight that starts on you. It counts them whether or not you turned on their alerts.

Low health counts one time, however often it falls. Past nine, the count reads `9+`. A drop adds nothing, because the mark shows it. An alert from a trigger or a script also adds nothing. When you bring the session to the front, the count and the bright name clear.

Every row shows one mark at its left, and so does the row in front.

- A green dot while you play.
- A ring while the session isn't connected. Its name also turns grey.
- A spinner while Vosh dials, and through every try when it dials again after a drop.
- A hand while the game waits for you to log in, until you play. It shows on The Forsaken Lands, and on any world after Vosh dials again.
- A triangle when the first dial fails, or when the connection dropped and Vosh doesn't dial again. Connect again to continue.

A row shows one mark at a time. The triangle comes first, then the hand, then the spinner.

The tick sound plays only for the session in front. The `Connected` notice and the line about a connection that stopped are also only for it.

Each session keeps these things of its own.

- Its terminal and scrollback, and its command line with its history and the text you left in it. Also the world it dials.
- Its target and the count of its tick.
- Its session variables, set with `#var`.
- Its recorder, so `#record` takes only the commands you type in that session.
- Its Lua, with the plugins its profile turns on, the scripts you load with `#script load`, and the aliases its plugins make. When Vosh stops the Lua of a trigger or an alias, it stays off only in that session.

The sessions on one profile share everything the profile holds. That is its aliases, triggers, macros, and timers, its quick keys, and its groups and profile variables. It is also its tick settings, its prompt design, its loadouts, and its panes. A change from any of these sessions reaches the others at once and saves one time. So `#group combat off` turns that group off in every session on the profile, and so does its switch in Settings.

Each `#tick` command that changes a setting reaches all the sessions on the profile. But `#tick reset` restarts the count of its own session only. `#profile load` and `#profile reset` also reach all of them. Each of the other sessions prints a line that names the session where you typed the command.

When you log in as a character that another profile claims, the session moves to that profile. The other sessions stay where they are. If a session already plays that profile, the two sessions share it from then on.

When you open Vosh again, your sessions come back in their order with their names. None of them is connected. The session you left in front is in front again. A session opens its profile and its Lua the first time you bring it to the front. Its terminal shows the lines it kept.

Settings edits the profile of the session in front. With two or more sessions open, the Settings header names that session at the right. Then it shows the profile that the session plays in grey, such as `Orla` and `Build`. When another session plays the same profile, the header adds it, such as `Also in Tolliver`. This is because an edit reaches both sessions.

Sometimes a list under Automation has unsaved changes when you bring a session on another profile to the front. Settings then stays on the profile you were editing. Its header keeps the name of that session and profile and reads `Save or discard to follow Orla`. Click `Save` or `Discard`, and Settings moves to the profile that Orla plays. Each change you make in Settings saves to the profile where you made it. It doesn't matter which session is in front when the change saves.

In Settings under General, then Connection, you edit where the session in front connects. Use its `World`, `Host and port`, and `Use TLS` rows. Each session keeps its own values. The `Connect again if the connection stops` row belongs to the profile, so it reaches every session on the profile. A session on a port that isn't the main port of the world shows in `World` as its row reads, such as `The Forsaken Lands 1825`. When you choose `The Forsaken Lands`, the port changes to `1848`.

To close a session, point at its row and click the cross that shows in place of the count. You can also press `Cmd+W`. Or choose `Close the session` from the right click menu of the row, the Session menu on macOS, or the command palette (`Cmd+K`).

While the session is connected, Vosh asks first, such as `Close Orla's session?`. `Cancel` keeps the session. A session that isn't connected closes at once. Its row goes away, and the next row down comes to the front. When you close your last session, the window closes.

When you close the window, every session ends and Vosh quits. While a session is connected, Vosh asks first. It asks when you press `Cmd+Shift+W`, choose `Close window` in the Session menu on macOS, or click the close button at the top of the window. The question names each connected session, such as `Two sessions are connected, Tolliver on The Forsaken Lands and Orla on The Forsaken Lands 1825.`

On macOS, `Quit Vosh` and `Cmd+Q` ask first only while two or more sessions are connected. With one connected session, Vosh quits at once. A quit from the Dock, or a quit when you log out, can't ask.

### 1.5 Get started

<!-- id: get-connected.get-started -->

The first time you start Vosh, a card in the middle of the window welcomes you. Click `Connect` to play The Forsaken Lands. To play a different game, click `Play another game…` and type its address. Then log in, or make a character.

The card also has a short list of steps. Each step adds one thing to Vosh. You can do the steps at any time, and you can open the list again here.

[Open Get started](vosh:get-started)

A new install starts with all presets off. The list suggests the presets for the world you connect to, each with a sample. A switch turns on a preset immediately.

While you are connected, the list opens above the command line. To put it away, press `Esc`. A small notice at the bottom right keeps your place, and `Open` brings the list back.

| What                          | Where it lives                              |
| ----------------------------- | ------------------------------------------- |
| Connect to The Forsaken Lands | The session button, or `Cmd+R`              |
| Add color to the game text    | Settings, Automation, Presets               |
| Add the Group pane            | Arrange mode, the layout button in the band |
| Choose the affects to track   | Settings, Characters, Tracked affects       |
| Change your prompt            | The first row when you right click the text |
| Read back while you play      | Scroll up, `Cmd+\` or a middle click        |

On macOS, choose Get started in the Help menu. On any system, press `Cmd+K` on macOS or `Ctrl+K` on Windows and Linux, and type get started.

## Play

### 2.1 Send commands

<!-- id: play.send-commands -->

The command line sends lines to the game. It sends single commands, chained commands, blocks of more than one line, and pastes.

- Type a command and press `Enter` to send it.
- To chain commands on one line, put `;` between them. Each part goes out as its own command. Type `\;` for a literal semicolon. In a slash command, braces keep the commands in them together. So `look;#loop 3 {kick;bash}` looks one time, then kicks and bashes three times.
- To add a line without sending, press `Shift+Enter`. The command line gets taller. When it holds two or more lines, a gutter with line numbers shows. Press `Enter` to send every line separately, in order. Vosh drops blank lines.
- Press `Enter` on an empty command line to send a bare line. Many MUD prompts go on when they get one. It echoes as your mark on its own line, or as a blank line when the mark is Off. So you see each one go out. After a prompt that ends in `>`, it ends that row and adds nothing.
- Paste text with more than one line into the command line. A single line sends at once. Two or more lines become a paste burst. By default Vosh sends one line every 500 ms. A `paste N/M esc cancels` counter shows in the command line.
- To cancel every line of a burst that hasn't gone out yet, press `Esc`. A new paste also cancels the old burst.

When `Enter` does something else, the command line shows a small icon where your mark sits, and the empty line names what happens. The icon, the edge of the line, and what you type take one color. At a password prompt the icon is a lock and the line reads `Password`. At the pager of the game the line reads `More`, and `Enter` shows the next page. During a walk the line reads `Walking` with the steps left, and `Esc` stops the walk. The number of steps stays beside the icon. In the editor of the game the icon is a pencil and the line names your text, as Write your description shows.

When `Keep your last command` is on in Settings under Command line, then When you type, a command you send stays in the command line, fully selected. Press `Enter` again to send it again. Or start to type to replace it.

Each command you send echoes in the text after a grey `›`. So your commands are easy to tell apart from the lines the game sends. To choose another mark, use `Mark before your commands` in Settings under Sent commands, then How they look. Choose `❯`, `>`, your own text of up to four characters such as `you:`, or Off to echo your commands with no mark.

When `Use the same mark in the command line` is on, the line you type in starts with the same mark, in your `Mark color`. It is on at first. When the mark is Off, the line starts with your text.

Turn on `Show your commands dim` to draw your commands faint, so the lines of the game are easier to see. The mark keeps its color. A quick key and a macro echo in the same way. Right after a prompt that ends in `>`, such as `Account name>` at login, a command echoes without its mark. This is true for every mark, because the prompt already marks the command.

To put a band behind each command you send, use `Background` in Sent commands. Theme uses the selected row color of your theme. Slight tint adds a small quantity of the accent color of your theme to the terminal background. Your own uses the color that you choose. The band starts at the mark and continues to the right edge of the text. When your command echoes on the same line as your prompt, the band starts at the mark, and the prompt stays on the terminal background. At first, Background is None. When you change it to None, the commands on the screen lose their band.

The commands that your triggers and your Lua send do not echo at first. To see them, turn on `Show the commands triggers and Lua send` in Sent commands. Then the commands that a plugin button sends also echo, with the same mark and color as the commands you type.

To change the line you type in, go to Settings under Command line. `Caret blinks` is on at first. When Reduce motion is on in your system settings, the caret doesn't blink in any case. `Caret color` changes the color of the caret. Until you choose a color, the caret has the accent color of your theme. `Text color` changes the color of what you type.

`Style` sets the shape of the line. `Band` fills the width of the terminal, as it did before. `Box` gives the line rounded corners and a thin edge, and sets it in to line up with your prompt. `Outline` is a box with no fill. `Lines above and below` draws a thin line above and below the line, and `One line above` draws one thin line between the game and the line. The edge of a box or an outline takes the accent color while you type. With `Outline`, a pinned prompt takes an outline too.

`Background` shows for `Band` and `Box`, the two styles with a fill, and has three choices. It can keep the band of the theme. It can give the band a `Slight tint` of the accent color of your theme, so the line is easy to tell apart from the game. Or it can take `Your own` color. `Size` starts at `Same as terminal`. A size you choose changes only the command line. Half sizes such as 13.5 work, unless your terminal font is a bitmap font with fixed sizes.

Turn on `Color commands as you type` to color each line by its first word. An alias and a Vosh `#` command color that word. A chat line gets one color for all of it. Vosh knows the chat commands from the same list that spell check uses. A `#` command that Vosh doesn't know turns red. Vosh colors only what it knows for sure, so game commands stay plain. The selection, spell check, and the caret work as before.

To set the delay, use `Wait between pasted lines` in Settings under Sent commands, then Speed. It goes from 0 to 10000 ms.

Vosh also paces what your triggers, timers, the tick, Lua, and plugins send. When they send a burst, the first 10 lines go at once. The rest go at 4 lines each second, the speed at which Aabahran reads commands. What you type, your aliases, and your macros never wait. While lines wait, the right end of the command line shows how many, such as `6 lines wait`. Click it to drop them. When more than 200 lines wait, your automation sends faster than any game reads, so Vosh drops them all and tells you. To change the speed, or to turn the pace off, use `Slow down what triggers and timers send` and `Lines each second` in Settings under Sent commands, then Speed.

Aabahran counts how many times in a row you send the same command. After 25 it warns you and lags you, after 50 it warns you again, and after 75 it leaves your character mortally wounded. So when your triggers, timers, or scripts send the same line 40 times in a row, Vosh drops it and tells you which line it is. It drops each one after it too, until another command goes to the game. Vosh counts as the game does. A command that you type counts, but Vosh never holds it back. A line of one letter, such as a walk step, doesn't count, and `!` counts as the line before it. This check stays on when you turn the pace off. Walk steps never wait for the pace.

### 2.2 Recall command history

<!-- id: play.reuse-history -->

Command history records every line you send in a session. You can get the lines back in the command line. Each session keeps its newest 1,000 lines, and they come back after you quit and open Vosh again, or after a crash. When you close a session, its history goes with it.

- In an empty command line, press `ArrowUp` to go back through the commands you sent, newest first.
- To search by prefix, type a few characters, then press `ArrowUp`. Only lines that start with that text come up.
- Press `ArrowDown` to go toward newer matches. One step past the newest match puts back exactly what you typed before the search started.
- You can edit the recalled line at any point. An edit ends the search. The next `ArrowUp` starts a new search from the text that is now in the command line.

History skips a line that is the same as the line before it. It never records what you type in password mode, or a command that gives the game a password, such as `password <old> <new>`. This is also true when the command is after a `;` or comes from an alias. Lines you write in the game's editor stay out too. On Aabahran, and on other games that tell Vosh when you play, nothing you type while you log in goes into history.

When `Keep your last command` is on, the line you just sent stays in the command line, fully selected. `Enter` sends it again, and when you type, your text replaces it.

When you write more than one line, the arrows do their usual job first. `ArrowUp` moves the caret up a line, unless you are on the first line. `ArrowDown` moves it down a line, unless you are on the last line. So history recall starts only from the first or last line of the block.

Example. Type `tell` and press `ArrowUp`. Only the lines that start with `tell` come up.

### 2.3 Complete names with Tab

<!-- id: play.tab-complete -->

Tab completion finishes a word you started to type in the command line. It uses names that Vosh already knows.

- Type the first letters of the word, anywhere in the command line.
- Press `Tab`. Vosh completes the word at the caret with its best match.
- Press `Tab` again to go to the next candidate, or `Shift+Tab` to go back. After the last candidate, the list starts again.
- When you type or press any other key, the cycle resets. The current completion stays in place.

On an empty line, `Tab` moves to the panel and `Shift+Tab` moves back to the terminal.

Candidates come from four sources, in this order.

- Words that your scripts and plugins give with `mud.on_complete`, as Script Vosh with Lua at 3.8 shows.
- Words from commands you typed, most recent first.
- Characters in your room, when the server sends `Room.Chars` over GMCP.
- Names with a capital letter that Vosh saw in the output during the last 30 minutes.

A candidate matches when it starts with the letters you typed, in any case. Vosh shows each candidate one time. It skips a candidate that is the same as what you already typed. Completion works on the word at the caret, so you can edit the middle of a line and keep the rest.

### 2.4 Scroll back through history

<!-- id: play.scroll-back -->

Scrollback opens in a split above the live terminal. You can read old output while new output continues to come in below it.

- Scroll the mouse wheel up over the terminal. The first notch opens the split, with history above and the live tail below. When you scroll more, the history moves. The text slides smoothly between lines. If your system is set to reduce motion, the history moves one line at a time. On Windows and Linux, one notch of a mouse wheel moves the history three lines. To change this, open Settings and choose Logs. Then choose 1 to 10 lines in `Wheel speed`.
- Or press `PageUp` to open the split and go up a page. Press `PageDown` to go down a page. On a Mac keyboard these keys are `Fn+Up` and `Fn+Down`.
- Or press `Cmd+\` on macOS or `Ctrl+\` on Windows and Linux to open the split. Press it again to close the split. The View menu and the command palette call it `Split the terminal`.
- The split opens at the divider. The last line of the history is the line above the first line that you see in the live tail.
- To see how far back you are, read the count at the top right of the terminal, such as `54 / 78`.
- On Windows and Linux, you can also drag the scrollbar of the live tail up. When you release it, the split opens at that place.
- On Windows and Linux, the scrollbar of the history has an arrow at each end. Click an arrow to move the history one line.
- To change the size of the split, drag the divider between the history and the live tail. The text above and below the divider does not move while you drag. To set its color, go to Settings under Layout, then Split terminal.
- There are three ways back to live. Scroll or page down to the bottom of the history, and the split closes on its own. Or press `Esc`. Or middle click the terminal.

While the split is open, the live tail never scrolls away. New output continues to come in there. The history also shows the commands that you send, in the place where they showed in the terminal. When you open Vosh again, the scrollback that it restores shows them too. Scrollback leaves out the same commands as command history, such as a command that gives the game a password.

The terminal keeps 10,000 lines of scrollback. To keep more or fewer, open Settings and choose Logs. Then choose a size from 1,000 to 100,000 lines in `Lines in the scrollback`.

Both renderers follow this size. The scrollback that Vosh restores at your next launch also follows it. A smaller size drops the oldest lines. Each character keeps its own size.

The session log keeps each line with the time that it came, and it keeps the lines that the scrollback drops. To read them, open Settings, choose Logs, then `Search logs…`.

Turn on `Show repeated lines once` in Settings under Text, then Terminal text. A line that the game sends again and again then takes one row. A line that is exactly the same as the line above it, colors included, joins it. The row shows a gray count in front, such as `(3) You are hungry.` The count goes up in place as more lines come in.

Any other line ends the run, and so does a blank line. The lines you type end it too, and so do a reply from Vosh and a prompt that stays in the text. A pinned prompt leaves the text, so a run continues past it.

In Aabahran, type `compact` to drop the blank line before each prompt. A run then continues from one round to the next. Your session log keeps every line, and your triggers fire on each line. This setting is off until you turn it on.

Two rows under it set what collapses during a fight. `In a fight` covers every line that comes in while you fight. It starts on `Show once`. Choose `Show each line` to give each line of a fight its own row.

`Attack lines` covers each hit and miss that the game shows you, in a fight or not. That is your hits and misses, the ones on you, and the ones you watch. It starts on `Show each line`. So two blows show as two lines, and never as `(2) Your slash DISMEMBERS a Blackwatch guard!`, where the count is easy to miss. While `In a fight` shows each line, attack lines also show each line, and the row tells you so.

With the xterm renderer, the divider snaps to whole terminal rows. You can also move it with the keyboard. The arrow keys move it 16px, and `Shift` with an arrow moves it 64px. The native renderer splits its own grid. A middle click at the live tail opens the split a page up.

### 2.5 Find text

<!-- id: play.find-text -->

The find bar searches all of the session scrollback. It floats over the top right of the terminal.

- Press `Cmd+F` on macOS or `Ctrl+F` on Windows and Linux. The find bar opens even while you type in the command line. When you press the key again, the caret goes back to its field.
- Type your query in the `Find in the scrollback` field.
- Press `Enter` for the next match and `Shift+Enter` for the previous match. The up and down arrow buttons do the same.
- Read the count beside the field. It shows `2 of 6` while you go through the matches. It shows `No matches` when the query finds nothing.
- To make the query narrower, use the three toggles. `Match case` makes it case sensitive. `Whole word` matches only whole words. `Regular expression` reads the query as a regular expression.
- To close the bar, press `Esc` or the close button. This clears every highlight and puts the focus back in the command line.

With the xterm renderer, a match above the visible screen opens the scrollback split. The match shows near the top of the history. A match that is already on screen closes an open split instead. The native renderer scrolls its own grid to each match.

You can also open the find bar from `Find in the scrollback…` in the right click menu, the Edit menu, and the command palette (`Cmd+K`).

### 2.6 Copy terminal text

<!-- id: play.copy-text -->

To copy terminal text to the system clipboard, select it with a drag.

- On macOS, drag across the output you want. When you release the mouse button, Vosh copies the text and removes the highlight.
- On Windows and Linux, drag across the output you want. The text stays selected, and a click doesn't put the focus back in the command line while text is selected. Press `Ctrl+C`, or right click the terminal and choose `Copy`. The menu shows its shortcut beside it.
- To copy more text than the terminal shows, drag above its top edge. The split opens, and the history scrolls to older lines. To scroll faster, move the pointer further above the edge. The newest text stays in view below the divider.
- To copy everything, press `Cmd+A` on macOS or `Ctrl+A` on Windows and Linux while the command line is empty. Or choose `Select all` in the right click menu. This selects the whole terminal, scrollback included. Then `Cmd+C` copies it.

One rule decides what copies. When the command line itself holds a selection, `Cmd+C` copies that selection and not the terminal. When you want the terminal text, clear that selection first, or choose `Copy` in the right click menu.

`Paste` in the right click menu puts the clipboard in the command line and sends nothing. Edit the line if you need to, then press `Enter` yourself.

The right click menu also has `Clear the scrollback`. It empties what you can scroll back through, now and at your next launch. Your session log keeps every line.

### 2.7 Use the command palette

<!-- id: play.palette -->

The command palette runs Vosh commands from the keyboard. It has the View and Session commands, the Settings pages, your prompt, your aliases, and your sessions.

- Press `Cmd+K` on macOS or `Ctrl+K` on Windows and Linux. You can also click the search button at the right end of the title band. The same shortcut closes the command palette again.
- With nothing typed, it lists the last few commands you ran under Recent. Then it lists View and Session.
- Type a few letters to search every command. Entries with a title that starts with your text come first. Then come titles that hold your text anywhere. Then come the other words each entry answers to.
- Move the selection with the arrow keys. Press `Enter` to run the highlighted entry. Some rows have a list behind them, such as `Choose a theme`. `Enter` or `ArrowRight` opens the list. `ArrowLeft` or `Backspace` goes back out.
- Press `Esc` to go out of a list, or to close the command palette and run nothing.

The palette sorts what it finds into five sections.

- Input. `Edit the prompt…`, `Draw your prompt`, and `Edit the prompt as text…`. Also a row for each text that the writing card takes, such as `Write a note…`, `Report a bug…`, and `Edit your description…`.
- View. `Show the panel`, `Split the terminal`, `Choose a theme`, and a row for each pane, such as `Show map`. Also the rows that choose where your prompt shows, `Reset the panel layout`, `Find in the scrollback…`, `Open help`, `Get started`, and `Open settings`. Also a row for each Settings page, such as `Open trigger settings`.
- Aliases. Every alias that is on. An alias that takes no arguments runs as soon as you choose it. An alias that takes arguments puts its name in the command line instead. You then finish the line and press `Enter`.
- Session. `New session…`, then `Next session` and `Previous session` while two or more sessions are open. Also `Close the session`, and `Hide the sessions` or `Show the sessions` with two or more sessions. Also `Save profile`, and the `Connect to` row or `Disconnect`. Disconnect is always last, and the command palette never opens with it selected.
- Go to. Every open session by the name its row shows, while two or more are open. A character shows with the world beside it. The session in front has a check, and the first nine show their keys, `Cmd+1` to `Cmd+9`. Choose a session to bring it to the front. Or type a name or a port to find it.

### 2.8 Use the right click menu

<!-- id: play.right-click-menu -->

The right click menu of the terminal holds the everyday actions of the terminal in one place.

- Right click anywhere on the terminal to open it.
- `Edit the prompt…` opens the `Edit the prompt` window. There you design your prompt, as Edit the prompt at 4.11 shows.
- `Write` opens a list of the things you can write. They are a note, a journal entry, an application, an idea, a bug or typo report, your description, and your history. Each one opens the writing card, as Write your description at 2.9 and Write in the game at 2.10 show.
- `Copy` copies the current selection. `Paste` puts the clipboard in the command line. Nothing goes out until you press `Enter` yourself.
- `Select all` selects the whole terminal, scrollback included.
- `Find in the scrollback…` opens the find bar.
- `Save a scene…` opens Save a scene in Settings on the newest log of the session in front, with its last 15 minutes. It does nothing while `Keep a log of each session` is off for the profile, because that profile saves nothing to share.
- `Settings` opens a list beside the menu. `Triggers`, `Aliases`, `Macros`, and `Timers` open Settings under Automation on that list. `General`, `Theme`, `Text`, `Accessibility`, `Layout`, `Panes`, `Vitals`, `Prompt`, `Command line`, `Sent commands`, `Automation`, `Scripts`, `Logs`, and `Characters` open that page of Settings. `Help` opens the Help window.
- `Clear the scrollback` empties what you can scroll back through. Vosh restores none of it at your next launch. Your session log keeps every line.

Items with a shortcut show it on the right, and `Settings` shows an arrow. The arrow keys move through the menu, and `Enter` chooses an item. `ArrowRight` or `Enter` on `Settings` opens its list on the first row. `ArrowLeft` goes back out. When you point at `Settings`, the list also opens. `Esc` closes the list first, then the menu.

The menu also closes when you click anywhere outside it, and at once when you choose an item. It always stays inside the window, so a right click near a corner never opens it half off the screen. Near the right edge, the Settings list opens on the left of the menu. Near the bottom, it opens upward from its row.

### 2.9 Write your description

<!-- id: play.write-description -->

The writing card of Vosh helps you write the description that others see when they look at you. It also sends the description to the game for you.

- Right click the terminal and choose `Write`, then `Your description…`. Or type `desc` in the command palette (`Cmd+K`) and choose `Edit your description…`.
- When there is no draft, the card reads your description from the game when the prompt of the game shows. The answer of the game prints in the terminal under the card.
- The box keeps every line to 75 columns, as help description asks. A paragraph flows as you type, and a break you make with `Return` stays. Text past column 75 shows in red. While the caret is on that line, the footer offers `Rewrap paragraph`.
- The footer counts your lines with text against the ten to thirty lines that the help asks for. It counts the empty lines separately.
- A paste wraps each long line at 75. It changes curly quotes, long dashes, and the ellipsis to the plain ones that the game keeps. The footer tells you what changed, and `Undo` puts it back.
- `Guide` shows the reminders of the help beside your text. `Read help description` asks the game for the help itself, and the card folds to its header.
- `Send to game` sends your text through the editor of the game, one line at a time. It checks off each line that the game takes. Vosh then checks what the game holds and corrects each line that is different. Then it leaves the editor and reads your description back.
- While Vosh sends, your triggers, timers, Lua, and `#walk` wait, and a chip at the command line counts them. A line you type still goes at once, so you can act in a fight.
- Your description doesn't need approval to change. Send it to the game as often as you want. When you're ready, choose `Send for approval…` in the `⋯` menu of the card. It sends `dcheck` after you confirm. The game takes one check at a time.
- A check that waits keeps the text you sent with it. So when you send again, the footer reminds you. The game doesn't always tell you when the immortals decide, so the footer starts with `If your check is still waiting`.
- A werebeast of level 15 and up gets a `Beast` switch beside the title for the beast description.
- To put the card anywhere in the window, drag it by its header. To put it back over the terminal, double click the header or choose `Put the card back` in the `⋯` menu.
- To make the box taller or shorter, drag the grip on the edge of the card. The grip is along the top while the card is over the terminal. It is along the bottom after you move the card. Double click the grip, and the box grows with your text again.
- To make the box taller or wider, drag the grip in its bottom right corner. It works as in any text area. The box never gets narrower than 75 columns. Text past column 75 still shows at any width. Double click the grip, and the box goes back to 80 columns and grows with your text.
- The pin beside `Close` moves the card into a Writing pane in the panel, so you can see the whole terminal. Click the pin again to float the card over the terminal. Vosh remembers where you put the card, the size of the box, and whether you pinned it.

Vosh never writes, rewrites, or suggests a word. On a Mac, the Writing Tools of macOS are off in all Vosh windows. The red underlines come from the spell check of your system. `Check spelling` in the `⋯` menu of the card turns them off.

Your drafts are in writing.toml in your data folder, one for each character on each world. They save as you type. You can close the card at any time, and your draft waits for you. With no connection the card still opens, and `Send to game` waits for a session that plays the character.

When you type `description edit` yourself, the game opens its own editor as usual. A notice then offers `Write this in Vosh?`. `Open in Vosh` leaves the editor of the game with no change and opens the card on your text. `Keep typing` keeps you in the editor of the game, where each line you type goes out as you type it.

The command line then names your text and the line you're on, such as `Description · 4 of 30`. Past thirty, it shows in amber. The tick still marks column 75, and text past it gets a wash. Click the name to choose `Open in the writing card` or `Finish`. `Open in the writing card` opens the card on your text. `Finish` sends `@` and closes the editor of the game.

You can also type `@` on a blank line to finish. To turn the notice off, use `Offer the card when the game's editor opens` in Settings under Command line, then Writing card.

### 2.10 Write in the game

<!-- id: play.write-in-the-game -->

The writing card also writes on the boards of the game. Notes, journal entries, applications, ideas, and bug and typo reports all open in it. So do your history, personality, and purpose.

- Right click the terminal and choose `Write`, then the kind you want. Or find it in the command palette, such as `Write a note…` or `Report a bug…`. The title of the card opens your drafts and every other kind.
- A note has `To` and `Subject` above its text. A journal entry, idea, bug, or typo goes to the immortals, so `To` reads `Immortal`.
- A bug or typo report names the room you stand in. The game records it when you post. So post the report from the place where the bug happened.
- `Write in a language` in the `⋯` menu adds a `Language` row to a note. The game decides whether you know the language well enough.
- The game never rewraps a note, so readers see your lines as you break them. The card keeps them to 75 columns. For a custom race application it keeps them to 70, as help qrace asks.
- The guide of an application reads your subject as the game does. It shows the help for that subject, such as help psi requirements. For a custom race, choose `Custom race application` in the `⋯` menu.
- `Post…` asks first, because you can't change a note after you post it. To skip the question, turn on `Don't ask again` there, or turn off `Ask before you post` in Settings under Command line, then Writing card. The button then reads `Post` and posts at once. A bug or typo report that you started in another room still asks, because the game records the room you stand in now.
- When you post, Vosh sets `To` and `Subject` and sends your text through the editor of the game. Then it reads the text back. It posts only when the game holds the text as you wrote it. When the game says no, its reason prints under the card and your draft stays.
- The game holds one note at a time. When you started a note in the game yourself, Vosh keeps it in your drafts. It asks before it clears it.
- If you're disconnected during a send, the card shows how far it got when you're back. `Post again` starts again from the beginning. When the drop came during the post, Vosh checks the list of the board first. It never posts again on its own.
- Just before it posts, Vosh lists your own notes on that board, so you see the list in the terminal. If your connection drops at that moment, Vosh compares the board with that list. So an older note with the same subject is never taken for the new one.
- Your history, personality, and purpose share one card, with a switch beside its title. `Send to game` saves each one in the game. `Send for review…` in the `⋯` menu sends your history to the immortals, one time. When you send your history again later, the footer reminds you of one thing. A check that still waits reads the history you sent at that time.

You can keep as many notes open as you want, and each one saves as you type. Each post moves to `Sent`. There Vosh keeps your last 20 posts for each character. So you can still read a bug report that the game won't show you again.

For any kind, you can move the card, change the size of its box, and pin it to the panel, as Write your description shows.

When you type `note edit`, `history edit`, or another opener yourself, you get the same `Write this in Vosh?` notice as for your description. When you keep typing in a note, the command line reads like `Note · line 4`, because a note has no line limit.

The card doesn't take tomes, cabal votes, paper, or the description of your pet yet. When you open one of them with `scribe text`, `vote edit`, `write edit`, or `petedit desc`, no notice comes. The command line still marks column 75, and reads like `Tome · line 4` as you type.

### 2.11 Walk to a place

<!-- id: play.walk -->

`#walk` moves you along a string of directions, one step at a time. Vosh waits for the game to show each new room before it sends the next step. So a move that fails stops the walk where you stand.

- Type `#walk 3n2e` to go north three times, then east two times.
- Use `n` `e` `s` `w` `u` and `d`. The game has no diagonal exits, so `ne` walks north, then east.
- To do a direction more than one time, put a count from 1 to 99 before it. You can put spaces between the parts.
- The walk stops when a move fails, when a fight starts, when you are no longer standing, or when you send the game a command. To stop it yourself, press `Esc` or type `#walk stop`.
- During a walk, the command line shows `Walking · 2 steps left` beside the chip of the map. Other `#` commands don't stop the walk.
- An alias or a macro can run `#walk`. So `#alias bank #walk 3n2e` walks you there by name. Commands after `#walk` in the same alias wait until you arrive. If the walk stops early, Vosh drops them.
- To walk to a room on the map, click it. Vosh first shows the steps as a `#walk` string. A new click or `#walk` during a walk takes over when the current step is done.

| You type     | Vosh sends                                                        |
| ------------ | ----------------------------------------------------------------- |
| `#walk 3n2e` | `n n n e e`, each after the room before it shows                  |
| `#walk 2w u` | `w w u`                                                           |
| `#walk ne`   | `n e`                                                             |
| `#walk 3x`   | Nothing. Vosh says it cannot read `x`.                            |
| `#walk`      | Nothing. Vosh says how many steps are left, and the walk goes on. |

## Automation

### 3.1 Create an alias

<!-- id: automate.first-alias -->

An alias expands a short name into one or more commands. Aliases are in Settings under Automation, then Aliases. You can also make them in the command line.

- Open Settings, choose Automation, and choose `Aliases` in the switcher at the top.
- Click `New alias` in the bar at the bottom.
- Type a name in `Name`. An alias name is one word, because the alias matches the first word you type. Vosh removes spaces before and after the name.
- Type the expansion in `Expansion`. `;` splits the expansion into separate commands. `\;` keeps a literal semicolon.
- Click `Save`. The bar shows `Saved`.

When Vosh can't save the list, it tells you why beside `Save`. It puts a red ring on each item to fix and selects the first one. The message goes away when you fix the items.

To make an item like one you have, select it and click `Make a copy` under its card. The copy goes below the original, and Vosh selects it. The copy of an alias gets `-copy` at the end of its name, and the copy of a trigger gets ` copy`. So the copy saves without a clash, even when you change nothing. The copy of a macro has no key, because one key runs one macro. Press a key for it before you save. The copy of an item from a preset is yours, and you can change all of it.

To put an item in your other profiles, select it and click `Copy to other profiles…` under its card, or right click its row. Select the profiles that get a copy, and click `Copy`. The copy goes in the same group, as the card shows it, with the changes you did not save yet. Your own profile does not change until you click `Save` or `Discard`. When a profile has an item with the same name in the same group, Vosh tells you under the name of the profile. Then choose `Keep the one it has` or `Use the copy`. `Keep the one it has` is the default. A macro goes by its key, and a timer with no name goes by its interval and command. A profile that a session plays gets the copy immediately. An item from a preset does not copy, because its preset adds it to each profile that turns it on. In loadout mode all characters share your triggers, aliases, and macros, so only timers copy.

Captures take words from the line you typed. `%1` through `%9` take the first through ninth word after the alias name. `%0` takes all the words after the name. `%1-` takes word one through the end, with the spaces kept. A missing word expands to nothing. `%%` gives a literal percent.

To turn related aliases on and off together, give them the same name in `Group`. The field lists the groups you already have in triggers, aliases, macros, and timers. Choose one, or type a new name. Two groups can each have an alias with the same name, as 3.11 tells you. Then use the switch on the heading of their group, or `#group <name> on|off`. Under `Advanced`, `Run Lua instead` runs a Lua script in place of the expansion. The words you typed are in its captures table.

Triggers, Aliases, Macros, and Timers each list your items under a heading for each group. Presets lists them under a heading for each category. The items with no group are at the top, under no heading. Click a heading to fold its group, and click it again to open it. The chevron points down while the group is open. A folded heading shows how many items it holds.

When a heading has the focus, `ArrowLeft` folds it and `ArrowRight` opens it. `ArrowUp` and `ArrowDown` move through the headings and items as one list. Each list remembers the groups you fold. When you type in the filter, every folded group with a match opens until you clear the filter. When you choose an item from the matches, its group stays open.

The switch after a group heading turns the whole group on and off at once, the same as `#group`. Each item keeps its own `Enabled`. A group is on or off for its whole profile. So the switch and `#group` reach every session that plays the profile. The switch acts at once, with no `Save`. A group that you just named gets its switch after you save it.

`Tab` from a heading goes to its switch, and `Space` turns the switch on or off. A timer also takes a `Group`. A timer in a group that is off waits. When the group comes back on, the timer starts a full interval.

In loadout mode, the loadouts decide each group of triggers, aliases, and macros. This is true while an active loadout lists groups, or while you keep the catalog dormant. The switch still turns such a group on or off, and so does `#group`. A note under the heading names the loadouts that decide the group, or says every loadout is off. After you turn the group on or off yourself, the note tells you more. The loadouts set it back when you next launch Vosh, change profiles, or save Loadouts.

A new group that no active loadout lists goes off when you next launch Vosh, change profiles, or save Loadouts. A note under its heading tells you so before you save. To keep the group on, add it to a loadout. Vosh doesn't add it for you, because the group can be for a different character.

Example. An alias named `kk` with the expansion `kick %1; backstab %1` changes `kk dragon` into `kick dragon` and then `backstab dragon`.

You can also make aliases in the command line. `#alias gc get all corpse` sets one and echoes `[alias gc set]`. `#aliases` lists every alias, and `#unalias gc` removes one. When two groups have an alias with that name, add the group, as in `#unalias ds Tolliver`. When you set an alias again with `#alias`, `#endrec`, or `mud.alias` in Lua, Vosh changes the alias with that name that runs when you type it. It stays in its group. A new alias goes in no group.

### 3.2 Create a trigger

<!-- id: automate.first-trigger -->

A trigger watches the lines that come in and runs actions when a pattern matches. Triggers are in Settings under Automation, then Triggers. A trigger has one visual and any number of effects.

- Open Settings and choose Automation, then Triggers.
- Click `New trigger`.
- Type a name and a pattern, and choose how the pattern matches. A name can have spaces in it. Vosh removes spaces before and after the name. `Text` matches a line that is exactly the pattern. `Starts with` matches any line that starts with the pattern. `Regex` reads the pattern as a regular expression.
- To add another pattern in the same mode, open `Advanced` and click `Add pattern` in More patterns. The trigger fires when any pattern that is on matches.
- Leave `Priority` under `Advanced` at `5`, the default for a new trigger. Or make it higher to run before other triggers. Triggers with a higher priority run first. Leave `Match` on `Lines`.
- Choose `Room` in `Match` to match only the armies, things, and people that a room lists after its exits line. The game sends `Room.Chars` and `Room.Items` packets with each look. Vosh counts the lines from them. So a say or an arrival after the look stays a plain line.
- Choose `Your target` in `Match` to match only the line of the one you target with `tar`. This works when a room lists them. Vosh finds that line by the place of your target in the room. That is the place that `tar` marks with `>`. So `tar 3` finds the third person even when their line gives the name in another way. When more than one person in the room fits what you gave `tar`, the first of them is your target. So one line matches.
- Choose `Your target’s name` in `Match` to match each line that has what you gave `tar` in it. When your target is a nymph, a line from a scan, a line of a fight, and a line about a second nymph in the room all count. The line must also fit the pattern, so use `^.+$` for every line. A `Highlight` colors the name and not the pattern. Vosh ignores case and finds the name only at the start of a word, so `nymph` finds `nymphs` and `orc` does not find `sorcerer`. A name shorter than three letters matches nothing.
- Choose a `Style`. The choices are `None`, `Highlight`, `Wash`, `Replace`, and `Hide`.
- To see which trigger matched a line, choose a color in `Line mark`. Vosh then draws a thin bar to the left of each line that the trigger matches. Move the pointer onto the bar to see the name of the trigger and its group. Choose `Your own` to give a hex color, such as `#e0a0ff`. The bar is not in your log or in the text that you copy. When two triggers with a mark match one line, the bar comes from the trigger that runs first.
- Put a command in `Then send`. `Send to pane` and `Lua script` are under `Advanced`. Send and replace templates get capture groups with `$1` through `$9` or `${name}`. `;` splits a send into separate commands. A send also puts in the values of your variables, such as `$target`, when the trigger runs. When a group and a variable have the same name, Vosh uses the group. Vosh puts in your variables before it puts in the text that the pattern captures. So text from the game never becomes the value of a variable.
- To color only a part of a line, use `Replace`. A replace changes only the part of the line that the pattern matches. Put a color token before the text and `{reset}` after it. A token is one of the sixteen color names, such as `{red}` or `{bright_yellow}`, or `{bold}`, `{underline}`, or a color of your own. Give your own color as a hex code, such as `{#ff8800}` or the short `{#f80}`, or as a number from the 256 colors, such as `{fg:244}`. For a background, use `{bg#102030}` or `{bg:17}`. Example. The pattern `flies (\w+)` with `flies {red}$1{reset}` in `Replace with` shows only the direction in red.
- To make the trigger get your attention when it matches, click `Banner`, `Sound`, or `Bounce` in `Alert`. Each one turns on and off by itself. `Banner` posts a system banner. `Sound` plays a chime. `Bounce` bounces the Dock icon.
- On Windows `Bounce` reads `Flash` and flashes the taskbar. On Linux it reads `Mark` and marks the window as needing you. At first an alert rings only while you aren't looking at its session.
- To tune the alert, open `Advanced` and use the four rows at the end of the card. `Sound` chooses `Chime`, `Bell`, `Knock`, or `Low`. The play button beside it plays the tone it shows. `Bounce` chooses `Once` or `Until you return`. It reads `Flash` on Windows and `Mark` on Linux.
- `Banner shows` starts on `Title only`. `Title and words` adds what was said. `Only while you are not looking at its session` starts on, so the alert rings only while you look somewhere else. Turn it off, and it also rings while you watch. A choice in `Sound` or `Bounce` turns that part on.
- For a tell, your name, a fight, low health, or the connection, use an alert preset instead. Get alerts at 3.9 shows how.
- Click `Save`. Vosh shows `Saved` in the bar at the bottom.

When Vosh can't save the list, it tells you why beside `Save`. It puts a red ring on each trigger to fix and selects the first one. The message goes away when you fix the triggers.

To turn related triggers on and off together, give them the same name in `Group`. The field lists your groups, as for aliases. Two groups can each have a trigger with the same name. When both groups are on, both triggers run, as 3.11 tells you. One group can have only one trigger with a given name.

`Text` and `Starts with` ignore spaces at the start of the line. `Text` also ignores them at the end. So a line you copy from a look matches with or without the five spaces before it. Neither mode needs escapes, and neither fills `$1`. A `Regex` pattern needs escapes for literal punctuation. Its groups fill `$1` and on.

To match the value of a variable, put `$name` in the pattern, as in `$leader leaves north.` Vosh uses the value that the variable has when each line comes in. When you change the variable, the trigger uses the new value. You do not edit the trigger. A list matches each of its items, so `$foes arrives.` matches each name in `#list foes`. `$foes[1]` matches only the first item. In all three modes, a value matches as plain text, so a dot in a value matches only a dot. When the variable is not set or is empty, the pattern matches nothing. A list with no items also matches nothing. In `Regex`, a `$` before a letter, `_`, or `{` starts the name of a variable, and a different `$` is the end of the line. To match a `$` sign, type `\$` in `Regex` or `$$` in `Text` and `Starts with`.

A new trigger starts in `Text`, and older triggers read as `Regex`. The mode covers every pattern of the trigger. In `Edit all as JSON…` a `Text` or `Starts with` row reads `text`. So if you change only its `pattern`, there or by hand in the file, nothing changes.

Example. To match the line `You feel better.`, type `You feel better.` in `Text`, `You feel better` in `Starts with`, or `You feel better\.$` in `Regex`. Choose `Regex` for the pattern `(\w+) is DEAD!`. Then a send of `get all corpse` loots each kill when the death line comes in.

A preset adds its triggers under `From presets`. You edit a preset trigger as you edit your own, every row but `Name`. Vosh finds the trigger in its preset by that name. The note at the top names the preset. Click its name to open its card in Presets.

Each row you changed says `Changed` and shows what the preset has. `Advanced` counts the rows under it that you changed. A pencil marks the trigger in the list. Vosh keeps only the rows you change, so a fix that Vosh ships for the preset still reaches the other rows. Highlight lines at 3.3 tells more.

A preset trigger has no `Delete`. To stop it, turn off `Enabled`. `Reset to preset` under the card puts back the rows of that trigger. Like every change, it waits for `Save`. A trigger of your own can't have the name of a preset trigger, whether that preset is on or off. `Edit all as JSON…` lists only your own triggers.

You can also make triggers in the command line. `#trigger name {pattern} send command` makes one with a `Regex` pattern at priority 0 on the `line` target. `#triggers` lists all of them by priority, with the group after the name. `#untrigger name` removes one. When two groups have a trigger with that name, add the group, as in `#untrigger greet Maren`. Vosh refuses a regex that isn't valid and names the broken pattern.

### 3.3 Highlight lines

<!-- id: automate.highlight-lines -->

A highlight trigger changes the style of every line that matches a pattern. Make one in the command line with `#trigger`, or in Settings under Automation, then Triggers.

To color a word or a phrase quickly, use `#highlight`.

- Type `#highlight <color> <words>`, such as `#highlight red Orla`. Each line that has the words shows them in that color. `#high` is the short form.
- Type no color, as in `#highlight Orla`, and the words show in bright yellow.
- To list the words you highlight, type `#highlights`. To stop, type `#unhighlight <words>`, or `#unhigh`.

The words are text and not a pattern. Vosh finds them only in the case you type and only as whole words. So `Orla` does not match `orla` or `Orlando`. In the command, the colors and styles come before the words. The last word that you type is always one of the words, so `#highlight red` shows the word red in bright yellow. Vosh keeps each highlight as a trigger in the `Highlights` group, with the words as its name. So you can edit it in Settings, and `#group Highlights off` turns them all off.

To hide a line, use `#gag`.

- Type `#gag <words>`, such as `#gag You are hungry`. Vosh hides each line that has the words.
- To list the words you hide lines by, type `#gags`. To show the lines again, type `#ungag <words>`.

The words of a gag match as the words of a highlight match. Vosh keeps each gag as a trigger in the `Gags` group, with the words as its name. So `#group Gags off` shows all the lines again. To hide a line from Lua, or to show other text in its place, use `mud.gag` or `mud.replace` in a trigger. Script Vosh with Lua at 3.8 shows how.

For a pattern, a wash on the full line, or more control, make the trigger yourself.

- Type `#trigger <name> {pattern} highlight <color> [styles]`. Every line that matches the pattern shows in that color and style.
- To tint the whole line and not only the text, add `wash` to the list of styles.
- To check the pattern and the action, type `#triggers`. A new trigger with the name of an existing trigger replaces it, and stays in its group. When two groups have a trigger with that name, it replaces the trigger in the group that is first in the list. A new trigger goes in no group.

A plain highlight changes the style of the matched words. The rest of the line keeps the colors that the game sent. A wash marks the whole line. The text of the line takes the highlight color. A dim field in that color fills the row from edge to edge. The field follows the palette of your theme, so a washed line goes well with the colors around it.

Colors take the sixteen ANSI names. They are `black`, `red`, `green`, `yellow`, `blue`, `magenta`, `cyan`, and `white`, plus a `bright_` variant of each. `purple` gives magenta and `gray` gives `bright_black`. You can use `bold`, `underline`, and `inverse` together. Add `bg:<color>` for a background.

A color can also be a color of your own, written `#rrggbb`, such as `#ff8800`. It is the same on every theme. A wash takes only the sixteen names. In Settings, `Text color` and `Background` show a color of your own, and you set one with `#highlight`, with `#trigger`, or in `Edit all as JSON…` as `fg_hex` and `bg_hex`.

Example. `#trigger tell-glow {tells you} highlight bright_yellow bold` shows every tell in bright yellow and bold. `#trigger tell-glow {tells you} highlight bright_yellow wash` replaces it with a wash on the full line.

The Triggers editor in Settings under Automation has the same options. Choose `Highlight` or `Wash` in `Style`. Then open `Advanced` to set `Text color` and `Background`, with `Bold`, `Underline`, and `Inverse` beside them.

Settings under Automation, then Presets, holds colors for the lines the game prints. Each card shows a sample under `Looks like`. Vosh draws it in your theme, as the terminal draws it. While a preset for the game you connect to is off, it has a ring in the accent color. Its card names the game under `Suggested`. Turn a preset on or off and click `Save`.

A preset that colors lines shows a swatch under `Colors` for each color it uses. Each swatch has the name of what it marks, such as `The line` or `The damage verb`. A swatch colors every trigger of the preset that uses its color. Most swatches take any color. While you leave one empty, it shows the color of the preset, such as `Theme red`. A swatch with a color in a highlight takes one of the sixteen colors of your theme.

`Looks like` draws the sample again in your colors. A swatch you changed says `Back to` and shows the color of the preset under it. Click there to put that color back.

A preset you changed has a pencil beside its dot in the list. Its card ends with `Your changes`. This names each color and trigger you changed, or counts them when there are more than two. Click a trigger there to open it in Triggers. `Reset to preset` under the card takes back every color and trigger you changed in that preset. A swatch and a reset wait for `Save`, and `Discard` brings your changes back.

When you turn a preset off, your changes wait for it. So it comes back on in your colors. `Reset to preset` works while the preset is off. A description keeps the words of the preset. So a description that names a color still names the color that the preset ships.

Vosh keeps only what you change. It puts your changes over the preset each time a profile opens. So a fix that Vosh ships later still reaches the parts you didn't change. When a fix changes a row you changed, your change stays. The trigger card says that a fix changed a row you edited. The row shows what the preset now has, with `Take the fix` and `Keep mine` under it.

A swatch with a color that a fix changed has a warning ring with the same two choices. Your choice waits for `Save`. A change that the fix now matches goes away on its own. At the launch that finds a fix, a notice in the corner says `A preset fix changed a row you edited` and names the trigger. `Show` opens it in Settings. `Close` hides the notice and keeps the marks.

When a fix removes a trigger you changed, the notice says `A preset fix removed a trigger you edited`. Vosh tells you about each fix one time.

The `Room, time, and weather colors` preset colors a room look, the clock, and the weather. The exits line turns green. The armies, things, and people that the room lists turn yellow. The day and night messages turn blue, and the WiZNET tag turns bold magenta. The one you target with `tar` turns bright red when the room lists them, so your target is easy to see in the room. What you gave `tar` also turns bright red in each other line that has it, such as a line of a scan. There Vosh colors only the name.

That red is the `room.target` trigger, and the red on the name in other lines is the `target.name` trigger. To keep your target yellow, turn off `Enabled` for each of them in Triggers. Or choose another color for `Your target` on the card of the preset. Each of these colors is a terminal color from your theme, so the colors change when you change the theme.

A change in the weather turns pale blue, such as `It starts to rain.` or `A thick fog forms.` When the game tells you what a blizzard, sandstorm, ice, mud, or fog does to you, that line also turns pale blue. That blue is `#8fa7d9`. It is a color of its own, separate from the blue and cyan of your theme. It is readable on every built in dark theme. On a light theme, `Make highlight colors easy to read` under Accessibility makes it darker until it is readable.

The exits, room, and target colors fill only the text that the game left with no color. So an aura, a red `[AFK]`, and the red `+` of a trap you see keep their own colors. The magenta covers only the WiZNET tag, so the message after it also keeps its colors. A say or a tell that quotes the same words stays as it was.

Vosh turns the preset on for every profile, one time, unless you had turned every preset off. A new install starts with every preset off. Turn it on or off in Settings under Automation, then Presets.

### 3.4 Route lines to a pane

<!-- id: automate.route-chat -->

A route effect sends matching lines to a named pane. Add one to a trigger in Settings under Automation, then Triggers.

- Open Settings, choose Automation, then Triggers, and click `New trigger`.
- Type a name.
- Type a pattern. To add another pattern, open `Advanced` and click `Add pattern` in More patterns. The trigger fires when any pattern that is on matches.
- Under `Advanced`, type the name of the pane in `Send to pane`, such as `chat`.
- Click `Save`.

Route is an effect, so you can use it with anything else on the trigger. Use it with the `Highlight` style to color the line. Or put a command in `Then send` beside it.

Matching lines go to the Chat pane, tagged with the pane name you gave. To show the Chat pane, use arrange mode or `Show chat` in the View menu. To read only those lines, choose that name in the channel select of the pane.

Example. A trigger named `chat-feed` with the patterns `tells you '` and `gossips '` and a route to `chat` collects tells and gossip in the chat pane.

In the command line, type `#trigger chat-feed {tells you '} route chat`. This makes a trigger with a single pattern. So make feeds with more than one pattern in Settings under Automation.

### 3.5 Set and use variables

<!-- id: automate.variables -->

A variable stores a value that you use in commands as `$name`. Set variables in the command line with `#var`. Vosh expands them in the lines you type, before the lines go out.

- To set a variable, type `#var <name> <value>`. Vosh echoes `[var <name> set]`.
- To use it in any command, type `$name`. The line expands before it goes out, so the server gets the value.
- To check a value, type `#var <name>`. To list all variables, type `#vars`. To remove one, type `#unvar <name>`.

`$name` works when the name ends at a space or at punctuation. When letters come right after the name, put it in braces, as `${name}`. `$$` sends a literal dollar sign. Unknown names go out as they are, so `$100` gets to the server as you typed it.

Vosh expands variables in the line you type, before it expands aliases. It doesn't expand variables in the output of an alias again. So put variables in the line you type, or get their values in a Lua script body.

`#var` writes in session scope. Session scope clears when the next connection opens, so a session value never lasts longer than its connection. Profile variables stay across restarts in your profile TOML under `profile_vars`. A session value hides a profile value with the same name. Each session keeps its own session variables, and the sessions on one profile share its profile variables. `#unvar` removes the name from both scopes, so the profile value goes away for every session on the profile.

Vosh also fills session variables on its own. GMCP sets `hp`, `maxhp`, `char_name`, `room_name`, `target_name`, and more. When you set a target with `tar`, Vosh also puts it in `$target`.

A trigger can use your variables. It puts their values in its send when it runs, and it can match the value of a variable in its pattern. Create a trigger at 3.2 tells you how.

Example. `#var potion yellow` and then `quaff $potion` sends `quaff yellow` to the server. When a target is set, `cast dispel $target` aims at your current target.

A list keeps items in order under one name. Make and change lists in the command line with `#list`.

- To add items, type `#list <name> add <items>`. Put braces around an item with spaces, as in `#list foes add Orla {the guard}`.
- To put an item at a place, type `#list foes insert 1 Maren`. To remove the item at a place, type `#list foes delete 2`. To change it, type `#list foes set 2 Tolliver`.
- `#list foes find Orla` tells you where the item is. `#list foes sort` sorts the items, and `#list foes clear` empties the list.
- To see a list, type `#list foes`. To see every list, type `#lists`. To remove a list, type `#unvar foes`.
- Use an item in a command as `$foes[1]`. `$foes[-1]` is the last item, and `$foes[#]` is the number of items. A place past the end is empty.

A new list has session scope, as `#var` does. To keep it after the connection ends, type `#list foes keep`, and the profile file keeps it. A list holds 500 items at most. A name is a variable or a list, but not both. So `#list` refuses a name that a variable has, and `#var` refuses a name that a list has. When a Lua script sets one in the session and the profile has the other, the name in the session hides the name in the profile.

Example. `#list foes add Orla Maren`, and then `kill $foes[1]` sends `kill Orla` to the server.

### 3.6 Bind keys to macros

<!-- id: automate.macros -->

A macro binds a key to a command. It fires while the command line has the focus. Macros are in Settings under Automation, then Macros.

- Open Settings, choose Automation, and choose `Macros` in the switcher at the top.
- Click `New macro` in the bar at the bottom.
- Click the `Key` field. It reads `Press a key` until you press one.
- Press the key you want. The field records its canonical name. It takes function keys, combinations with modifiers such as `Ctrl+N`, numpad keys such as `Numpad7`, and plain printable keys.
- Type the command in `Command`. `;` chains more than one command.
- To turn the macro on and off with others, put a name in `Group`. Then click `Save`.

A macro fires only while the command line has the focus. On macOS the `Cmd` shortcuts belong to Vosh, and `Ctrl` belongs to your macros.

To show what each press sent, turn on `Show the commands your macros send` in Settings under Sent commands, then What shows. `#group <name> on|off` turns a whole group of macros on and off from the command line. It also turns the alias, trigger, and timer groups with the same name on and off.

To walk with the numpad, turn on `Numpad movement` in Settings under Automation, then Presets. It adds six macros under `From presets` in Macros. There you can change only their group. `Numpad8` sends `n`, `Numpad6` sends `e`, `Numpad2` sends `s`, `Numpad4` sends `w`, `Numpad9` sends `u`, and `Numpad3` sends `d`. The game has six directions, so `Numpad7`, `Numpad1`, and `Numpad5` stay free. Vosh reads the key itself, so NumLock has no effect and the digit row still types.

When one of your macros uses a key, the key stays yours, and the macro of the preset on it waits. Both macros tell you so in Macros, where a ring marks yours. The card of the preset marks the key. The direction gets the key after you move or delete your macro.

In loadout mode, a macro of yours in a group that your character keeps off leaves the key to the preset. So a character whose `Numpad3` went down still goes down after another character brought its own `Numpad3` to the shared catalog. When you turn the preset off, Vosh removes its six macros and none of yours.

Example. Bind `F1` to `stand; flee`. When you press `F1` in the command line, Vosh sends both commands.

`#record` does something different. It records the commands you type in its session and saves them as an alias. You use the alias by its name, not by a key. The alias goes into the profile, so every session on the profile has it. Use Automation, then Macros when you want a key. Use `#record` when you want a word.

### 3.7 Use slash commands

<!-- id: automate.slash-commands -->

Slash commands control Vosh from the command line, without Settings. Vosh handles every line that starts with `#` itself, and the line never goes to the MUD. Vosh answers a command on a dim line in brackets, such as `[alias gc set]`. So you can tell its answer from a line of the game. A list shows in a card.

- Type `#help` at any time for the full list. Type `#help <command>`, such as `#help trigger`, to see what one command does, with an example. Type `#help <words>` with other words to open Help on those words.
- Manage aliases with `#alias <name> <expansion>`, `#unalias <name> [group]`, and `#aliases`.
- Manage variables with `#var <name> [value]`, `#unvar <name>`, and `#vars`. Manage lists with `#list <name> ...` and `#lists`.
- Manage triggers with `#trigger <name> {pattern} <action>`, `#untrigger <name> [group]`, and `#triggers`.
- To tell Vosh how to read your prompt, use `#prompt game {setting}` and `#prompt fight {setting}`, with the codes you type in the game. Or use `#prompt {regex}`, where each named group such as `(?<hp>\d+)` is a value. `#prompt` alone tells you how Vosh reads your prompt. `#unprompt` stops it.
- To turn the drawing of your design on or off, use `#prompt draw on|off`. With drawing off, you see the prompt of the game, and your design stays. With no design of your own, Vosh draws your prompt as the game does. It follows each change you make to the prompt in the game.
- To choose where your prompt shows, use `#prompt show text|lifted|pinned`.
- To use the default prompt design of Vosh, use `#prompt default`. It replaces the design in this profile. Vosh keeps your design as an earlier design.
- Turn whole groups on and off with `#group <name> on|off`, and see them with `#groups`.
- Tune the tick with `#tick`, `#tick interval <secs>`, `#tick warn at <secs>`, and the other commands that `#help` lists.
- To check how long the game takes to answer, use `#lag`. It also lists each stall since you connected.
- To run a command more than one time, use `#loop <count> <command>`, or `#<count> <command>` such as `#5 kick`. Put braces around two or more commands, such as `#loop 3 {kick;look}`.
- Record a sequence of commands with `#record <name>`. Finish with `#endrec`, or stop with `#record cancel`.
- Set quick keys with `#qkey <name> <verb>`, and list them with `#qkeys`.
- Control Lua with `#script load <name>`, `#script reload`, `#scripts`, and `#lua <code>`.
- Make and use snapshots with `#profile save`, `#profile load`, and `#profile reset`.
- Import TinTin++ files with `#import-tintin <path>`.
- To remove old passwords from your session log, use `#logs forget-passwords`, then `#logs forget-passwords now`.
- Work with targets with `#target <args>`. Or use `tar`, `tarn`, `tarp`, and `tarclear` with no `#`.
- On macOS, change the renderer with `#nativesurface on|off|default`. The change applies when you restart.

An unknown command echoes a pointer to `#help`. Errors come back in square brackets.

### 3.8 Script Vosh with Lua

<!-- id: automate.lua-scripts -->

Lua scripts run inside Vosh. They add automation through the global `mud` table. Script files are in the `scripts` folder in the app data folder. On macOS that is `~/Library/Application Support/com.aabahran.vosh/scripts/`.

- Save a `.lua` file in the `scripts` folder.
- To load it, type `#script load <name>`. Vosh adds `.lua` to a bare name, so `combat` and `combat.lua` load the same script.
- To see the loaded scripts and the triggers they added, type `#scripts`. Each trigger shows the script that made it.
- After you edit a file, type `#script reload`. Vosh reads every loaded script and plugin from disk again. It runs them in the order they first loaded. An error in one script stops none of the scripts after it.
- Run one line of Lua with `#lua <code>`.

Your editor can show each `mud` function and its arguments as you type. This works in editors that use the Lua language server, such as Visual Studio Code with the Lua extension, or Zed. Each time Vosh starts, it writes the file `vosh.d.lua` in the `types` folder in the app data folder. It also writes a `.luarc.json` file in the `scripts` folder and in the `plugins` folder, when that folder has no `.luarc.json`. Open the `scripts` folder or the `plugins` folder in your editor, and the editor finds the file. When you open the folder of one plugin, add the `types` folder to `Lua.workspace.library` in the settings of your editor. Vosh writes `vosh.d.lua` again when it changes, so do not edit it.

Scripts talk to Vosh through the global `mud` table. `mud.send(text)` goes directly to the server. `mud.input(text)` goes through the input pipeline again. `mud.echo(text)` prints locally. `mud.alias(name, expansion)` and `mud.trigger(name, pattern, callback)` add automation. In the callback, `captures[1]` holds the full match, and `captures[2]` and on hold the groups.

In a trigger, `mud.gag()` hides the line that the trigger matched. `mud.replace(text)` shows the text in place of that line. The text can have the color tokens that `Replace with` takes, such as `{red}` and `{reset}`. The text takes the place of the full line, so the colors that the game sent go away. A line that a trigger or `mud.gag` hides stays hidden. When two triggers replace one line, the last one shows. Both work in a `mud.trigger` callback and in the `Lua script` of a trigger under `Advanced`. Anywhere else they stop with an error, because no line waits for them. Example. `mud.trigger('fly', '^(.+) flies (\\w+)\\.$', function(c) mud.replace(c[2] .. ' flies {red}' .. c[3] .. '{reset}.') end)` shows only the direction in red.

In a trigger, `mud.mark(color)` draws a bar to the left of the line that the trigger matched, as `Line mark` does. Give one of the sixteen color names, such as `'cyan'`, or a hex color, such as `'#e0a0ff'`. A mark from Lua takes the place of the mark of a trigger. Anywhere else it stops with an error, as `mud.gag` does.

In a trigger, `mud.skip_log()` keeps the line that the trigger matched out of your log. The line still shows in the terminal. Use it for lines that you do not want to search or save, such as a line that shows a code. Anywhere else it stops with an error, as `mud.gag` does.

`mud.pause_log()` stops the log of the session. The lines still show, but the log keeps none of them until `mud.resume_log()`. A dim `[log paused]` line and a dim `[log resumed]` line tell you when the log stops and starts again. The pause continues after a reconnect. It stops when you close the session or quit Vosh. If a plugin paused the log and you turned the plugin off, type `#lua mud.resume_log()`.

`mud.var(name)` reads a variable, `mud.set_var(name, value)` sets a session variable, `mud.set_profile_var(name, value)` sets a profile variable, and `mud.unset_var(name)` removes one. `mud.list(name)` gives a copy of a list as a table. `mud.set_list(name, items)` and `mud.set_profile_list(name, items)` put a list in place from a table of text, and `mud.unset_list(name)` removes one.

`mud.on_complete(callback)` adds words to Tab completion. On the first `Tab` of a cycle, Vosh calls each `callback` with the word before the caret and the full line. The callback gives a table of words, or nil. Vosh shows these words before its own words. It skips each word that does not start with the letters you typed. So a callback can give its full list. If the callbacks do not answer in 50 ms, Tab completes without their words. Example. `mud.on_complete(function(word, line) if line:match("^cast ") then return { "armor", "bless", "cure light" } end end)` adds spell names after `cast`.

`mud.play_sound(file, options)` plays a sound file one time. Sounds play over each other. `mud.play_music(file, options)` plays music, and it replaces the music that plays. The music starts again at its end, unless you give `loop = false`. `mud.stop_music()` stops the music. Both take `volume`, from 0 to 1. Vosh plays `.wav`, `.mp3`, `.ogg`, and `.flac` files of 50 MB or less. A plugin plays files from its own folder, such as `mud.play_sound("sounds/rain.ogg")`. All other Lua plays files from the `scripts` folder. A path that goes out of the folder stops with an error. A file that Vosh cannot find shows a red `[lua]` line. When a plugin turns off or loads again, its music stops. To turn the sounds off, or to make them quieter, open Settings, choose Scripts, and use `Play sounds from scripts` and `Volume` under `Sound`.

`mud.on_gmcp(package, callback)` gives you server data as a table. `mud.timer(secs, callback)` schedules work that you can cancel with `mud.cancel_timer`. A plugin can draw a pane of its own with `mud.pane`, as Make a pane, gauges, and buttons with Lua at 3.10 shows.

`mud.alert(title, options)` posts a banner with the title while you aren't looking at the session that runs the Lua. These are the `options`.

- `sound = 'chime'`, `'bell'`, `'knock'`, or `'low'` plays that tone.
- `attention = 'once'` bounces the Dock one time, and `'until'` bounces it until you come back. On Windows it flashes the taskbar.
- `background = false` also rings while you look.
- `words = true` with a `text` adds a line under the title.

One title from one script rings at most one time in 10 seconds. On macOS, when you turn a plugin off, Vosh removes the banners it posted. macOS shows a banner only after you let Vosh post banners. Vosh asks for this the first time you turn on a `Banner` in Settings, as Get alerts at 3.9 shows. Banners also need a signed Vosh. So a dev build that you run from the source shows none.

Each script and each plugin owns the triggers, GMCP handlers, and timers it adds. This includes those that its callbacks add later. When you load it again with `#script reload` or `#script load`, Vosh removes all of them, if the script runs with no error. So nothing doubles, and a trigger you deleted from the file goes away. A load with an error keeps what the script had. Variables it set and groups it turned on or off stay.

Two scripts can each have a trigger with the same name. A trigger that Lua makes with `mud.trigger` is in no group, and your trigger list doesn't show it. Your groups and `#group` don't turn it on or off. A new `mud.on_gmcp` handler runs at once on the last packet of its package. So it sees your `Char.Status` and doesn't wait for your next login. A new `Comm.Channel` handler waits for the next message instead. This is because each chat packet is one message and not a state.

A script you load with `#script load` stays loaded until you close the session or quit Vosh. Only that session runs it. For a script that loads automatically, make a plugin. To see your plugins, open Settings and choose Scripts.

`New plugin` asks for a name of letters, digits, and underscores. It makes a folder with that name in `plugins` in the app data folder, with a `manifest.toml` and a `main.lua`. It turns the plugin on for the profile of the session in front and opens the page of the plugin.

The switch on each row turns a plugin on or off for that profile. The plugin starts or stops at once in each session that plays the profile. A plugin that Vosh stopped reads `Stopped` there. A plugin folder that you named by hand with other characters, such as `weather-pane`, still loads and shows there. Its row asks you to rename the folder. Until you do, its switch can only turn it off, and its page doesn't open.

Every plugin that a profile turns on loads in each session that plays the profile, when the session opens it. When you change profiles, the plugins of the next profile turn on and the others turn off. A plugin that both profiles list keeps running. A switch in one session changes the plugins of that session only.

To open the page of a plugin, click the plugin under Scripts. The editor holds the file that the plugin runs first. `Manifest` holds its version, its author, its description, and `Runs first`, the file it loads first. `Save and reload` writes both to the plugin folder. It loads the plugin again at once in every session whose profile turns it on. `Discard` puts back what you saved last.

Vosh asks before you leave the page or close Settings with changes you haven't saved. `Show in Finder` under `Manifest` opens the plugin folder. It reads `Show in Explorer` on Windows and `Show the folder` on Linux.

Each plugin row has a menu of its own. `Reload` reads the plugin from its folder again. It loads the plugin in every session whose profile turns it on. So edits you make in another editor take effect. It also ends a stop.

`Show in Finder` opens its folder. `Export to Downloads` saves the plugin as a `.zip` in your Downloads folder, so you can share it. The line under the list names the file. `Delete…` asks first. Then it deletes the plugin folder and turns the plugin off in every profile.

`Install…` takes a `.zip` that a friend shared. You can also drop a plugin folder or a `.zip` on the Scripts list. Vosh names the plugin, its version, and its author, and asks one time before it installs. A plugin can send commands to the game and read everything the game sends. So install plugins only from people you trust.

A new install of a plugin starts off for every profile. When you install over a plugin with the same name, it replaces that plugin and turns it off everywhere. So new code never runs until you turn it on. Vosh refuses a plugin with no `manifest.toml`, a plugin with a file outside its own folder, and a plugin over 5 MB or 200 files. It tells you why above the page.

Each plugin runs in its own environment. Its globals and its `mud` table are its own, so two plugins never overwrite each other. A plugin can read the standard libraries, such as `string`, `table`, `json`, and `regex`, but it can't change them. It starts from new globals each time it loads. A line that it gives to `mud.input` runs no `#` command except `#echo`.

An alias that a plugin makes lasts while the plugin runs, and Vosh never saves it. It works only in the session whose plugin made it. It replaces your own aliases with that name, in every group, until the plugin turns off. When you turn a plugin off, Vosh removes its aliases and all else it added.

Your `#lua` lines, the Lua in your triggers and aliases, and scripts from `#script load` share one set of globals in each session. An alias that they make is one you keep, and every session on the profile runs it. They get to the globals of a plugin through `plugins.<name>`. This is a view that you can read but not change. An example is `plugins.helpers.rescue("Orla")`, which calls a function that the plugin helpers defines.

Every Lua error and every `print` shows in the terminal of its session after a gray `[lua]` tag. An error names its place, such as `combat.lua:3:` for line 3 of `combat.lua`, and shows in red. What a plugin prints as it loads in a session shows after you connect or type a line there.

The Console under Scripts in Settings shows the same lines for the session in front, each with its time. It runs the Lua you type in its field in that session, as `#lua` does. `Clear` empties the Console and doesn't change the terminal.

The page of a plugin shows the lines of that plugin under `Output`. Its field runs Lua inside the plugin, where it sees the globals of the plugin and its own `mud` table. The editor tints the line that the newest error or stop names, when it came after the plugin last loaded. Point at it to see the error.

Two tables help with text and data. `json` reads and writes JSON. `regex` matches text with the same regex syntax as triggers. Positions count bytes from 1, as `string.find` does.

| Call                                 | What it does                                                                                                                                                                                                                                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `json.encode(value)`                 | Gives the JSON text for a value. A table with the keys 1 to n becomes an array, and any other table becomes an object.                                                                                                                                                                                    |
| `json.decode(text)`                  | Gives the value that the JSON text holds.                                                                                                                                                                                                                                                                 |
| `json.null`                          | Stands for a JSON null, both ways. So an array with a null keeps its length. No script can change it.                                                                                                                                                                                                     |
| `json.array(t)`                      | Marks a table as an array, so an empty one encodes as `[]`. An array from `json.decode` has the mark already.                                                                                                                                                                                             |
| `regex.match(text, pattern, init)`   | Gives each group of the first match, or the whole match when the pattern has no groups. Gives nil when nothing matches.                                                                                                                                                                                   |
| `regex.find(text, pattern, init)`    | Gives where the first match starts and ends, then its groups.                                                                                                                                                                                                                                             |
| `regex.gmatch(text, pattern)`        | Gives each match in turn, for a `for` loop.                                                                                                                                                                                                                                                               |
| `regex.gsub(text, pattern, repl, n)` | Replaces each match, or the first `n`, and gives the new text and the count. `repl` is text where `$1` or `${1}` names a group and `$$` is a dollar sign, or a function that gets the groups. Use `${1}` when a letter or digit comes next, as in `${1}hp`. When the function gives nil, the match stays. |
| `regex.split(text, pattern)`         | Gives a table of the pieces between the matches.                                                                                                                                                                                                                                                          |

Example. `regex.match("hp 120/300", [[(\d+)/(\d+)]])` gives `120` and `300`. `json.encode({hp = 120})` gives `{"hp":120}`.

A regex search can't backtrack without end, because its time grows only with the text and the pattern. One call searches 256 KB of text at most, with a pattern of 4 KB at most, and Vosh checks the time after each match. JSON text is 1 MB at most each way. A table that holds itself, a function, a number that isn't finite, or two keys that read the same, such as `1` and `"1"`, is an error.

Lua runs between the lines the game sends, so Vosh keeps each call short. It stops a call that runs longer than 100 ms. It also stops a call that uses 32 MB more than it started with, or that takes your scripts past 128 MB in total. `pcall` can't catch the stop. The time limit also works inside string patterns and the `table` functions. So a pattern that backtracks over a long line stops like a loop.

A stopped call sends nothing that it queued, and a red `[lua]` line tells you what Vosh stopped. A plugin then stays off until you save it under Scripts in Settings or restart Vosh. A script from `#script load` stays off until `#script reload`. A trigger or alias whose Lua ran too long stays off until you save it or restart Vosh.

Each one stays off only in the session where Vosh stopped it. Every other session on the profile keeps running it. The page of a plugin that Vosh stopped tells why above its editor.

Each plugin and each script from `#script load` also gets 100 ms in total for each of these. That is one game line, one packet, the last packets that its new handlers get, or one round of timers that are due together. When it has used them, Vosh skips the rest of its triggers and handlers for that line or packet. It holds the rest of its timers for a quarter second. A red `[lua]` line tells you so.

One call can queue up to 100 actions, such as sends and echoes. Vosh drops the rest and shows a line that tells you so. A line to send holds 1 KB at most, and an echo holds 64 KB. One call holds 256 KB of text in total. For one game line, packet, timer, or line you type, Vosh runs 100 `mud.input` lines at most. This includes the lines that their own Lua asks for.

The sandbox removes access to files, processes, and the environment. `require`, `io`, `os.execute`, `os.getenv`, and `os.setlocale` aren't there. Vosh refuses a `__gc` method, because it runs where Vosh can't stop it.

`#script load` reads only from the `scripts` folder. `mud.input` can't run `#script load`, `#script reload`, `#import-tintin`, or `#profile`. These run only when you type them. `mud.input` also can't set a quick key or the tick command to a `#` command.

Example. `#script load combat` loads `combat.lua` from the scripts folder. `#lua mud.echo("hello")` prints a line locally.

### 3.9 Get alerts

<!-- id: automate.alerts -->

Alert presets get your attention when the game needs you. They work while you play another session or work in another app. They are in Settings under Automation, then Presets, under `Alerts`.

- `Tells you get` rings when someone sends you a tell. The banner reads `Tell from` and their name.
- `Your name` rings when a line from the game names you, as a whole word with its capital letter. It waits until the game tells Vosh who you are after you log in. Lines that start with `You` don't ring.
- `Being attacked` rings when someone starts a fight with you. It doesn't ring when a groupmate other than you tanks the fight. It also doesn't ring when you sent a command in the 2 seconds before, because then you most likely started the fight.
- `Low health` rings when your health falls under 20 percent. It rings again only after your health goes back up to 25 percent and falls again. It never rings while the game hides your vitals.
- `Connection` rings when your connection to the game drops while you play, when a reconnect gets to the login, and when Vosh stops trying.

All five start off. To turn one on, use its switch and click `Save`. Each one starts with `Banner` on in its `Alert` row. You turn `Sound` and `Bounce` on and off as on a trigger. The rows for the parts that are on show under it.

`Banner shows` is there only for Tells you get and Your name. There, `Title and words` adds what was said or the line that named you.

`Only while you are not looking at its session` starts on. So a preset rings only while you look at another session or another app. Turn it off, and it also rings while you watch. A preset with an `Alert` row that you changed has a pencil in the list. `Reset to preset` on its card puts the row back as the preset ships.

While Vosh is in front and you look at another session, an alert from a session behind shows a notice at the bottom right. An example is `Tell from Maren` with `to Tolliver` beside it. Click `Show` to go to that session. `Close` removes the notice. The count stays on the row of that session in the sidebar until you look there.

The first time you turn on a `Banner`, on a preset or on a trigger, Vosh asks before macOS does. Click `Continue`, and macOS asks if Vosh can post banners. `Not now` keeps `Banner` on, and Vosh doesn't ask again until you close Settings.

If banners from Vosh are off in System Settings, `Banner` has a warning ring on every `Alert` row. Each alert preset also tells you so at the top of its card. `Sound` and `Bounce` still work.

`Open notification settings` takes you to the page where you turn banners back on. The ring goes away when you come back to Settings. On Windows the note names Windows Settings and `Flash`. A dev build that you run from the source shows no banners, so it asks nothing and shows no ring.

Each preset rings at most one time in 10 seconds, so a burst rings one time. Tells you get counts each sender separately. So three tells from Tolliver ring one time, and a tell from Maren still rings. Connection counts the drop, the login, and the stop separately, so each one rings.

To ring on a line that you choose, use a trigger. Turn on a part in its `Alert` row, as Create a trigger at 3.2 shows.

### 3.10 Make a pane, gauges, and buttons with Lua

<!-- id: automate.lua-panes -->

A plugin can draw its own pane. You send Vosh rows, gauges, and lines, and Vosh draws them in the style of the pane. Every value shows as plain text.

```lua
-- weather_pane/main.lua
local pane = mud.pane("weather", "Weather")
local weather, state = {}, {}

local function draw()
  pane:meta(weather.region or "")
  pane:set({
    { row = { "Sky", weather.sky } },
    { row = { "Temperature", weather.temp and (weather.temp .. " " .. weather.unit) } },
    { row = { "Position", state.position } },
    { row = { "Language", state.language } },
  })
end

mud.on_gmcp("Room.Weather", function(data) weather = data; draw() end)
mud.on_gmcp("Char.State", function(data) state = data; draw() end)
```

| Call                                | What it does                                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `mud.pane(id, title)`               | A pane this plugin owns, on the shelf in arrange mode by its title. The id keeps your layout when the title changes. |
| `pane:set(blocks)`                  | Replaces what the pane shows.                                                                                        |
| `{ row = { label, value } }`        | A row with a label and a value.                                                                                      |
| `{ gauge = { label, value, max } }` | A row with a meter, like the Group pane.                                                                             |
| `{ chart = { label, list, max } }`  | A chart of a list of numbers, oldest first, as a line over dots, like the chart of the last minute in your vitals.   |
| `{ digits = { label, number } }`    | A whole number from -999 to 9999 in large pixels.                                                                    |
| `{ line = text }`                   | Terminal font text. `{red}` and `{reset}` color it.                                                                  |
| `{ buttons = { button, ... } }`     | A row of buttons. In a narrow pane the row continues on the next line.                                               |
| `{ rule = true }`                   | A thin line across the pane that sets the blocks apart.                                                              |
| `pane:meta(text)`                   | The words beside the pane's name.                                                                                    |

#### Draw a gauge as a bar and put a row on a color

A gauge with `style = "bar"` fills the row. Its label and its text show inside the bar. A row with a `color` shows on that color. Vosh makes the text black or white, so that you can read it on the color.

```lua
pane:set({
  { gauge = { "Beast", 46, 110, style = "bar", color = "#a4c639", track = "#c0c0c0", text = "46" } },
  { gauge = { "Giant", 106, 110, style = "bar", color = "#ffff4d", track = "#c0c0c0", text = "106" } },
  { rule = true },
  { row = { "000 - CHEST", "Damage", color = "#2e7d32" } },
  { row = { "101 - KIDNEYS", "Poison", color = "#ffff4d" } },
})
```

A bar takes the same `color`, `track`, and `text` as the thin gauge. Without `style`, or with `style = "line"`, a gauge shows the thin meter.

#### Draw ticks, dashes, a chart and large digits

A gauge with `style = "ticks"` shows thin ticks in place of the meter, like the `Ticks` meter of your vitals. A gauge with `style = "dashes"` shows short dashes, like the `Dashes` meter. Both take a `color`.

A chart shows a list of numbers, oldest first, as a line with dots under it. Vosh keeps the newest 240 numbers. The max must be more than 0. Digits show a whole number in large pixels under the label. Both take a `color`.

```lua
local hits = { 40, 85, 0, 120, 60 }
pane:set({
  { gauge = { "Mana", 820, 1100, style = "ticks", color = "#6aa8ff" } },
  { gauge = { "Moves", 140, 300, style = "dashes" } },
  { chart = { "Damage", hits, 200, color = "red" } },
  { digits = { "Kills", 12 } },
})
```

#### Add buttons

A button runs a function of your plugin when you click it. The function can send commands, change a value, and draw the pane again.

```lua
local pane = mud.pane("stance", "Stance")
local sneaking = false

local function draw()
  pane:set({
    { buttons = {
      { label = "Sneak", pressed = sneaking, color = "#3b6fd4", on_click = function()
          sneaking = not sneaking
          mud.send(sneaking and "sneak" or "visible")
          draw()
        end },
      { label = "Scan", on_click = function() mud.send("scan") end },
    } },
  })
end

draw()
```

| Field      | What it does                                                                           |
| ---------- | -------------------------------------------------------------------------------------- |
| `label`    | The text on the button.                                                                |
| `on_click` | The function that runs when you click the button. A button without one is dim.         |
| `pressed`  | When this is `true`, the button shows as pushed in. Use it to show a state that is on. |
| `color`    | The color of the button. A gauge and a button take the same colors.                    |

Your script keeps the state of each button. Thus a button can have two states or more. The function changes the state, sends the command for the new state, and draws the pane again. A trigger or a timer can change the same state and draw the pane again.

- One pane can have 60 buttons at most.
- Vosh runs 10 clicks in one second at most. It ignores the others and shows a line that tells you so.
- What a button sends obeys the same limits as the other commands that Lua sends.

#### Set the color and the text of a gauge

A gauge shows a meter and its percent. To change it, give the gauge a `color`, a `track`, or a `text`.

```lua
pane:set({
  { gauge = { "Beast", 25, 110, color = "#3b6fd4", track = "#5b2a86", text = "value" } },
})
```

| Field   | What it does                                                                                                   |
| ------- | -------------------------------------------------------------------------------------------------------------- |
| `color` | The color of the full part of the meter.                                                                       |
| `track` | The color of the empty part of the meter.                                                                      |
| `text`  | `"percent"` shows `23%`. `"value"` shows `25 / 110`. `"none"` shows nothing. Other text shows as you write it. |

A color is `#rrggbb` hex, a palette index from 0 to 255, or an ANSI name such as `red` or `bright_blue`. Six hex digits without the `#` also work, such as `301016`. A hex color stays the same in all themes. The ANSI names and the indexes from 0 to 15 use the colors of your theme. When Vosh cannot read a color, such as `#30101` with five digits, that part shows in its usual color. A red `[lua]` line tells you which value it is and the line of your Lua. The pane shows the line one time, until the plugin loads again.

#### Change the color of a gauge at set values

Your script sets the color each time it draws the pane. Thus the script can change the color when the value goes above a limit.

```lua
local function beast_color(value)
  if value <= 100 then return "#4caf50" end
  if value <= 120 then return "#e6c229" end
  return "#f08a24"
end

pane:set({
  { gauge = { "Beast", beast, 150, color = beast_color(beast), text = "value" } },
})
```

For a color that changes smoothly, use `mud.blend(a, b, t)`. It gives the color between `a` and `b`. When `t` is 0, the result is `a`. When `t` is 1, the result is `b`. Each color is hex or a palette index from 16 to 255.

```lua
-- Red when Health is empty, green when it is full.
local color = mud.blend("#d63b3b", "#4caf50", hp / max_hp)
pane:set({ { gauge = { "Health", hp, max_hp, color = color } } })
```

### 3.11 Use one alias or trigger name for each character

<!-- id: automate.alias-per-character -->

Two groups can each have an alias with the same name. For example, make a group for each character, and put a `ds` alias in each group. Each `ds` casts the spell for its own character. One group can have only one alias with a given name.

When the groups of two aliases with the same name are both on, one alias runs. It is the alias in the group that is first in the list. The aliases with no group are first. The groups follow in alphabetical order, and Vosh ignores capital letters.

The list puts a warning ring on each alias that doesn't run because of this. Its card names the alias that runs instead, such as `Tolliver’s ds fires instead while both groups are on.` When you turn off the group of the first alias, the next alias runs.

To make each alias run for its own character, use loadouts. Make a loadout for each character that turns on the group of that character and not the groups of your other characters. Then turn on the loadout of the character that you play. Loadouts are in Settings under Automation, as 7.2 tells you.

You can also turn the groups on and off yourself with the switch on each heading, or with `#group <name> on|off`.

An alias that a plugin makes is in no group. While it lasts, it runs in place of all your aliases with that name.

Triggers work differently. Two groups can each have a trigger with the same name, such as a `greet` trigger for each character. When both groups are on, both triggers run on a line that they match. No trigger stops another trigger. They run by priority, the highest first. The group of a trigger doesn't change when it runs. The list doesn't put a ring on either trigger. To make each trigger run only for its own character, use loadouts in the same way.

### 3.12 Change many items at once

<!-- id: automate.change-many -->

In Triggers, Aliases, Macros, and Timers, you can select many items and change them in one step. To start, click the select button after the filter. Or hold `Cmd` and click an item. On Windows and Linux, hold `Ctrl`. You can also hold `Shift` and click an item. Then each item and each group heading shows a checkbox.

Click an item to select it or to clear it. Hold `Shift` and click to select all the items from the last one you clicked to this one. `Cmd+A` selects all the items that show. The checkbox on a group heading selects all the items in that group, or clears them.

The card on the right tells how many items you selected. It changes all of them together. When the filter or a folded group hides some of them, the card tells you how many. The changes apply to those items too.

- `Group` and `Move` put the items in a group. Choose a group from the list, or type a new name. To take the items out of their groups, clear the field and click `Move out of the group`. When the items are in more than one group, the button says `Move out of the groups`.
- `Turn on` and `Turn off` set `Enabled` for each item. A macro from a preset keeps its state.
- `Make a copy of each` puts a copy of each item below it. Then the copies are selected.
- `Copy to other profiles…` puts a copy of each item in the profiles you select, as for one item.
- `Delete` deletes the items. Items from a preset stay. To remove them, turn their preset off under Presets.

These changes are edits, as on the card of one item. `Save` keeps them, and `Discard` undoes them. One group can have only one alias or trigger with a given name. If a move puts two items with the same name in one group, the card tells you before you move. A group that you choose from the list then waits in the field until you click `Move`. Rename one of the items before you save.

To stop, click `Done`, click the select button again, or press `Escape`.

Right click an item for its menu. `Move to a group` lists your groups, then `No group` and `New group…`. The menu also turns the items on or off, duplicates them, deletes them, and selects all the items in their group. If you right click an item that you selected, the menu changes all the selected items. On another item, it changes only that item. With the keyboard, press the menu key or `Shift+F10`.

### 3.13 Rename a group

<!-- id: automate.rename-group -->

A group has one name in Triggers, Aliases, Macros, and Timers. When you rename a group, Vosh renames it in all four lists.

To rename a group, right click its heading, or click the button that shows when you point at the heading. Then choose `Rename the group…`. The heading becomes a field. Type the new name and press `Return`. `Escape` keeps the old name. With the keyboard, go to the heading and press the menu key or `Shift+F10`.

The rename takes effect at once, as the switch on a heading does. You don't save it. Before you rename a group, save or discard the changes that you made to the list.

The group stays on or off as it was. The loadouts that list the group list the new name. In loadout mode, all of your profiles get the new name too.

If you type the name of a group that you have, Vosh asks you before it merges the two groups. The group that you merge into stays on or off as it was. If both groups have an alias or a trigger with the same name, Vosh doesn't merge them. It tells you which names to change.

A rename doesn't change text that names the old group, such as `#group Maren off` in an alias or `mud.set_group_enabled` in a script. A note under the renamed heading tells you how many items in that list still name the old group. Click `Show them` to find them.

The menu of a heading also has `Select all in` and the name of the group, which selects all the items in the group. `Move all out of` and the name of the group takes all the items out of the group. `Save` keeps that change, as it keeps other edits.

## Layout

### 4.1 Arrange the panels

<!-- id: shape.arrange-panels -->

The panel holds your panes. At first it is on the right side of the window. At first it shows the map, the chat, your affects, and your vitals, from top to bottom. A profile from before Vosh had this layout keeps the panes it has. The sidebar on the other side of the window can hold panes too. With one session, the sidebar shows while it holds a pane. With two or more sessions, its panes go below the list of sessions. Vosh keeps the panes of each character.

- To show or hide the panel, click the panel button at the right end of the title band. You can also press `Cmd+Shift+L` on macOS or `Ctrl+Shift+L` on Windows and Linux. Or choose `Show the panel` in the View menu or the command palette. While the panel is hidden, your vitals move to the status line.
- To share the space between two panes, drag the line between them. You can also press `Tab` to get to a line. The arrow keys then move it 8 points, or 32 points with `Shift`.
- To change the width of the panel, drag its inner edge, the edge next to the terminal. The width goes from 200 to 800 points. Double click the edge to go back to 300. You can also press `Tab` to get to the edge. The arrow keys then move it 8 points. Settings has the same `Width` under Layout, then Panel.
- To show or hide one pane, use its row in the View menu or the command palette, such as `Show map`. When that pane is in the sidebar and the sidebar is hidden, the sidebar shows again.
- To fold a pane, click its header. The pane gets as small as its header, and the other panes get its space. The header keeps its counts, such as the number of affects. Click the header again to open the pane. `Fold the pane` and `Unfold the pane` in the menu of the pane do the same.
- The Vitals pane is as tall as your vitals. To make it taller, drag the line above it up. The charts of `Health first` and `One chart` then get taller too. When you drag the line back down, the pane is as tall as your vitals again.
- To remove a pane, choose `Close the pane` in the menu of the pane. A message then shows with `Undo`, which puts the pane back.
- To put the panel on the left side, go to Settings under Layout, then Panel, and set `Side` to `Left`. The sessions sidebar moves to the right side. The panel buttons in the title band move to the left end with the panel, and the sessions button moves to the right end. On macOS the window buttons stay at the top left. On Windows and Linux, minimize, maximize, and close stay at the top right. Each profile keeps its own side.

To add, move, or remove panes, use arrange mode.

- To start arrange mode, click the layout button in the title band, the first button over the panel. Or choose `Arrange panes` in the menu of a pane, in the View menu, or in the command palette.
- In arrange mode, the panel and the sidebar both show, and each pane becomes a tile. The terminal becomes a card with the shelf. The shelf holds the panes that do not show and the panes that you can add.
- To move a pane, drag its tile onto a different pane. Drop it on the top half or the bottom half to put it above or below that pane. Drop it on the left or right quarter to put the two panes side by side, when the panel is wide enough for two. Drop it in an empty sidebar to put it there. While you drag, the panes move to show the result. Release the pointer to put the pane there. Press `Escape` to stop.
- To add a pane, drag it from the shelf. Or click `Show` on its tile, which puts it at the bottom of the panel. The panes are Map, Affects, Vitals, Group, Stats, History, Chat, and Staff queues. Staff queues comes on the shelf when the game sends it. The panes of your plugins are there too.
- Chat stays on the shelf while fewer than four Chat panes show. A new Chat pane shows `tell` at first, and the Chat pane that showed `All` changes to `Everything else`.
- To remove a pane, drag its tile onto the shelf, or click the X at the right of its tile.
- With the keyboard, press `Tab` to get to a tile. `Up` and `Down` move it past the pane before or after it. The arrow toward the other side moves it to the bottom of that side. `Delete` puts it on the shelf. On the shelf, `Enter` shows a pane again.
- `Undo` goes back one step. `Start from the default` puts back the map, your affects, and your vitals. `Earlier layouts` lists the layouts that this character had before, and you can start from one of them.
- Click `Done` to keep the layout. Vosh saves it for the character and tells you. Click `Cancel` or press `Escape` to go back to the layout that you had. When you go to a different session, arrange mode stops and does not save.
- Each pane shows one time across the panel and the sidebar. Up to four Chat panes show in the two together. The writing card stays in the panel.

- The sidebar button at the top left hides and shows the full sidebar. While the sidebar holds a pane, the button, the View menu, and the command palette say `Hide the sidebar` and `Show the sidebar`.
- When the window is too narrow for the sidebar, its panes hide until the window gets wider. With two or more sessions, the sidebar button then slides in the list of sessions alone. In arrange mode, the card then tells you to make the window wider.

Vosh keeps the panes of the sidebar for each character. The width of the sidebar is the same for all characters.

Vosh also keeps the layouts that each character had before, up to 20 of them. When you change which panes show, or where, the layout before the change goes on the list. All the changes in 10 minutes count as one. Arrange mode, a reset, and a restore always add the layout before them. A change of size or a fold does not count. When you open a new version of Vosh, it first adds the layout of each character, marked with that version.

- To put an earlier layout back, click `Earlier layouts` in arrange mode, or in Settings under Characters, then Panel layout. Each row tells until when you had that layout. A row marked `Before 0.95.6` is the layout that you had before that update.

To start again, choose `Reset the panel layout` in the View menu or the command palette. Or choose `Reset to default` in Settings under Characters, then Panel layout. The panel then shows the map, the chat, your affects, and your vitals, and the sidebar loses its panes. The panel keeps its width, and it stays shown or hidden.

Settings under Characters draws the sidebar and the panel of each character under Panel layout, on the sides the window shows them. You can arrange a character there without playing it.

- Drag a pane in the drawing onto a different pane, or into an empty box. The accent shows where it goes, as in the window.
- Or press `Tab` to get to a pane. `Up` and `Down` move it past the pane before or after it. `Left` and `Right` move it to the sidebar or the panel.
- Each move saves to that character at once. When you play the character now, the window changes too.

To open Settings, click the gear at the right end of the title band, after the panel button. You can also press `Cmd+,` on macOS or `Ctrl+,` on Windows and Linux. `Open settings` in the command palette and the `Settings` list in the right click menu of the terminal also open it.

### 4.2 Use the map

<!-- id: shape.use-the-map -->

The Map pane draws the map that the game sends. At first it is at the top of the panel. Its header names the area you are in. In `Squares` and in 3D, the room you are in is solid in the accent color of your theme.

- To show or hide the map, choose `Show map` in the View menu or the command palette. Or add it in arrange mode.
- Read the rows under the drawing. The first row names the room you stand in. The name takes the color that the terminal shows it in, from the colors of your theme. Examples are gray for a room inside, yellow for a field, and blue for a lake you can't swim.
- When the panel would make that color hard to see, the pane draws it a little lighter or darker. A few rooms take a color of their own from their area. The game leaves that color out of `Room.Info`, so the pane shows the usual color for their terrain.
- The second row names the terrain and the region, such as `Inside` and `Coastal North`. The exits show at its right. If the row is too narrow for the words, the exits show as letters, such as `n e s`. The other rows list the people here. A name that more than one person shares has a count beside it. When more people are here than fit, the last row counts the others.
- A short pane removes rows of people first, then the terrain row. It keeps the room, with its exits beside the name.
- To open the map menu, point at the drawing and click the sliders button in its bottom right corner.
- To change how the map draws, choose `Squares`, `Glyphs`, `Tileset`, or `3D`. In Squares and 3D, a short tick out of a room marks an exit that goes past the room beside it.
- To see which rooms you explored, choose `Squares`, and then choose `Explore mode`. A room you explored is filled with color, and the empty rooms are the ones left.
- To zoom, scroll or pinch over the map, in any style. Or choose `Zoom in` or `Zoom out`. `Actual size` shows the zoom and goes back to 100%.
- In Tileset, choose `Load a tileset…` to use your own tile art. Choose `Remove the tileset` to remove it.
- In 3D, drag the map to turn and tilt it. To put north back at the top, double click it or choose `Reset the view`. You can also press `Tab` to get to the map, then turn and tilt it with the arrow keys. While the map is turned, a compass in its top right corner points north.
- In 3D, choose the floors it draws with `Your floor`, `One floor up and down`, or `Every floor`. The floors above you draw as outlines, and the floors below fade. `Every floor` numbers each floor by its steps from yours. Turn on `Terrain sprites` to paint the terrain of each room on its roof.

Vosh remembers the style, the zoom, the 3D view, and the tileset. Before you log in, the pane tells you that your map shows there. The game sends the map in `Map.Tiles`. `Room.Info` names the room, its exits, its terrain, its region, and the area. `Room.Chars` lists the people.

### 4.3 Use the chat pane

<!-- id: shape.chat-pane -->

The chat pane collects channel talk in its own buffer, with one line for each message. A new install shows it below the map. If your panel does not have it, use arrange mode, or choose `Show chat` in the View menu.

- Lines come in on their own. `Comm.Channel` GMCP fills the pane automatically.
- A line reads like `[tell] Tolliver: meet at the bank`. The tag names the channel, and the speaker is bold. This is also true for a name of more than one word, such as `a Blackwatch villager`. Wrapped lines start two cells in, so the tags make a column at the left edge.
- Each line takes the color that the game prints that channel in, from the terminal colors of your theme. Say is bright yellow, tell green, gtell bright magenta, and yell cyan. Pray is bright white, cabal bright blue, clan bright cyan, and faction yellow. Newbie is bright green, immortal bright red, and imp bright cyan.
- When you change themes, the chat follows. A color too faint to read on the pane gets lighter or darker, with the same hue, until it is clear. The terminal still shows the color of the theme.
- To change the color of a channel, open the menu of the pane. Choose `Channel colors`, then the channel, then `Default` or one of the 16 terminal colors of your theme. The pane changes at once. Each profile keeps its own choices, and they change when you change the theme. `Reset all` gives every channel its default again.
- Point at a message to see when it came in.
- To filter, use the channel select beside the name of the pane. A single chat pane shows `All`, or the channels you check. You can check as many as you want, and the header names them, such as `Gtell, Tell`. Each chat pane keeps its own filter, so you can split one off for only tells.
- When you add a second chat pane, it starts on `Tell`. At the same moment, your first pane changes to `Everything else`. It shows the channels that no other chat pane checks. So each tell goes to one pane, and a note tells you so.
- With two or more panes, each one shows the channels you check in it, or `Everything else`, and `All` goes away. Only one pane at a time shows `Everything else`. The menus of the others say that it is in another pane.
- A later pane starts on `Tell` while no pane checks it. Next, it starts on `Everything else` while no pane shows it. Otherwise it starts with no channels, for you to choose. When you close the others, the last pane shows `All` again. The panel holds up to four chat panes.
- To send trigger output to the pane, open a trigger in Automation, then Triggers. Put a name in `Send to pane` under `Advanced`. Those lines go to the chat pane under that name, in their own words.
- To see the tells you send, use the `Tells you send` preset. The game sends no GMCP for them, so the preset routes the line that the game prints for each one. Vosh turns it on for every profile, one time, unless you had turned every preset off. A new install starts with every preset off.
- Each tell you send reads `[tell] to Tolliver: text`, and so does a tell that a telepath projects. The pane skips the `You tell your group` line, because your gtell already comes in over GMCP. To turn the preset off, go to Settings under Automation, then Presets.

The buffer holds the last 500 lines. It stays when you close and open the pane again. It empties only when you choose `Disconnect` or connect to another world.

Every chat pane reads the same buffer. The pane stays at its newest line. To read back, scroll up. When you scroll to within 24px of the bottom, it stays at the newest line again.

### 4.4 Set up the vitals

<!-- id: shape.read-vitals -->

The Vitals pane shows your Health, Mana, and Moves. At first it is at the bottom of the panel. You can move it, fold it, close it, or put it in the sidebar, as you do with other panes. In a fight, your opponent gets a row on top with its health.

To change your vitals, open Settings and choose Vitals. The top of the page shows your vitals as the panel draws them. They stay in view while you scroll. Every change saves when you make it.

- Click a vital to change it. The rows below then change only that vital.
- Drag a vital to move it. To put it back during the drag, press Escape. With the keyboard, press Tab until you reach the vital. Then hold Shift and press an arrow key.
- Choose `Now`, `Low health`, or `In a fight` above your vitals to see how they look at that time. `Now` shows your own numbers. The other two show an example, and the panel does not change.

#### Start from a design

A design changes all your vitals at the same time. Then you can change each vital. Click `Start from a design…`, click a design, and click `Use this design`. Each tile shows your own vitals. `Cancel` goes back and changes nothing.

- `Health first` shows your health in large numbers, with a chart of the last minute. The change since the last update is above the chart, a green ▲ for a gain and a red ▼ for a loss. The other vitals share a row below. If you change the order of your vitals, the first one is the large one.
- `Full bars` puts the name and the number of each vital inside its bar. It uses the least space.
- `One chart` shows the last minute of all your vitals in one chart, with a number for each below it. A dashed line marks one third. In a fight, the chart also shows the health of your opponent.
- `Rows` gives each vital a row. `Gauges` fills a pill for each vital.
- `One line` puts Health, Mana, and Moves on a single row. `Ledger` puts them in columns.
- `Classic` writes `HP 50%` before a bar, with the numbers under the bar, as the first versions of Vosh did. `Inset` writes the numbers inside the bar, with the change since the last update after it.
- `Dials` fills an open dial for each vital. `Rings` puts a ring for each vital inside one glyph.
- `Text` shows your vitals the way you design them.

A design replaces the meter, the chart, the size, and the width that you set for a vital. Your colors, the form of your numbers, and your limits stay.

A new install starts with `Health first`, a green health, and a blue mana. When you update Vosh, your profiles keep the look and the colors they have. Some looks from earlier versions, such as `Orbs`, are meters now. To get such a look again, choose its meter for each vital. For `Orbs`, `Vials`, and `Slats`, start from `Dials`. For the others, start from `Rows`. For `Traces`, choose the meter `None` and turn on `Show the last minute`.

#### Change one vital

- Turn off `Show health` to remove your health from your vitals. The other vitals have the same switch. A button such as `Show mana` then shows below your vitals. Click it to put the vital back.
- Choose a `Meter`. The meter shows how full the vital is. `None` shows only the number.
- `Ticks` draws a row of thin ticks. They get brighter toward your value, a taller tick marks each quarter, and the tick at your value glows. `Dashes` draws short segments, and the last one fills part of the way and glows. `Blocks` draws a bar of characters in your game font. `Pips` lights ten discs. `Ladder` lights a row of segments. `Band` puts a bar over quiet bands that mark low and worn. `Candle` burns down like a candle, and its flame gets dim when you get low.
- `Orb` fills a round orb from the bottom up. `Vial` fills a small vial. `Slats` stacks thin slats. A bright cap stays at your highest value of the last two seconds and then goes down to your value. So after a hit, the gap under the cap shows what you lost.
- `Characters for Blocks` shows below the meters while the vital uses `Blocks`. Choose `Blocks`, `Shade`, `Medium shade`, `Braille`, `Thin braille`, or `Line`. All vitals that use `Blocks` show these characters.
- Turn on `Show the last minute` to add a small chart that shows how the vital changed.
- `Size` sets the size of the number.
- `Width` sets the part of the row that the vital uses. Two vitals at `Half` share a row, and so do three at `One third`.
- Set `Number` to `Current and max` to read `186 / 1020`. Set it to `Current` to read `186`, or to `Percent` to read `18%`.
- `Color` sets the color of the name and the meter, never the number. Choose `Default` or one of the sixteen colors of your theme. For a color of your own, choose `Custom…`. Then type a hex color such as `#d63b8f` in the field, or click the small swatch in the field to choose a color. This color stays the same in all themes.
- A color that looks like the color of a low vital says `Like low`. A color that looks like the yellow of a warning says `Like warn`. Vosh checks both as your `Color vision` under Accessibility sees them. You can still choose either one, because the number still changes color.
- `Warnings` has two limits. The vital turns yellow below the first limit and red below the second. A limit of 0 is off. The panel and the status line use the same limits.

In `Health first`, `Full bars`, and `One chart`, your health turns yellow below 67%, and each vital turns red below 34%. In the other designs, a vital turns red below 20% and stays red until it goes back up to 25%. The limits you set take the place of these.

#### Change your opponent

Choose `In a fight` above your vitals, then click your opponent.

- Turn off `Show your opponent` to leave out its name and its health.
- To see the fight round by round, set `Show your opponent as` to `Fight chart`. Each round is a column. Your health stands above the line, and the health of your opponent hangs below it. The newest round is at the right and glows. Your column turns yellow under two thirds and red under one third.
- `Position` puts your opponent above or below your vitals.

#### Change all your vitals

- Turn on `Show each hit` to keep the part that a hit takes pale for a short time before it goes away. A heal first shows the part it gains as pale, and then the fill follows. This works for your opponent too. The status line and `Text` do not show it. When Reduce motion is on in your system settings, the pale part goes away after it holds.
- To move your vitals under the terminal, set `Show your vitals in` to `Status line`. The other panes then use the space of the Vitals pane. To put your vitals back in the panel, choose `Show vitals` in the View menu or set `Show your vitals in` to `Panel`. The status line draws your vitals in its own style. To change that style, use `Status line style`, which shows below `Show your vitals in`. When you use the design `Classic` or `Inset`, the status line takes that style too.
- While your prompt is pinned, the panel hides your vitals, and the other panes use the space. In a fight, your opponent keeps its row. To keep the vitals, turn off `Hide vitals while your prompt is pinned`, or choose another place for your prompt. They also come back while prompts are off in the game, because the band then has no prompt to show.
- Turn on `Color by how full` to color each vital by how much of it is left, in place of its color. A vital is green from 80%, yellow from 60%, orange from 40%, red from 20%, and dark red under 20%. The colors come from your theme. The `Compact` status line does not show this.
- Turn on `Theme colors only` to keep your vitals to the colors of your theme. Then `Custom…` goes from the list, and a vital with a color of your own shows in `Default`. Vosh keeps that color. It comes back when you turn off `Theme colors only`.
- `Reset to default` at the top of the page puts each vital back as your design draws it, in the usual order. It makes your health green and your mana blue, as on a new install. It also puts back your opponent and turns off the switches for colors and hits. It does not change your design or the place your vitals show. The button is dim when there is nothing to put back.

#### Write your vitals as text

- With the design `Text`, your text sets which vitals show, their order, their colors, and how their values show. The top of the page then holds your text and a preview of it. `Reset to default` puts back the text it started from. That is your 0.7 text if you had one on, and the text of Vosh if not.
- `Edit…` beside your text opens the `Edit your vitals text` window. It works the same way as Edit the prompt at 4.11. Its preview is as wide as your panel, so a line ends there where it ends in the panel. Every change saves when you make it.
- To start from a different text, click `⋯` in that window and choose `Start from a design`. The list has the text of Vosh, your earlier texts, `Bars`, `Ticks`, `Percent`, and `Start empty`. It also has your 0.7 text if you had one.

#### Use the menu of your vitals

To change your vitals without Settings, right click them in the pane or on the status line. The `⋯` menu of the Vitals pane has the same choices, and you can open it with the keyboard. `Design`, `Number`, and `Opponent` each open a list with a check beside your current choice. A choice takes effect at once.

- `Design` changes all your vitals. If it replaces something you set for one vital, a note tells you. Click `Undo` in the note to get your vitals back.
- `Number` changes the number of each vital. With `Text`, `Number` and `Opponent` stay dim, because your text writes its own values.
- `Edit vitals…` opens the editor of your vitals text. You can open it with any design. With a design other than `Text`, the editor tells you that your text does not show, and `Show this text` changes the design to `Text`. When a pinned prompt hides your vitals, the editor tells you that too. `Always show your vitals` then turns off `Hide vitals while your prompt is pinned`.
- `Vitals settings…` opens the Vitals page in Settings.

`One line` drops the Health, Mana, and Moves labels only when they do not fit beside the values. This happens under about 360 pt with health of four digits. It keeps the values and meters. `Current` and `Percent` keep the labels, even on a narrow panel. A panel too narrow for even the values puts them in rows.

#### Read your vitals on the status line

When you hide the panel or the sidebar that holds the Vitals pane, your vitals move to the status line. The style of the status line sets how they look there. To choose a style, go to Settings under Layout, then Status line, and pick one in `Style`.

- `Compact` is the default. It is a quiet line in small text. Each vital shows its label and its value, with no meter.
- `Meters` gives your vitals, your opponent, and the tick each a part of the line that fills as wide as the value. Low health gets a stronger fill.
- `Strip` puts a small gauge beside each vital and a bar beside the tick, on a raised background.
- `Dashboard` makes the line taller. It puts a small caption over each value and a thin bar under each vital.
- `Classic` makes the line taller, as the first status line of Vosh was. Each vital writes its short label and percent in its color before a bar, with its numbers under the bar.
- `Inset` writes the numbers of each vital inside its bar, with the change since the last update after it.
- `Ticks` and `Dashes` put the ticks or dashes of the panel between the label and the value of each vital, in its color.

Every style uses the order, the number, and the warnings that you set for each vital. Every style but `Compact` also uses its color, or colors it by how full it is when `Color by how full` is on. In a fight your opponent comes after your vitals, with its health in yellow. When the target you set is the mob you fight, the two share one item. A target on another mob keeps its own item after it. While the panel shows your vitals, every style but `Compact` shows the room you are in. All of them but `Meters` also show your character. In `Classic`, `Inset`, `Ticks`, and `Dashes`, your vitals share the space between your character and the tick.

When the line is too short, things give way. In `Compact`, the name of your opponent goes first, then the labels. Then each value falls back to the current number. Then the moons, a round trip under 300 ms, and the game time go. The other styles remove one thing at a time, and each thing goes fully. First they remove your character, the area, the moons, and your target. In `Strip`, `Ticks`, and `Dashes`, the gauges and marks then get narrower. Then they remove the labels, a round trip under 300 ms, and the game time. Then each vital shows only its current number, and a slower round trip shows only its colored dot. `Inset` then removes the change after each bar. Put the pointer on the dot to read the time. Only after all of this can a long room name or the name of your opponent end in `…`. If the line is still too short, the name of your opponent goes, and its health stays in yellow. The tick always stays.

When the game hides your vitals, as it does under lamented tears, every value reads `?` in dim text over an empty meter. This is the same in the panel and on the status line. Nothing turns yellow or red while they are hidden. Your numbers come back with the next update that the game sends. In a fight, the opponent row reads `?` in the same way when the game hides its health or sends none. Its health on the status line does the same.

### 4.5 Watch your group and affects

<!-- id: shape.group-affects -->

The Group pane shows the health of each member of your group. The Affects pane shows what affects you and the hours each affect has left. To add either one, use arrange mode.

- Read the Group rows. Each member gets a row with the name, a `lead` tag on the leader, a thin health meter, and the percent. The meter and the percent stay quiet at 67% and up. They turn yellow down to 34%, and red below that. The header counts the members.
- To show more of each member, choose `Dotted tails` in `Style` in the menu of the Group pane, or in Settings under Panes, then Group. Each member then gets the name, the level and class, and a line each for health, mana, and moves. A thin line shows what is left, and a dotted tail shows what is gone. Each line turns yellow and red in the same way. Each character keeps its own choice.
- To choose the affects you track, go to Settings under Characters, then Tracked affects. Choose `Add affect…`, and choose one of the affects on you now or type its name. Matching ignores case and extra spaces.
- Under Advanced, you can give a tracked affect a short label to show in its place, such as `sanc`. You can also set the order of your slots.
- To choose how the affects pane draws, go to Settings under Panes, then Affects. Or use `Style` and `Marker` in the menu of the pane. Each character keeps its own choice.
- `Timers first` is the default. `Countdown` lists every affect by the hours it has left. `Grouped chips` puts what to recast first. `Draining chips` does the same and colors only the hours a chip has left.
- `Dashes` and `Dotted tails` list the affects in the same order as `Countdown`. `Dashes` gives each tick that an affect had one dash, and the dashes go out one at each tick. `Dotted tails` shows a thin line for the time that is left and a dotted tail for the time that is gone. Both turn yellow when the affect runs out and red when it is almost gone.
- In `Timers first`, the affects pane has two columns. Each entry shows the hours left, then the name exactly as the game sends it. `+` means permanent, and `-` means you don't have it. The game uses the same marks in its own affects bar. A pane narrower than about 360 pt shows one column.
- Your tracked affects fill the top rows in your order. They keep their places as the hours change. The dot beside each one agrees with its hours. Green is up, yellow is running out, and red is almost gone.
- Unless you change them, yellow is two hours or fewer, and red is one hour or none. A hollow red ring and a red name mean the affect is missing.
- All the other affects are under a thin line. Harmful affects such as `faerie fire` come first, with a red diamond and a red name. The rest follow by hours left, down the left column and then down the right column.
- In `Countdown`, the tracked affects you are missing come first. Then every affect follows by the hours left, down the left column and then down the right column. A thin meter under each affect drains as its hours go down.
- In `Grouped chips`, `Recast` holds the tracked affects that are missing or running out. `Tracked` holds the other affects you track. `Other` holds all the other affects.
- A missing affect is a dotted red chip. A tracked chip is filled, and the fill drains from the left as its hours go down. A chip that is running out turns yellow, then red when it is almost gone. Other affects are in outlined chips, and harmful ones are red.
- `Draining chips` groups and orders the chips in the same way. A chip that is running out has no tint of its own. A thin outline shows its full width. Yellow or red fills only the part that matches the hours it has left, and the whole chip when it is full.
- The meters and the fills measure each affect against the most hours Vosh saw for it since you last cast it. Vosh remembers this for each character between logins. An affect that Vosh first sees part of the way through starts full. A permanent affect stays full.
- `Marker` sets the mark beside each affect you track in `Timers first` and `Countdown`. Choose a dot, a square, plus and minus, or none. Plus and minus shows a plus while you have the affect and a minus while it is missing. In every shape, the color shows the state. With none, the hours and the red names still show it.
- Turn on `Color the affects to cast again` to tint the affects to recast. A missing affect gets a red wash. An affect that is about to drop gets a yellow or red wash. This works in `Timers first` and `Countdown`. Both chip styles always mark what to recast.
- The hours follow the game unless you change them. One hour or none shows in bold red, and two hours shows in yellow. To change this, set `Low at` and `Very low at` in Settings under Panes, then Affects. Or choose `Change when affects warn…` in the menu of the pane.
- Each setting takes whole hours. `Very low at` is never more than `Low at`. So the same number for both skips the yellow. Each character keeps its own settings. The header counts the tracked affects that are missing and the ones running out.
- The pane shows only whole rows. When some rows don't fit, the last entry tells how many more there are, such as `5 more`. Click it to scroll to them. Point away to scroll back.

Group data comes from `Group.Info`. Affects come from `Char.Affects`. The game sends it when you log in, when an affect changes, and every tick. With no group, the pane says that your group shows when you join one.

When the game hides your affects or your group, as it does under lamented tears, the pane tells you so in place of its rows. The affects pane marks no tracked affect as missing. The group pane shows no member health from before. Each pane fills in again with the next update that the game sends.

### 4.6 Watch the staff queues

<!-- id: shape.imm-board -->

The Staff queues pane lists the staff queues that need you, with the worst first. The game sends them only to immortals.

- Log in on an immortal. The game sends `Imm.Queues` at login. `Show staff queues` then shows in the View menu and the command palette, and the pane shows on the shelf in arrange mode.
- To add the pane, use arrange mode, or choose `Show staff queues`. Until the queues come in, the pane says that they show when you log in as an immortal.
- Read from the top down. Only queues with work show. Items past their deadline come first. Then come items in the last quarter before the deadline. Then come the rest, with the bigger backlog first.
- The queues are Description checks, Applications, Journals, Votes, Notes, Bugs, Penalties, Ideas, and Typos.
- Read the asides. A row tells how many items are overdue or near their deadline. Applications adds how many are unread. Journals adds how many have no award. Point at a row to read what it counts and its deadline.

The header adds up the overdue items. If there are none, it adds up the items near their deadline. When nothing waits, the pane says that no staff queue needs you now.

### 4.7 Choose where your prompt shows

<!-- id: shape.prompt-show -->

When Vosh reads your prompt, you choose where it shows. Open Settings, choose Prompt, and choose a place under `Where your prompt shows`.

- `In the text` shows each prompt where the game sends it. The terminal reads as it always did.
- `Lifted` keeps every prompt in the text, on a raised band in the selected row color of your theme. This includes the scrollback. A prompt that ends on a character gets one space after its band, so your echo never touches it.
- `Pinned` takes your prompts out of the text. It shows your newest prompt on a band above the command line. The band is only as tall as your prompt.
- `Background of the band` sets the fill of the band of a lifted or a pinned prompt. `Theme` keeps the selected row color, `Slight tint` adds a touch of the accent color, and `Your own` takes a color you choose. `None` takes the band away, so your prompt sits on the terminal.
- When a fight adds a row to a pinned prompt, the text above gives up its top line to make room. It gets the line back when the fight ends. So one blank line always stays between your newest line and the band, as the game leaves one before each prompt.
- Every prompt still goes to the session log and your Prompts triggers. While your prompt is pinned, the panel hides its vitals and gives their space to the panes. Only the row of your opponent in a fight stays. To keep the vitals, turn off `Hide vitals while your prompt is pinned` in Settings under Vitals, then All vitals.

The `Edit the prompt` window has the same choice. Click `⋯` there and choose a place under `Show it`.

In the command line, `#prompt show lifted` chooses the same place. Use `text` or `pinned` in its place to choose the others. `#prompt` alone also tells you where your prompt shows.

To choose a place, Vosh must read your prompt. Until it does, the row stays off and tells you what to do first. `#prompt show` tells you to type `#prompt game` with your prompt setting in braces. While prompts are off in the game, the pinned band tells you so and shows nothing else.

With the xterm renderer, the newest 1000 prompts keep their bands, and older ones show plain. The split history pane also shows them plain. The native renderer keeps a band on every prompt in the scrollback.

The choice saves in the `[prompt]` table of your profile as `show`. An older version of Vosh ignores it and shows your prompt in the text. When that version saves your profile, the choice is lost. So choose it again here.

### 4.8 Watch a player with snoop

<!-- id: shape.snoop -->

When you snoop a player in the game, a split opens at the top of the terminal column. It shows what the screen of that player shows, in the colors of the game. Your own terminal stays under it, next to your command line, and your caret stays where it was. Vosh asks the game for snoop on every connection, so you have nothing to turn on. A character who never snoops sees no change.

- There is one tab for each player you snoop. A green dot marks a snoop that runs, and a ring marks a snoop that ended. A tab behind the front tab gets brighter and gets a dot when new lines come in. Point at a tab to see how long that player has been quiet.
- To stop the snoop of the player in front, click `Stop`. It sends `snoop stop Tolliver`. The tab goes away when the game says that the snoop ended, or that you are not snooping anyone by that name. With your prompt on, the next prompt also removes it. A game reboot can stop your snoops without a message, and a player who leaves can end a snoop under a name the game no longer knows. Click `Stop` on such a tab and it goes. `Stop all snoops` in the more menu sends `snoop stop`, which ends all of them.
- A snoop can end in other ways, such as when you type the command, when Tolliver quits, or when your connection drops. Then the tab stays with the last thing it showed and tells when it ended. To remove it, click `Close`. When you snoop Tolliver again, the same tab continues.
- Each tab keeps 5,000 lines in the font and size of your terminal, wrapped at words like your own terminal. `Find` in the more menu searches the tab in front. So does `Cmd+F` while you're in the snoop. `Cmd+C` copies what you select there.
- Your triggers, highlights, gags, and sounds never act on snoop text, because you wrote them for your own screen. Your Lua still gets `Snoop.Start`, `Snoop.Stop`, and `Snoop.Output` like any other GMCP.
- To change the size of the split, drag the line under it. It starts at 40 percent of the column, and your profile keeps the size you choose. It keeps four rows and always leaves you six.
- To fold the split to its strip, drag the line to the top. Or choose `Fold` in the more menu, or double click the line. Double click again to open it.
- To move into the snoop, press `Cmd+J` on macOS or `Ctrl+J` on Windows and Linux. Press it again to go to the next tab. To go back to the command line, press `Escape` or start to type. So what you type always goes to your own character.
- To move the tabs to a window of their own, choose `Open in a window` in the more menu. This is useful on a second screen. `Cmd+J` brings that window to the front. Your profile remembers the place and size of the window. When you close it, the tabs go back to the split.

Each session keeps its own snoops. Its row in the sessions sidebar shows an eye and how many snoops run. A disconnect ends every snoop on that session.

The session log keeps each line of a snoop. The line starts with the name of the player, such as `Tolliver|`. To read it again after the tab is gone, search your logs for `^Tolliver\|`.

While a snoop is open, type `snoop` in the command palette. You then get `Go to snoop`, `Next snoop`, `Stop the snoop of Tolliver`, `Stop all snoops`, `Open snoop in a window`, and `Close ended snoops`. Snoop has no row in Settings.

### 4.9 Read your stats

<!-- id: shape.stats -->

The Stats pane shows the numbers on your score sheet. These are your five stats, your luck, your hitroll and damroll, your armor class, and your saves. To add the pane, use arrange mode.

- To choose how the pane draws, go to Settings under Panes, then Stats. Or use `Style` in the menu of the pane. Each character keeps its own choice.
- `Rows` is the default. It gives each number its own row. The bar beside each stat starts at 3 and stops at the highest value that your race and class can have. The first part of the bar is the value that you trained. A bright part after it shows the points that your gear and spells add. Yellow stripes show the points that they take away. A short line across the bar shows the value that you trained. After the value, `+2` shows the points that your gear and spells add, and `−2` shows the points that they take away. If they do not change the stat, you see the highest value.
- `Readout` shows the numbers like a terminal, in the game font. Each point of a stat is a small segment, so a longer bar means that the stat can go higher. Bright segments show the points that your gear and spells add. Segments with a yellow edge show the points that they take away. The taller segment shows the value that you trained. At the right, `▲2` or `▼2` shows how much your gear and spells change the stat.
- `Tiles` puts each number in its own box with a large figure, and `▲2` or `▼2` beside the highest value. A ring around each armor percent shows how much of each hit that armor class takes off.
- A stat above the value that you trained is bright. A stat below it is yellow.
- A yellow part at the end of a bar in `Rows` shows the points that your gear or your spells put past the highest value. `Readout` shows them as yellow segments after the bar. The points that gear and spells add include these points, so a stat at its highest value with 1 point past it shows `+1` in `Rows` and `▲1` in `Readout` and `Tiles`. When `Rows` has no room for its bars, `^1` after a stat shows 1 point past the highest value. These points do nothing.
- In `Rows`, a save goes left from the center line when it helps you, and right in red when it works against you.
- Each armor class shows the percent of each hit that it takes off. More armor takes off more. A lower armor class is better.
- Each armor class also shows the part of it that counts against a hit, for example `−460 vs hit`. `Readout` and `Tiles` show this part. In `Rows`, put the pointer on the armor class to see it. In `Rows`, a notch on the bar shows where each point of armor starts to take off half as much.
- If the game does not send these two values, the pane shows only your armor class.
- A lower save is better. A save above zero is red, because it works against you. A save of 0 is dim.
- Luck shows as six steps, like the bar on the score sheet. The game does not send the number.
- When the pane is narrow, each style moves its numbers closer together. `Rows` removes the bars, and then the text after the values. `Readout` removes the highest values, and then the segments. `Tiles` puts its boxes in more rows. Put the pointer on a row to read all of its numbers.

The numbers come from `Char.Stats`. The game sends it when you log in. Each time the game shows you a prompt, it also sends the numbers again if one of them changed. So the pane is never older than your last prompt. Before the first numbers come, the pane says that your stats show when you log in. When you disconnect, the pane empties again.

### 4.10 Look back at your health

<!-- id: shape.history -->

The History pane shows your health over the last half hour. To add the pane, use arrange mode.

- The left edge is half an hour ago, and the right edge is now. A dot marks your health now.
- A red area behind the line shows each fight. A fight starts when you have an opponent, and it stops when you have none. Put the pointer on a red area to see the name of the opponent.
- Two dashed lines show two thirds and one third of your health, where the vitals turn yellow and red.
- Each point is the lowest health in five seconds. So a hit shows even when you heal right after it.
- Vosh records your health from the time it starts, also while the pane is closed. After a disconnect, the line has a gap.
- The charts of your vitals fill the area under each line in the same way.

### 4.11 Edit the prompt

<!-- id: shape.edit-prompt -->

You design your prompt in the `Edit the prompt` window. Your prompt shows there as blocks. A block is a value, such as your Health, or text of your own. The game stays in view, and your prompt in the game changes as you edit.

- To open the window, use `Edit the prompt…` in the right click menu of the terminal or in the command palette. `Customize…` in Settings under Prompt opens it too.
- The first time, Vosh must know how your game writes its prompt. On The Forsaken Lands, it reads the codes that the game sends. In other games, you click the line that is your prompt.
- Then pick a design to start from. To keep your prompt as it is, click `Not now`.
- Every change saves when you make it. To take a change back, click `Undo`. To put it back in, click `Redo`.
- When you like your prompt, click `Done`.

On The Forsaken Lands, one of the designs is `Same as the game`. It follows your prompt in the game. When you change your prompt there, Vosh changes the design too. Your first change in the window makes the design your own.

#### See how your prompt looks

The top of the window shows your prompt as it shows in the game. Click something in it to pick the block that shows it.

- To see your prompt at a different moment, click `In a fight`, `Low health`, `Building`, or `After login`. On The Forsaken Lands, you can also click `Lament`. To go back, click `Now`.
- When your prompt is too long for your game window, a line under it tells you by how many characters.

#### Add and move blocks

The list beside your blocks has every value that Vosh can show, with what it reads now.

- To add a value, drag it from the list to a line. You can also click it. It then goes after the block you picked, or at the end.
- To find a value, type a part of its name in `Find a value`. The `{` key and the `%` key take you there.
- To add text, click a place on a line and type.
- To move a block, drag it. The arrows beside its name also move it.
- To add a line, press `Enter`, or use `New line` at the end of the list.
- To put the rest of a line at the right edge, use `Right edge` at the end of the list.
- To pick more than one block, hold `Shift` and click the last one. You can also start in an empty place and drag across the blocks.
- To remove the blocks you picked, press `Delete`. You can also cut, copy, and paste them.

#### Change a block

Click a block to see its settings. `Cmd+B`, `Cmd+I`, and `Cmd+U` on macOS make it bold, italic, or underlined. On Windows and Linux, use `Ctrl` in place of `Cmd`.

- `Show as` has the ways that the value can show, such as a number, a percent, or a bar. Each button shows your own value.
- `Width` sets how many characters a bar takes. The list beside it sets the look of the bar, such as `ticks`.
- `Flip` turns a bar around. The bar then gets longer as the number goes down. A new bar for the experience to your next level starts flipped, so it is full when you get the level.
- `Maximum length` sets how many characters of a long text show.
- `Text before and after` adds text around a value, such as brackets. That text hides when the value is empty.
- `Color` and `Background` take a color of your theme. For a color of your own, click `Color wheel`, or type a hex color such as `#d75f5f`.
- `Gradient` goes from the color to a second one across the value. Click it under `Color` or `Background`, and then pick the `Second color`.
- `By how full` changes the color as the value goes down. It shows for a value with a maximum, such as your Health. `5 steps` goes from green to red in five colors, and `10 steps` has a color for each tenth.
- `Style` has bold, italic, underlined, and struck through text. `More` has the other styles, such as dim text and a curly underline.
- `Tint` and `Pill`, under `More`, put the color of the value behind it. A tint is faint. A pill has round ends.
- `Glow` and `Strong glow` put a light around the value in its own color. `Flash` lights the value for a moment when it changes.
- `Use the game color` shows a value in its color from the game. The button is there only for the few values that have one, such as Exits.

A gradient, a tint, a pill, a glow, and a flash show only in a pinned prompt and in your vitals text. Choose where your prompt shows at 4.7 tells you how to pin your prompt.

#### Show a block only when you need it

A block shows at all times until you change `Show when`.

- `Has a value` shows the block only while its value is not empty.
- `In a fight` and `Out of a fight` show the block only at that time.
- `Your own test` compares a value. For example, show a block when `Health %` `is under` `30`.
- To add another test, click `+ and`, `+ or`, or `+ xor`. With `and`, all of the tests must be true. With `or`, one is enough. With `xor`, one must be true and the others must not.
- In `If not, show`, type text to show while the test is not true.
- To use one test for more than one block, pick the blocks first. They become a group. To pick the group again, click one of its blocks, and then `Select the group`.

#### Save a block of your own

You can keep a block and use it again.

- Pick a block and click `Save this block`. When you pick more than one, the button is `Save as one block`.
- Type a name and press `Enter`.
- A block with one value in it shows under `Show as` for your other values too. So a bar you make for Health also works for Mana.
- A block with no value or with more than one shows under `Your blocks` at the top of the list.
- To change it back to separate blocks, pick it and click `Split into blocks`.

#### Show a value that your game does not send

A yellow dot marks a value that The Forsaken Lands does not send you now, such as your stallion. The game sends it after you put its code in your prompt there. Click the block to see the command, and click `Copy`. Then paste the command in the command line and press `Enter`.

#### Use the ⋯ menu

- `Draw your prompt` turns your design on or off. With it off, you see the prompt of the game. Vosh keeps your design.
- `Show it` sets where your prompt shows. Choose where your prompt shows at 4.7 tells you about each place.
- `Start from a design` has the designs of Vosh, your earlier designs, and the designs of your other profiles. `Undo` brings your own design back.
- `Change codes…` and `Point at the line instead…` tell Vosh again how to read the prompt of your game.
- `Remove your game's prompt` shows the prompt of the game again. Vosh keeps your design, and stops reading the prompt.

#### Write your prompt as text

Click `Script` to see your design as text. Prompt script at 9.3 has all of its words. The blocks and the script are the same design, so you can change between them at any time.

## Tick and target

### 5.1 Set the tick timer

<!-- id: tick.tick-timer -->

The tick timer shows the tick of the game in the status line under the command line. The game time and the moons are beside it. The tick of the game decides when the timer fires. Vosh knows the game ticked when the game hour moves, because Aabahran moves the hour once each tick. A line that matches your `Reset on` pattern also tells Vosh that the game ticked.

When the tick comes, the count starts again, the sound plays, and your `Send each tick` command goes out, one time for each tick. To set up the tick, go to Settings under Automation, then Timers. `Tick` is at the top of the list. Click `Save` to apply your changes.

- Turn on `Enabled`. Every connection starts the tick. When you change characters, it keeps running until you turn it off. While another session on the profile is connected, a new connection uses the switch setting of that session. `Play a sound` under `Advanced` plays a sound when the tick comes.
- Set `Every` in seconds, from 1 to 3600. It is how long you expect a tick to take. Aabahran chooses each tick between 25 and 35 seconds. So after the game ticks, the timer waits for the game and doesn't fire at `Every`.
- To send a command on every tick, put it in `Send each tick`. Leave it blank for no command.
- To send the command at a different time, use `Send it`. `seconds after` sends it that number of seconds after the tick. `0 seconds after` sends it on the tick. `seconds before` sends it that number of seconds before the expected tick. Vosh counts back from `Every`, because it cannot know when the game will tick. On Aabahran a tick takes from 25 to 35 seconds, so a command before the tick comes a few seconds early or late. When the game ticks before that time, the command goes at the tick. The command goes one time for each tick. `Send it` stays 1 second less than `Every`.
- Give `Reset on` a regex. A line that matches is the tick. A signal within 2 seconds of a tick counts as that tick. So a matching line and a move of the game hour at the same time fire one time.
- Give `Or when you send` a regex to start the count again from a command you type or a macro sends. Vosh reads each line that goes to the game after your aliases expand. A match works like `#tick reset`. The count starts again, and nothing fires. The next tick of the game still sets the count. A command from a timer, a trigger, or the tick itself never starts the count again.
- Before the first tick of the game in a session, the timer fires on its own every `Every` seconds. It does the same on a game that never tells Vosh when it ticks. When the game is quiet for twice as long as `Every`, the timer fires one time on its own. It then keeps its own time until the next tick comes in.
- In its last 5 seconds, the tick in the status line turns the warn color on a soft background. It stays that way while the game is late.
- To also print a warning line in the terminal, turn on `Warn before it fires`. Set `Warn at` to the number of seconds of warning you want. The status line then uses the same number. The terminal prints the warning one time for each tick.
- To change the style of the warning line, fill in `Warning text` and `Warning color`. The color takes an ANSI name, `#rrggbb` hex, or a 256 palette index. Blank keeps the defaults.
- While the game is late, the tick pulses gently in the warn color until the tick comes. When Reduce motion is on in your system settings, it stays still in the warn color.
- To choose which way the tick counts, use the `Tick count` row in Settings under Layout, then Status line. `Up` shows the seconds since the last tick. It keeps counting past `Every` while the game is late, such as `31s`.
- `Down` shows the seconds left until the tick. It goes from `Every` right after a tick down to `1s` in its last second. It waits at `0s` when the game is late. `Down past 0` counts down in the same way, but continues below zero until the tick comes. An early tick starts either count again at once.
- The Tick and time row sets how the `Compact` style shows the tick, the time, and the moons. `Value` shows each value alone, such as `14s` and `8:42`. `Caption` puts Tick, Time, and Moons before them. `Icon` puts a ring before the tick. `Pixels` shows the tick in large pixels. The other styles label these on their own, so the row is off while one of them is on.
- Meters and Strip show the tick as a bar that fills as the seconds go by. Dashboard shows a ring. With `Down`, the label reads `Next tick`.
- When the ring counts up, it fills clockwise as the seconds go by. It closes when the tick is due, and stays closed while the game is late. When it counts down, it shows the time left and empties clockwise toward the top. While the game is late, only the faint ring shows.
- With `Icon`, a sun on its path over the horizon shows before the time. The sun rises on the left, is highest at midday, and sets on the right. After dark, it goes under the horizon as an open dot.
- To choose the clock for the game time, use the Game time row under Tick and time. `24 hour` reads like `18:00`. `12 hour` reads like `6:00 PM`, with `12:00 AM` at midnight and `12:00 PM` at noon. Each character keeps its own choice.

The tick settings belong to the profile. So what you set here reaches every session on the profile, and so does each `#tick` command that changes a setting. Each session keeps its own count. `#tick reset` starts the count again only in the session where you type it. `Send each tick` goes out in every session on its own count. The sound plays only for the session in front.

The game time takes a tint from your theme for the part of the day. Each moon in the sky shows as a small icon of its phase in its own color. Each moon takes the color that the game gives its name, from your theme. So Lysenties is in the bright white of the theme, Nercuros in its bright cyan, and Dyphrities in its red.

On a light theme, the icons are ink on paper, like a printed calendar, with the dark part filled in. So a new moon is a solid disc and a full moon is an open ring. Point at a moon to read its name and phase, such as `Nercuros, nearly full and still growing`. During an eclipse, the triad, or a near alignment, one word in the warn color comes after the moons. A dormant moon stays hidden. The moons leave the line while you aren't connected.

### 5.2 Track a target with quick keys

<!-- id: tick.track-target -->

Set a target with `tar`, and Vosh keeps it in the status line. A quick key pairs a short name with a verb. When you type the name, the verb acts on your target.

- Type `tar` to list the people in the room. Type `tar 2` or `tar drag` to choose one by number or by part of the name. `tarn` and `tarp` go to the next or previous person. `tarclear` clears the target.
- Read the status line under the command line. When a target is set, it shows `Target` and the name. While you fight that target with the panel hidden, the line names it one time, with its health in yellow.
- Look at the room. When the `Room, time, and weather colors` preset is on, the line of your target turns bright red while the room lists them.
- Read the Vitals pane. In a fight, your opponent gets a row on top with its health.
- To set a quick key, type `#qkey <name> <verb>`, such as `#qkey gg backstab`. Then type `gg` as the first word of a command. Vosh sends `backstab` and your target. Vosh doesn't echo it, because the backend echoes the expansion instead.
- Type `#qkeys` to list the quick keys. Type `#qkey clear <name>` to clear one.

When you set a target with `tar`, Vosh also fills `$target`. So `cast dispel $target` aims at your current target. Each session keeps its own target. Your profile keeps the quick keys, so they are there after you restart Vosh, and each profile has its own. The sessions on one profile share them. A new profile starts with the `gg`, `xx`, `zz`, and `tt` slots, which have no verbs.

## Appearance and accessibility

### 6.1 Switch themes

<!-- id: make-it-yours.switch-themes -->

A theme sets the colors of the whole window, the terminal included. Themes are in Settings under Theme, in the Theme section.

- Open Settings and choose Theme.
- Click a theme in the gallery. Each theme draws in its own colors, with its name under it. Your own themes come after the built in themes. The theme applies at once and saves. You can also choose a theme with the arrow keys.
- Read the line under the gallery. It describes the theme on screen. For a built in theme, it also names the source of its colors, who made them, and their license.
- The `Vision` switch above the gallery shows every theme as a player with deuteranopia, protanopia, or tritanopia sees it. It starts on your `Color vision` from Accessibility. It is only a preview, so it changes no theme.
- To choose how the window changes theme, use `Change the theme automatically`. `Off` keeps the theme you click. `With the system` changes between the `Light theme` and the `Dark theme` you choose under it, when your system changes.
- `With the game` shows your `Day theme` from dawn in the game and your `Night theme` from dusk. So the window changes about every 6 minutes.
- High Contrast and High Contrast Light keep every text color at 7:1 or better. When `Change the theme automatically` is on `With the system`, Increase contrast in macOS settings shows them. The light one shows while your system is light, and the dark one while it is dark.
- While Increase contrast is on, a theme you click waits in its slot. It shows after you turn Increase contrast off.
- Choose the `Day theme` and the `Night theme` from any theme, light or dark. Both start on the theme that shows, so nothing changes until you choose. A click in the gallery fills the one that shows now.
- Choose a pair with a similar tone, such as Obsidian Ember by night and Gruvbox by day. Two dark themes feel like evening coming on. A dark theme and a light theme flash at every change.
- When you go offline, the window keeps the theme it showed last, even after you relaunch Vosh. It keeps it until the game gives the time again.
- To read a Ghostty, iTerm2, Kitty, or Alacritty theme file, click `Import…`. Vosh adds it to your own themes and changes to it.
- Or choose `Choose a theme` in the View menu or the command palette. It lists every theme.

A theme sets both layers of the window. The window layer covers the backgrounds, the text, the separators, and the accent. It also covers the warn, danger, and success colors. The terminal layer covers the background, the text, the cursor, the selection, and all sixteen ANSI colors. Game text takes the sixteen colors of the theme while `Use theme colors for game text` is on under Colors. It is on for every theme until you turn it off.

A new install starts on Triad, with Rubric as its light theme. The built in themes don't change. So to change one, start a custom theme from it. If the theme you use is ever gone, Vosh uses Obsidian Ember.

One Dark, Vellum, and Everforest Light are no longer in Vosh. If you chose one of them, Vosh shows the theme that replaced it until you choose another. One Half Dark replaces One Dark, Rubric replaces Vellum, and Melange Light replaces Everforest Light.

#### Use the Phosphor theme and the glow

Phosphor shows all text in one color on a dark background, as an old screen does. You choose the color. Red and yellow stay as they are, so danger and warnings stand out, until you turn off `Keep red and yellow`.

- Open Settings, choose Theme, and click Phosphor in the gallery.
- Under Glow, set the `Glow color`. Click Arctic, Green, Amber, or Violet, or move the dial to the color you want. You can also type a hex color in the field.
- Turn off `Keep red and yellow` to show red and yellow in the glow color too. Yellow shows brightest, and red shows a little less bright.
- Set `Text glow` to `Soft` or `Strong` to put a soft light around the text. It applies to the terminal and your pinned prompt. It works with every theme, but it shows best on a dark theme.
- Turn on `Glow on the status line` to put a soft light around the text in the status line.
- Turn on `Scan lines` to show thin dark lines across the terminal.
- Turn on `Scan lines on the status line` to show the lines across the status line.
- Each pane has its own glow and scan lines. Open the menu of the pane and choose `Glow` or `Scan lines`. A check shows each one that is on. The glow of a pane and of the status line uses the `Text glow` strength, and it is soft while `Text glow` is `Off`.

Each profile keeps its own glow color, Keep red and yellow, text glow, and scan lines. The glow and the scan lines of the status line and of each pane are off at first. Each layout keeps the glow and the scan lines of its panes.

#### Show your desktop through the window

Your desktop can show through the main window, and a shade can make the ground under the text darker. These work with every theme.

- Open Settings, choose Theme, and go to Glass and shade.
- Set `Shows through` to `Whole window`, `Terminal only`, or `Panels only`. `Nothing` keeps the window solid.
- Move `Opacity` to set how much of its color each part keeps. At 100% the window is solid. The bands in the terminal, the command line and your prompt keep a little more than the ground under them.
- Move `Blur` to make your desktop soft behind the window, so the text is easier to read. At 0% your desktop shows sharp.
- Set `Shade` to `Dark on the left`, `Dark on the right`, or `Dark at the edges`. The ground gets darker there, and the text keeps its brightness.
- Move `Strength` to set how dark the shade gets.
- Set `Covers` to `Terminal` or `Whole window`.

On a Mac, the blur shows only while Reduce transparency is off in the Accessibility settings of your Mac. On Windows the blur is the same at every amount above 0%. On Linux your desktop decides if the window shows through and if it blurs. Each profile keeps its own glass and shade. Both are off at first.

#### Show the map behind the text

Vosh can draw the map behind the text of the game. The map is at the right side of the terminal, to the right of column 80, where the game writes little text. It looks the same as the Map pane in `Squares`, but the room you are in has only an outline.

- Open Settings, choose Theme, and go to Map behind the text.
- Turn on `Map behind the text`. If you do not see the map, take one step in the game.
- Move `Brightness` to set how bright the map is. At 100% it is as bright as the Map pane.
- Move `Zoom` to make the rooms larger. You then see fewer rooms, and the map stays centered on your room. The Map pane has a zoom of its own.
- Leave `Dim in a fight` on to make the map less bright while you fight. Turn it off to keep the same brightness.
- Turn on `Explore mode` to see which rooms you explored.

The outline of the room you are in has the accent color of your theme. Each room has the color of its terrain, and each door has the color it has in the Map pane. When the terminal is narrow, the left side of the map fades out. When there is almost no room to the right of column 80, the map does not show. A click goes to the text and not to the map. Each profile keeps its own choice. The map behind the text is off at first.

#### Find rooms you have not explored

Explore mode shows on the map which rooms you explored. It works in the Map pane in the `Squares` style, and on the map behind the text.

- Open the map menu in the Map pane and choose `Explore mode`. Choose it again to turn it off. You can also use `Explore mode` in Settings, under Theme, in Map behind the text.
- A room you explored is filled with the color of its terrain.
- An empty room is a room you have not explored. Go there next.

The rest of the map does not change. Rooms on other floors look the same as before, so go to that floor to see which of them you explored.

Vosh counts a room when you go in, and keeps a list for each character. The room gets its color on your next step. Vosh counts rooms while explore mode is off too, so you can turn it on later.

The list is on this computer. It has only the rooms you entered while you played in Vosh. A room that you enter while you cannot see does not count. A skill that shows you another room, such as spy, counts that room.

Each profile keeps its own choice. Explore mode is off at first.

### 6.2 Create a custom theme

<!-- id: make-it-yours.build-your-own-theme -->

A custom theme starts as a copy of the theme you see. You can change any of its colors. The editor is in Settings under Theme, then Custom themes.

- Open Settings, choose Theme, and change to the theme you want to start from.
- Under Custom themes, click `New custom theme`. Vosh copies the theme you see. It names the copy after that theme, with `copy` at the end, and changes to it.
- Choose the theme you are changing in `Theme to edit`. Set its `Name` and `Description`.
- Change its colors in four groups. Accent and status holds Accent, Danger, Warning, and Success. Terminal holds the background, the text, the cursor, the text under the cursor, the selection, and the selected text. Normal colors and Bright colors hold the sixteen ANSI colors.
- To choose a color, click a swatch, or type a color in the field beside it.

Every change applies at once and saves. Your custom themes come after the built in themes in the gallery. To remove one, choose it in `Theme to edit`, click `Delete…`, and confirm.

### 6.3 Control terminal colors

<!-- id: make-it-yours.control-terminal-colors -->

The colors of game text are in Settings under Theme. The rows that help you see them are under Accessibility.

- Open Settings and choose Theme.
- Under Colors, turn on `Use theme colors for game text` to draw what the game sends in the sixteen colors of the theme. Turn it off to keep the exact colors that your MUD sends. It is on for every theme until you turn it off.
- Open `The 16 basic colors` and change them. These are the sixteen colors that game text uses while the colors of the theme are off. To change a color, use its swatch or type a hex color. The first change keeps all sixteen as your own list.
- To go back to the stock chart, click `Reset` in `Reset to the usual colors`. It stays off until you change a color.
- If you confuse red and green, or blue and green, choose Accessibility. Then choose your `Color vision` under Color and contrast. Vosh changes those colors to colors you can tell apart, in the game text and the status colors of the window. If not, keep `Typical`.
- Leave `Make highlight colors easy to read` on under Color and contrast. Vosh then makes a color that your triggers set darker or lighter when the theme would make it faint. It is on until you turn it off.

`Make faint game colors clear` is under Accessibility, then Color and contrast. It is on until you turn it off. While you play, it makes the game colors that fade on the theme easier to see. Examples are a faint room name, or a bold white that is the same as the text around it. Vosh moves each color lighter or darker with the same hue, so the red of the theme stays red.

These all draw the fitted colors. They are the terminal, your pinned prompt, the chat pane and its channel colors, and the room name under the map. They are also the game time and the moons in the status line. On a light theme, the terminal also makes some colors darker so that you can see them. These are the fixed colors that the game sends outside the sixteen colors of the theme, such as the yellow desert and the white snow of the minimap of the game.

The window, Settings, and log exports keep the theme as it was published. So it still matches the same theme in your other terminals. Only a Color vision other than Typical changes the window. It changes the status colors and, where necessary, the accent. Solarized Dark also stays as it was published during play, because its soft text is part of the scheme. This is true until you choose a Color vision other than Typical.

The 16 basic colors under Theme, then Colors, stay as you set them.

`Color vision` changes the colors that your eyes confuse to colors that they can tell apart. Color blind modes in games do the same. Typical keeps every theme as it ships. Deuteranopia and Protanopia change tells in green to blue. So tells are easy to tell apart from hits on you in red and from says in bold yellow. Reds move toward orange and blues toward violet, where the theme allows it.

Tritanopia changes blues to purple and magentas to pink. So blue is easy to tell apart from yells in cyan and from tells in green. Each color keeps the lightness of its theme where it can. A soft theme such as Kanso Zen gets enough color for the change to show.

Two channels that you could tell apart never become the same for your vision, newbie chat and immortal talk included. No color goes below the contrast that the theme keeps, or becomes too near to body text and white. Hits on you stay as far from HP at 40 percent as they were. When a color has no room left to change, it keeps its own hue.

On a theme where its own text, yells, and cabal already use all the blues, such as Tokyo Night, tells stay green. Newbie chat in bold green changes to blue only where the blues leave room. The game text follows Color vision whenever the colors of the theme draw it. This is true with Make faint game colors clear on or off, Solarized Dark included. Every window also follows it, Settings included.

Under Deuteranopia and Protanopia, the success color of the window changes to blue and danger moves toward orange. This shows in health bars, the affect chips, group health, and alert marks. Under Tritanopia, the window keeps its status colors where you can tell them apart. It makes them lighter or darker where danger is near warn or success, such as on Harbor Dark.

An accent that the theme sets stays as the theme drew it. An accent that Vosh chooses is as far from all three status colors as the hues of the theme allow. The theme editor still shows the published colors of each theme. The line under the Color vision row tells what your vision changes. A built in theme changes at once. A theme of your own plays its usual colors for a few seconds while Vosh calculates the change.

Your color vision follows your theme. So it stays the same on every character while `Theme` is on under General, in Use the same settings for all characters.

Make highlight colors easy to read covers the exact colors that a trigger or a preset uses for text, such as `{#8fa7d9}` or `{fg:244}` in `Replace with`. Vosh measures each one against the terminal background. When one is too faint, Vosh keeps its hue. It makes the color darker on a light theme or lighter on a dark theme until it is readable. A color that is already readable stays as you chose it. Your trigger keeps the color you saved.

This switch never changes the colors of the game or the sixteen colors of the theme. Make faint game colors clear covers those. A change of theme reaches the lines that come in after it. Earlier lines keep the color they were drawn in.

Other colors are with the rows they belong to. `Command color` under Sent commands, then How they look, changes the color of the local echo of every command you send. `Mark color` above it changes the color of the mark before each command, and of the mark at the start of the command line. The mark stays the grey of the bright black of your theme until you choose a color.

`Text color` and `Caret color` under Command line change the color of what you type and of the caret. They keep the text and accent colors of your theme until you choose a color. While `Color commands as you type` is on, four more rows are under it. `Aliases` start in the cyan of your theme, `Vosh commands` in its magenta, `Chat` in its yellow, and `A # command that Vosh does not know` in its danger color.

`Divider color` under Layout, then Split terminal, changes the color of the line between the history and the live tail. To choose a color, click the swatch or type a hex color such as `#fffc41`. Each one applies live. When you empty the field, it goes back to the theme default.

### 6.4 Set the fonts

<!-- id: make-it-yours.pick-your-fonts -->

The terminal font is in Settings under Text, then Terminal text. The panel font and its size are right after it, under Panel text.

- Open Settings and choose Text.
- Under Terminal text, choose a font in `Font`. JetBrains Mono ships inside Vosh, so it works on every computer. The rest of the list holds the monospace fonts installed on your computer.
- Choose a size in `Size`, from 11 to 18 pt. The default is 14. Half sizes such as 13.5 work too, and the arrow keys move a half step at a time.
- Some fonts are bitmap fonts. They have only some fixed sizes. For such a font, `Size` offers only those sizes, and a line under `Size` says so. When you choose a bitmap font, a half size moves to the nearest size the font has.
- Choose `Compact`, `Default`, or `Loose` in `Line height`.
- Under Panel text, choose a font in `Font`. It sets the font of every pane in the panel and of the status line.
- `As designed` is the default. It keeps the fonts the panes were designed in. The headers, labels, counts, and rows use the font of the menus and Settings. The game text in your affects, the chips, and chat uses your terminal font.
- `Same as terminal` draws all of it in your terminal font. `System font` draws all of it in the font of the menus and Settings. The rest of the list holds the fonts that the terminal `Font` offers.
- Choose a size in `Size` under Panel text. The headers, the labels, the rows, chat, the map labels, and the status line all get larger or smaller with it. So the panel reads as one size.
- The size starts at 12 pt, the size the panes were designed at. Half sizes work here too. `Same as terminal` follows your terminal size. The menus, the title band, Settings, and Help keep their sizes.
- To set a whole list of fonts, type it in `Font list` under Terminal text, such as `"Fira Code", "JetBrainsMono Bundled", monospace`. Vosh uses the first font in the list that you have.
- To draw bright colors in the bold weight of your font, turn on `Bright text in bold` under Theme, then Colors. It works on macOS.
- To stop text that your MUD or your prompt sets to blink, turn off `Text that blinks` under Accessibility, then Motion. It starts off when your system reduces motion.

Each change applies at once and saves. Under General, `Font and size` in Use the same settings for all characters decides one thing. It decides whether every character shares one terminal font and size, and one panel font and size.

### 6.5 Hear the game with a screen reader

<!-- id: make-it-yours.screen-reader -->

Vosh can give the game to your screen reader, such as VoiceOver on macOS or NVDA on Windows. The switches are in Settings under Accessibility, in the Screen reader section. Each switch is off until you turn it on.

- Open Settings and choose Accessibility.
- Under Screen reader, turn on `Read new game lines`. Your screen reader then reads each line that the game shows, after your gags and routes. So a line that your gags hide, or that your routes take out of the terminal, stays quiet.
- The lines that come within one pulse of the game join into one announcement. So a room look reads as one piece.
- Choose a number in `Many lines at one time`, 4, 8, 16, or 32. When more lines than that come at once, you hear how many came, and then the last line. An example is `12 lines.` and the line. It starts at 8.
- Turn on `Read your prompt` to hear your prompt after the lines of each pulse. Your prompt comes every pulse, so this starts off.
- With it off, press `Cmd+Shift+P` on macOS or `Ctrl+Shift+P` on Windows and Linux to hear your newest prompt. `Read your prompt` in the command palette does the same.
- To hear the game while you work in another app, turn on `Read in the background`. With it off, Vosh stays quiet while another app is in front.

Vosh also keeps the last 500 lines of the session in front in a list named Game lines, right after the terminal. To read back what you missed, go through it line by line with your screen reader. The list doesn't read anything aloud by itself. A session behind keeps its lines quietly. Its list shows them when you bring the session to the front. All of this works with both terminal renderers.

The prompt key works only while `Read new game lines` is on. With it off, a macro that you bound to `Ctrl+Shift+P` keeps working.

Each change applies at once and saves with your profile.

When a screen reader runs as Vosh starts and `Read new game lines` is off, the terminal tells you one time where to find it. On macOS, Vosh asks the system if VoiceOver is on. On Windows, it looks for the sign that Narrator, NVDA, JAWS, and other screen readers give the system. Linux gets no line, because no sign of a running screen reader works on all its desktops.

## Profiles and logs

### 7.1 Make and change profiles

<!-- id: characters-and-data.profiles -->

A profile has its own aliases, triggers, macros, and variables, its tracked affects, and its panes. Vosh chooses the correct profile when you connect, and again when you log in. You make and change profiles in Settings under Characters.

- Open Settings and choose Characters. Your profiles are listed on the left. Each profile that a session plays has a dot, and each profile shows its world beside it. A profile on a port that isn't the main port of the world also shows the port, as The Forsaken Lands 1825.
- Click `New profile` under the list, type a name, and press `Enter`. Names take letters, numbers, spaces, hyphens, and underscores.
- To edit a profile, select it. When you select a profile, the session you play doesn't change.
- Choose its `World`, then turn on `Use this profile when you log in`. The row names your character after Vosh has seen you log in. When you turn it on, it takes that character from any other profile on the same world. Vosh tells you so under the list.
- On a port that isn't the main port of the world, such as 1825, something different happens. A profile that claims the character on the whole world keeps it on the main port of the world. The line under the list names each claim that moved.
- Open the more menu of a profile to choose `Use this profile`, `Rename…`, `Make a copy…`, `Export to Downloads`, `Show in Finder`, `Restore from a backup…`, or `Delete…`. `Use this profile` moves the session in front to that profile.
- With two or more sessions open, the line under the list names the sessions on each profile, such as `Default plays in Tolliver's session, Build in Orla's.`

`Make a copy…` copies all of the setup of a profile, but not its world and login. You can't delete a profile that a session plays. So first change that session to another profile, or close it.

Settings edits the profile of the session in front, and follows you to the profile of another session. Unsaved changes to a list under Automation keep Settings on their profile until you save or discard them.

`Export to Downloads` saves the profile as a file in your Downloads folder. When a profile has characters, Vosh first asks which ones the file names. Each character starts off. So a profile you share names your characters only when you turn them on.

`Show in Finder` shows the file of the profile in its folder, so you can open it in a text editor. On Windows the item is `Show in Explorer`, and on Linux it is `Show the folder`. Vosh reads the file again only when a session opens the profile. So change the file while no session plays the profile, or Vosh saves over your change.

`Restore from a backup…` lists the backups that Vosh keeps of the profile, newest first. Each one shows when Vosh set it aside and how many triggers, aliases, and macros it holds. Pick one and click `Restore`. The profile goes back to what the backup holds, in every session that plays it. It keeps its world, its characters, and its plugins. Vosh first keeps what you have now as a backup, so you can restore that one if you change your mind. In loadout mode, your triggers, aliases, and macros are in the shared catalog. So a restore brings back the timers, the group switches, and the layouts of the profile, and the list shows how many timers each backup holds. The list leaves out a backup from before the move to loadouts, because it would put its old items in the shared catalog. When you rename a profile, its backups move with it. When you delete a profile, its backups go too.

The file has the presets you have on and your changes to them. So a friend who imports it sees your colors. In loadout mode it has the presets of the catalog, which every character shares. `New profile` copies both from the profile you play. `#profile reset` turns every preset off and clears your changes. `#profile load` reads both back from the file.

An older version, such as 0.8.1, runs the presets as they ship. It keeps the groups you gave their triggers. It drops your other changes the first time it opens the profile. So back in this version, the presets run as they ship, with your groups.

To bring in a profile, click `Import…` beside `New profile` and choose a Vosh profile export. Vosh shows what the file holds before anything changes. Under `Add as`, `New profile` adds it with the name you type. `Replace a profile` puts it over the profile you choose, which keeps its own world and characters.

Click `Import` or `Replace`. Vosh selects the profile and tells you under the list what happened. The profile takes all of the presets that the file has on, and all of the changes to them.

In loadout mode, the triggers, aliases, and macros in the file go into the shared catalog, never into the profile file. They go into a group with the name of the file, such as `Healer profile`. When the catalog already has a trigger or an alias with the same name in that group, or a macro of yours on the same key, yours stays. When the file has an alias name in two or more groups, only the alias that ran in that file comes in. When the file has a trigger name in two or more groups, only the trigger in the group that is first in the list comes in. The line under the list tells you about each item that stays out.

The presets of the file stay out. That is the triggers and macros they added, the list of presets that are on, and the changes to them. This is because the presets of the catalog serve every character. Under `In this file`, `Presets` says `Stay as the catalog has them`.

Plugins that the file turns on come in off, so you turn each one on under Scripts. When a trigger or an alias in the file runs Lua, Vosh names each one under a warning. This is because Lua can send commands to the game and read everything the game sends. Import profiles only from people you trust.

A new profile takes the world that the file names, with a switch for each character that the file names. A character that no other profile has starts on and goes into the new profile. A character that another profile has starts off and stays there. Turn it on to move it. When that leaves the other profile with no character, its login turns off. A new profile with no character starts with its login off.

Some settings can stay the same for every character. Under General, Use the same settings for all characters holds `Theme`, `Font and size`, `Keep your last command`, and `Check for updates`. When a switch is on, every character shares one value. When you turn it off, each character keeps its own value.

In the command line, `#profile save` and `#profile load` write and load again the file of the profile your session plays, when you ask.

Each profile reads your prompt on its own. Vosh moves the capture trigger that `#prompt` made into each profile that draws your own prompt. It turns the trigger off, and tells you one time at launch. Profiles that draw nothing then show the prompt of the game.

On The Forsaken Lands, the moved pattern changes to your prompt codes the first time the game shows them. That is when you log in, or when you type `prompt`. From then on, Vosh follows each prompt you set in the game. It keeps your design and the draw switch as they are.

Sometimes a color code conflicts with a code in that prompt. Or the pattern fills a value under a name that no prompt code fills, such as `health`. Then the pattern stays, and `#prompt` tells you why. A pattern that you set with `#prompt {regex}` never changes.

An older version of Vosh shows the prompt of the game in every profile until you turn `prompt-capture` on again under Automation. Back in this version, Vosh moves the capture into your profiles again and turns the trigger off.

### 7.2 Set up loadouts

<!-- id: characters-and-data.loadouts -->

Loadouts turn whole groups of aliases, triggers, and macros on and off from one shared catalog. Loadout mode starts with a migration from the files of each profile. The migration runs one time.

- Open Settings, choose Automation, and click `Import…`. Find the `Shared catalog` section and click `Preview…`.
- Look at the plan. The preview opens as a dialog in three sections. First it asks you to choose the version to keep of each item that your profiles hold in different versions. When only one version was on, that version is already chosen.
- `Merged as they are` counts the aliases, triggers, and macros that merge with no question. `A loadout for each character` names the groups that each loadout turns on. It also names the presets that each character gets or loses. The preview writes nothing.
- Click `Apply`. Vosh copies each profile file to `profiles/legacy/` and writes the catalog and the loadouts. It removes the aliases, triggers, and macros from each profile file. Every other setting stays with its profile, but not the presets.
- Loadout mode keeps one list of presets that are on, and every character shares it. The list starts with every preset that any profile file had on. The preview names each character that gets or loses a preset.
- Every character also shares one set of changes to the presets. Changes that your profiles agree on stay. Where two profiles changed a preset in different ways, the wizard asks which version to keep, as it does for an alias.
- Loadout mode waits for the next launch. So click `Quit Vosh` in the dialog and open the app again. Every loadout starts off. So each profile keeps on the items it had on, at launch and when you change profiles.
- Open Settings again and choose Automation, then Loadouts. Loadouts now shows after Presets. Turn on the loadouts you want to use and click `Save`. Vosh turns on all the groups of every active loadout.

The catalog keeps your folder names where it can. Each alias, trigger, and macro goes into a group that is on for exactly the profiles that had it on. So a folder that two characters filled in different ways can become more than one group.

`combat` holds what most characters kept in their combat folder. `combat (Healer)` holds the combat items that only the Healer had. `(Healer)` holds the items the Healer had outside all folders. Each profile file remembers which groups its folders became. So `#group combat on` and `#group combat off` still turn on and off exactly what that profile had in its combat folder.

When two characters had a trigger in different versions, the catalog keeps each version. The second one gets a name that adds its characters, such as `greet (Healer)`. An alias or a macro keeps the one version you choose in the wizard, because you type or press its name. Triggers keep the order each character had them in. This is because every trigger that matches a line fires in that order. When two characters had the same triggers in different orders, one of them gets its own copy of a trigger, named in the same way.

To make the catalog dormant, click `Turn all off`, then `Save`. Dormant turns off every alias, trigger, and macro that is in a group. It stays through restarts and profile changes. Items with no group always stay on.

The set of loadouts that are on belongs to the profile. While your sessions play one profile, a change in Loadouts reaches every profile that hasn't made its own choice. When sessions play two or more profiles, a change there applies only to the profile of the session in front. The other profiles keep the loadouts they have on.

When no active loadout lists any enabled groups, the loadouts set nothing. Each group then stays on or off as you left it, unless you keep the catalog dormant. While the loadouts set groups, and while the catalog is dormant, the switch on each catalog group in Automation waits. A note names the loadouts that decide the group, or says every loadout is off. Timers stay with each profile, so no loadout turns a timer group on or off.

The only edit that Loadouts makes is to turn loadouts on and off. To make or change loadouts, edit `loadouts.toml` in the app data folder while Vosh is closed. The migration wizard runs one time. It doesn't make a new catalog in these cases.

- While `catalog.toml` or `loadouts.toml` is in the app data folder.
- While `profiles/legacy/` holds the copies from an earlier run.
- While an earlier run waits to finish at the next launch.

After the move, `catalog.toml` holds your aliases, triggers, and macros. It also holds every one you add or change later. Each file in `profiles/legacy/` is a backup of its profile as it was before the move. Never copy a backup back while `catalog.toml` is in the app data folder.

If you do, Vosh puts the old aliases, triggers, and macros of the backup over the catalog. It turns on, for that character, items that only other characters had. At the next save, it puts the old versions in the catalog for every character. To keep your items, leave `catalog.toml` where it is, and change them in Automation settings.

To make a new catalog from the backups, do these steps.

- Quit Vosh first, because Vosh saves `catalog.toml` again when it quits.
- Move `catalog.toml` and `loadouts.toml` out of the app data folder.
- Copy the files in `profiles/legacy/` back over the files in `profiles/`.
- Move `profiles/legacy/` out of the app data folder too.
- Open Vosh again and run the wizard.

Each profile then comes back as it was before the move, with every setting. It loses every change that you made to its settings since then. Your items as they are now stay in the `catalog.toml` that you moved out.

### 7.3 Import a TinTin++ file

<!-- id: characters-and-data.tintin-import -->

The `#import-tintin` command reads aliases and variables from a TinTin++ `.tin` file. It loads them into the live profile. You run it from the command line.

- Type `#import-tintin <path>` with the path of the `.tin` file. `~` expands in the path.
- Read the echo. It prints `[imported <path>]` and a count line such as `[12 aliases, 4 vars]`.
- Check the `skipped (unsupported)` line. It counts by name the directives that Vosh doesn't support, so you can move them by hand.
- Check the `unparsed` count. It shows the alias or variable lines that the parser couldn't read.

The importer reads `#alias {name} {expansion}` and `#variable {name} {value}`. It also takes `#var` as a short form. Nested braces and escaped braces in the values parse correctly. The importer skips `#nop` lines and comments that start with `;`, and doesn't tell you. Imported aliases go in no group. They replace your aliases with the same name that are in no group. Variables go into profile scope, so they stay with the profile.

Example. `#import-tintin ~/aabahran.tin` imports the file from your home folder. A skip line of `event=2 ticker=1` tells you that it left out two `event` directives and one `ticker` directive.

Files from other clients go through Settings. Choose Automation and click `Import…`. Choose a MUSHclient, Mudlet, GMUD, or `CMUD or zMUD` export with `Choose file…`, or paste it into `Contents`. Leave `Format` on `Detect automatically` and click `Import`. The summary lists counts, and anything that was refused, not supported, or not readable.

Triggers from other clients go in no group. They replace your triggers with the same name that are in no group. A trigger with the name of a preset trigger stays out, so the preset keeps its own trigger. The summary lists it under `Left out, a preset uses the name`. A Vosh profile export goes in under Characters, with `Import…` beside `New profile`.

### 7.4 Search session logs

<!-- id: characters-and-data.search-logs -->

Vosh logs every session automatically. You can search the logs with regular expressions. A script can keep lines out of the log, as Script Vosh with Lua at 3.8 shows. A log is the record of one connection, so a session that connects three times saves three logs. The search is in Settings under Logs.

- Open Settings, choose Logs, and click `Search logs…` in the Session logs section. The row counts your saved logs and lines.
- Type a pattern in the search field. Patterns are regular expressions, and the view searches as you type.
- For case sensitive matching, click `Aa`.
- In the menu at the right, choose what to search. The view opens on `Last 7 days`. `This session` reads what the selected session saved since Vosh opened. `Last 30 days` and `All time` go further back.
- Each choice reads the world that the selected session dials. To search only one connection, choose it under `One log`.

The view shows the newest 500 matches under day headings, oldest first, so it reads like the terminal. The count beside the pattern reads like `Newest 500 of 2,423 lines`. Earlier matches load as you scroll up.

Each line keeps its original colors. Your matches are marked as the find bar marks them. With no pattern, the view shows the newest lines. To go back, click `Logs` in the breadcrumb.

To see what came before and after a match, click the time at the start of its line. The view opens the log of that line with no pattern. It shows the line in the middle, with up to 100 lines after it and the lines before it. Earlier lines load as you scroll up.

Example. The pattern `dragon|wyvern` finds lines that hold either word.

To keep a copy outside Vosh, click the save button to the left of the menu. Choose `Plain text (.txt)`, `With colors (.log)`, or `Web page (.html)`. If you first turn on `Include times` in the same menu, each line starts with the time it came in, as the log view shows it. When the file covers more than one day, the date of each day is above its lines.

Vosh saves every line that the menu chooses, oldest first, to your Downloads folder. The file has a name such as `Vosh log, last 7 days.txt`. The count beside the pattern names the file. A `.log` keeps the colors of the game, so `less -R` or `cat` in a terminal shows them. A web page opens in any browser in the colors of the theme you see when you save. Its heading names your character, the world, and the time it covers.

A file you save shows `> (hidden)` for every line that `#logs forget-passwords` would clean. So the file never holds a password, even one that the log still keeps. With one log chosen, the copy button beside the menu copies that whole log to your clipboard as plain text. Those lines are hidden in the same way.

The count on General doesn't include connections to `127.0.0.1` and `localhost`. The store is `logs.sqlite` in the app data folder. It fills on every connection, so logging needs no setup. To leave a character out, turn off `Keep a log of each session` in the Session logs section. Its sessions then save nothing from the next connection on. A connection to `127.0.0.1` or `localhost`, such as a test server you run beside Vosh, saves nothing until you turn `Keep a log of each session` on.

`Keep logs for` in the same section keeps your logs `Forever` until you choose `1 year`, `90 days`, or `30 days`. Then, once a day, Vosh deletes each whole log that ended longer ago than that. It gives the disk space back a little at a time. A heavy week of play takes about 85 MB.

The first time Vosh deletes a log from a file that an older version wrote, it rebuilds the file one time. On a large log this takes a few seconds. Your game continues while it does. The log writes the lines it held back when the rebuild ends. A search waits until it finishes, and so does a connection, even the reconnect after a drop. Every character shares this setting, because they share one log file.

The log keeps what the game sent and each line you sent, marked `> `. Each line of a snoop starts with the name of the player you snooped, such as `Tolliver|`. So the pattern `^Tolliver\|` finds what the screen of Tolliver showed. Lines that you type at a password prompt aren't saved. Each one shows as `> (hidden)` in its place.

Older versions of Vosh saved those lines in full. So a log saved before you updated can still show your password after a `> `. The game also shows two kinds of password as you type them. These are the password you set for a new character, and any password you give a command such as `password <old> <new>`. The log saves those in full in every version.

To share a part of your play, save it as a scene. With one log chosen, click `Save a scene…` beside the copy button.

To start from the newest log of the session in front, on its last 15 minutes, click `Save a scene…` beside `Search logs…`. Or right click the terminal and choose `Save a scene…`. Choose the log. Then type the time the scene starts in `From` and the time it ends in `To`. Or click a time in the preview to start on that line, and Shift click a time to end there.

`Prompts` and `Your commands` start off. `Channels left out` starts with tell, newbie, pray, immortal, and imp. A tell counts both ways, the tells you send and the tells you get. To keep a channel, click its close button. To leave out another channel, click `Add`.

The lines before you play and after you go back to your account menu never go in. So a scene never names your other characters.

The preview shows every line of the range. What stays out is faint, with the reason beside it. Choose `Text`, `ANSI`, or `HTML` and click `Save scene`. Vosh saves the file to your Downloads folder. Its name has the first room in the range and the day, such as `Thickening Woods, October 3.html`. The main window tells you so, with a button that shows the file.

An HTML scene opens in any browser with the colors of the theme you see when you save. It has a heading with the place, your character, and the time. A line at the end tells what was left out. Lines saved before this version of Vosh have no tag. So Vosh finds their prompts and channels by their text, and a note above the preview tells you so. While `Keep a log of each session` is off for the profile, `Save a scene…` does nothing.

Type `#logs forget-passwords` to count the lines that hold a password. Vosh tells you how many it found and in how many logs. It never shows the lines. Type `#logs forget-passwords now` to blank them. Each one then reads `> (hidden)`. Vosh rewrites `logs.sqlite`, so the old text is also gone from the disk.

On a large log this takes a few seconds, and new game text waits until it finishes. The rewrite needs free disk space of about the size of `logs.sqlite`. When Vosh can't finish it, the lines stay blank and Vosh tells you so. The next `#logs forget-passwords now` finishes the rewrite. A backup of your disk, such as Time Machine, keeps its own copy of the old file. If you copied or shared one of those logs, change your password in the game.

### 7.5 Check for updates

<!-- id: characters-and-data.stay-updated -->

Vosh checks for new builds and installs them in place. The controls are in Settings under General, in the Updates section.

- Open Settings. General opens by default. The Updates heading reads `You have Vosh <version>.` beside a `Check now` button.
- Click `Check now`. The line reads `Checking for updates…`, then `Vosh is up to date.` when there is no newer build.
- When a build is ready, the line reads `Vosh <version> is ready.` and the button changes to `Install and restart`. Click it. Vosh installs the build and starts again on it.
- To check at every start, turn on `Check for updates when Vosh opens`. It is off by default. With it on, a banner shows in the main window when an update waits.

Updates download from the GitHub releases of the project. Vosh checks the signature of every build before it installs it.

`Check for updates` is one of the four switches under Use the same settings for all characters, also in General. It is on by default, so one setting covers every character. Turn it off when you want one character to check at launch and the others to stay quiet.

## Problems

### 8.1 Switch terminal renderers

<!-- id: fix-it.terminal-renderer -->

Vosh ships two terminal renderers. On macOS the native GPU surface draws the terminal by default. The `#nativesurface` command changes between it and the xterm renderer from the command line. Windows and Linux always use the xterm renderer, whatever the switch says.

- To draw with the xterm renderer, type `#nativesurface off`.
- To draw with the native surface, type `#nativesurface on`.
- To go back to the macOS default, the native surface, type `#nativesurface default`.
- Restart Vosh. The switch applies only when you restart. The echo reminds you with `restart Vosh to apply`.

The command runs fully in the frontend. It stores your choice locally under the key `vosh.nativesurface`. A bad argument echoes `[usage #nativesurface on | off | default]`.

On Windows and Linux, Settings under General, then Advanced, holds `GPU rendering`. It draws the xterm renderer with your graphics card. When the terminal draws incorrectly, turn it off, then restart Vosh.

If the text shows in the wrong typeface, open Settings and choose Text, then Terminal text. The default font is JetBrains Mono. It ships inside Vosh and works on every computer.

A font list that an older Vosh saved can name a font that Vosh no longer ships. Then the terminal draws in JetBrains Mono. Install the font you want, or choose it in `Font`. The default size is 14.

When the panes or the status line show the wrong typeface or size, check `Font` and `Size` under Panel text, right after Terminal text.

Under General, `Font and size` in Use the same settings for all characters decides one thing. It decides whether every character shares one terminal font and size, and one panel font and size. Turn it off to let each character keep its own.

### 8.2 Repair a connection

<!-- id: fix-it.reconnect -->

The session button in the title band holds the connection controls. Its dot shows idle, connecting, connected, or an error. After a connection stops, the button reads `Not connected`, with the name of your character if you were logged in. Point at it to see why.

- Click the session button and choose `Disconnect`. Wait for the dot to go idle.
- To check the address of this session, choose `Edit the connection…`. The form holds `Host`, `Port`, and `Use TLS`. The defaults are `play.theforsakenlands.com` on port `1848` with TLS off. Click `Save`.
- Choose the `Connect to` row, or press `Cmd+R` on macOS or `Ctrl+R` on Windows and Linux.

`Use TLS` puts the connection in TLS. Set it to match what the server offers on that port. The default port `1848` needs it off. Settings under General, then Connection, edits the same address for the session in front. It has the `World`, `Host and port`, and `Use TLS` rows. Its `Connect again if the connection stops` row turns the reconnect after a drop on or off for the profile of that session. For The Forsaken Lands on port `1848`, the `Connect through Cloudflare` row also shows.

A disconnect has other effects. Session variables clear when the next connection opens, so nothing you set with `#var` lasts longer than its connection. Profile variables stay.

When a connection ends, Vosh shows two faint lines in the terminal. The first line gives the time the connection opened, how long it lasted, and the round trip time, as an average and a range. The second line gives the number of lines you sent, how long ago the last one went, and the lines and data the game sent. Lines that your triggers, timers, and scripts sent count as yours. When Vosh reconnected after a drop, the second line also gives the number of times. When the game does not answer the messages of Vosh and your system gives no round trip time, Vosh leaves it out.

The chat pane empties when you choose `Disconnect` or connect to another world. It keeps its lines through a drop and the reconnect after it. When you reconnect, Vosh compares the host and port with your profiles and changes to the best match automatically. After login, it changes to the profile set to log in as your character.

Two other places have the same controls. On macOS the Session menu in the menu bar has the `Connect to` row, `Edit the connection…`, `New session…`, and `Disconnect`. The command palette (`Cmd+K`) runs the `Connect to` row or `Disconnect`.

The status line shows how long the game takes to answer you, just before the tick, such as `38ms`. Your computer measures it on the connection, so nothing more goes to the game. It stays dim while you can't feel the delay. From 300 ms, it turns the warn color, because then your commands start to come a pulse late. From one second, it shows seconds in red, such as `1.4s`.

When a command you sent is stuck on its way to the game, the reading counts up from the moment you sent it. So you see a stall while it happens. Anything the game sends ends the wait, a line or a GMCP packet. What you type while a skill lags you never counts, because the game holds it until the lag ends. If the game sends you nothing for more than half a minute after a command, that also counts as a stall. The lines you write into a note never count, because the game doesn't answer them.

The reading shows the session in front. It comes with the first answer of the game, and goes away with the connection. Point at it to read `Round trip to the game`. In a narrow window, a reading under 300 ms goes away before the game time does. A slower reading always stays.

To find out whether a delay came from you or from the game, type `#lag`. It prints the round trip now and how it usually runs over the last 10 minutes. It also prints each stall since you connected, with when it started, its worst reading, and how long it lasted. A stall that waited on a command started when you sent the command, so its time and length are correct. A stall is any period at 300 ms or more. Vosh keeps the last 20 stalls of each session.

### 8.3 Find your data on disk

<!-- id: fix-it.data-on-disk -->

Vosh keeps all of its data in one app data folder named `com.aabahran.vosh`.

- On macOS, open `~/Library/Application Support/com.aabahran.vosh`.
- On Linux, open `~/.local/share/com.aabahran.vosh`.
- On Windows, open `%APPDATA%\com.aabahran.vosh`.

These are the contents of that folder.

- `profiles.toml` lists your profiles and names the active one. After you open a second session or name one, it also lists your sessions in order. Each session has its name, its world, and the profile it plays, so they come back at your next launch.
- `profiles/<name>.toml` holds the snapshot of each profile. It has the connection defaults, aliases, variables, triggers, timers, tick config, and macros. In loadout mode the aliases, triggers, and macros are in `catalog.toml` instead, and the profile file keeps the rest.
- `profiles/legacy/` holds a copy of each profile file as it was when the loadouts migration ran.
- `global.toml` holds the UI preferences that all profiles share.
- `catalog.toml` and `loadouts.toml` show when loadout mode is active.
- `logs.sqlite` stores the session logs, with the `-wal` and `-shm` files beside it.
- `scrollback.txt` keeps the newest terminal lines of the first session you opened, across restarts. It keeps as many lines as `Lines in the scrollback` under Logs in Settings says. Each later session keeps its own lines in a file with its number, such as `scrollback-2.txt`.
- Vosh writes each scrollback file when a connection ends, every few minutes while it runs, and when you quit. So a crash loses at most a few minutes of it. When you close a session, Vosh deletes its file.
- `maps.sqlite`, if you have one, holds rooms that older builds recorded. Vosh no longer reads or writes it.
- `affect_full.toml` remembers the most hours that Vosh saw for each affect, for each character.
- `explored.sqlite` holds the rooms that each character explored, with the `-wal` and `-shm` files beside it.
- `scripts/` holds Lua files for `#script load`.
- `plugins/` holds plugin folders, each with a `manifest.toml`.

Every TOML save is safe by design. Vosh writes the new text to a temp file. It copies the old file to `<file>.bak.<timestamp>`, with a timestamp in milliseconds. It then puts the temp file in place in one atomic step, and keeps the ten newest backups. A save that changes nothing keeps no backup, so the ten backups are your last ten changes. A save that fails leaves the old file in place. To undo a bad profile edit, use `Restore from a backup…` in the menu of the profile under Characters.

A `profile.toml` that is still at the root is the single profile file of the builds before named profiles. Vosh moves it to `profiles/default.toml` the first time a build with named profiles starts.

## Reference

### 9.1 Slash commands

<!-- id: reference.slash-commands -->

These are all the slash commands that Vosh knows today. Each entry gives the forms of the command, what it does, and an example to type. `#help <command>` shows the same in the terminal, such as `#help trigger`. The answer shows in a card, and its See also line names related commands.

- `#help` prints the summary of every command. `#help <command>` tells you about one command and gives an example. The command can have its `#` or not. `#help <words>` with other words opens Help on those words.
- `#alias <name> <expansion>` makes an alias, or replaces it. An alias is a short word that sends a longer command. In the expansion, `%1` to `%9` are the words you type after the alias, and `%0` is all of them. A part of the expansion that starts with `#` is a slash command, and Vosh runs it where it is in the line. So `#alias quiet #group Highlights off;look` turns the group off and then looks. Put braces around the expansion to keep it as you type it. So `#alias kb {kick;bash}` makes an alias that sends both. Example. `#alias gs get %1 from sack`
- `#unalias <name> [group]` removes an alias. Add the group when two groups have an alias with that name.
- `#aliases` lists the aliases.
- `#var <name> <value>` sets a variable of this session. `#var <name>` shows it. Write `$name` in an alias or in `#echo` to use the value. Example. `#var tank Maren`
- `#unvar <name>` removes a variable or a list from this session and from the profile. `#vars` lists the variables.
- `#list <name> add <items>` adds items to a list. Put two words in braces to keep them as one item. Example. `#list loot add sword {iron key}` Also, `#list <name> insert <n> <item>`, `#list <name> delete <n>`, and `#list <name> set <n> <item>` change the item at place `n`. `#list <name> find <item>`, `#list <name> sort`, and `#list <name> clear` find an item, sort the list, and empty it. `#list <name> keep` keeps the list in the profile. `#list <name>` shows a list. Read one item as `$name[1]`. `#lists` lists the lists.
- `#trigger <name> {pattern} <action> [args]` makes a trigger, or replaces it. The pattern is a regular expression. The actions are `highlight`, `gag`, `replace`, `send`, and `route`. Example. `#trigger tell-glow {tells you} highlight bright_yellow bold` A `replace` can color text with the tokens that `Replace with` takes in Settings. Example. `#trigger fly {flies (\w+)} replace flies {red}$1{reset}` Hex colors work too. Example. `#trigger glow {blah} replace {#123456}blah{reset}` `#trigger <name> [group] on|off` turns one trigger on or off. It stays that way. Add a time to turn it back after that time, such as `#trigger tells off 30` for 30 seconds, or `5m`, or `2h`. Add `session` to turn it back when the connection ends. A trigger that waits to turn back also turns back when the connection ends. `send` in a trigger can have a slash command in it. Vosh runs a part of the send that starts with `#` and sends the other parts to the game. So one trigger can turn off a group, as in `#trigger calm {You are no longer fighting} send #group Fight off`. Text that the game sent can fill `$1`, but it can never start a command. A send can't run `#script load`, `#script reload`, `#import-tintin`, or `#profile`.
- `#untrigger <name> [group]` removes a trigger. Add the group when two groups have a trigger with that name. `#triggers` lists the triggers by priority.
- `#highlight [color] [styles] <words>` colors a word or a phrase in every line. `#high` is the short form. With no color, the words show in bright yellow. A color is one of the sixteen names or a color of your own as `#rrggbb`. Example. `#highlight red Orla`
- `#unhighlight <words>` stops the color. `#unhigh` is the short form. `#highlights` lists the words you highlight.
- `#gag <words>` hides each line that has the words. The words match as they do for `#highlight`. Example. `#gag You are hungry`
- `#ungag <words>` shows those lines again. `#gags` lists the words you hide lines by.
- `#prompt game {setting}` and `#prompt fight {setting}` read your prompt in this profile from the codes of your PROMPT and fight prompt. `#prompt {regex}` reads it with a pattern. `#prompt` tells you how Vosh reads it. `#unprompt` stops reading it.
- `#prompt draw on|off` draws your design in place of your prompt in this profile, or shows the prompt of the game.
- `#prompt show text|lifted|pinned` shows your prompt in this profile in the text, lifted on a band in the text, or pinned above the command line. Example. `#prompt show pinned`
- `#prompt default` puts the default design of Vosh in place of the design in this profile. It keeps your design as an earlier design.
- `#group <name> on|off` turns a group of triggers, aliases, macros, and timers on or off for every session on the profile. The group stays that way until you change it. `#group <name> on|off <time>` turns it back after that time, such as `#group Fight on 30`. The time takes the forms that `#delay` takes. `#group <name> on|off session` turns it back when the connection ends. `#group <name>` shows its state. `#groups` lists the groups. Example. `#group Highlights off` When a trigger, a timer, or Lua turns a trigger or a group on or off, Vosh does not show a line about it. To see these lines, turn on `Show when automation turns a trigger or group on or off` in Settings under Sent commands, then What shows. When you type the command, the line always shows.
- `#tick`, `#tick interval <secs>`, `#tick reset`, `#tick on {pattern}`, `#tick off`, `#tick fire <command>`, `#tick nofire`, `#tick sound on|off`, `#tick disable`, and `#tick enable` control the tick timer. `#tick reset` starts the count of this session again.
- `#tick warn`, `#tick warn at <secs>`, `#tick warn message <text>`, `#tick warn color <name>`, and `#tick warn off` set the tick warning. Example. `#tick warn at 5`
- `#delay <time> <command>` runs a command one time, after the time. The time is in seconds, such as `30` or `0.5`, or as `500ms`, `5m` or `2h`. The command runs as a line that you type, so it can be an alias or a slash command. `#delay` lists the commands that wait. `#delay cancel` removes them all. The commands that wait go away when the connection ends. Example. `#delay 30 stand`
- `#loop <count> <command>` runs a command that number of times, one after another. `#<count> <command>` does the same, such as `#5 kick`. To run two or more commands each time, put them in braces with `;` between them. Each time, the commands run as a line that you type, so they can be aliases or slash commands. Vosh sends all the commands at one time and does not wait for the game. So a slash command in the loop, such as `#showme`, shows its text before the game answers. A count can be up to 10000. Example. `#loop 3 {kick;look}`
- `#lag` prints the round trip to the game now, and how it usually runs over the last 10 minutes. Then it prints each stall since you connected, with its time, its worst reading, and how long it lasted. Example. `#lag`
- `#script load <name>` loads a Lua file from your scripts folder and runs it. `#script reload` reads every loaded script again and runs it. `#scripts` lists the scripts. Example. `#script load healer`
- `#lua <code>` runs one line of Lua. Example. `#lua mud.echo("hello")`
- `#echo <text>` prints text in your terminal and sends nothing to the game. Variables fill in, so an alias or a timer can show you a value. `#showme` does the same. Example. `#echo tank is $tank`
- `#profile save`, `#profile load`, and `#profile reset` manage the profile snapshot. A load or a reset reaches every session on the profile. In loadout mode all three only show notices. Example. `#profile save`
- `#import-tintin <path>` imports TinTin++ aliases and variables. Example. `#import-tintin ~/mud/main.tin`
- `#logs forget-passwords` counts the lines in your session log where you sent a password. `#logs forget-passwords now` blanks them. Example. `#logs forget-passwords`
- `#record <name>` starts to record what you type in this session. `#record` shows the status. `#record cancel` discards the recording. `#endrec` saves it as an alias. Example. `#record buffs`
- `#target <args>` works like `tar`. `#target clear|next|prev`, `#tarn`, `#tarp`, and `#tarclear` are its slash forms. Example. `tar nymph`
- `#qkey <name> <verb>` sets a quick key. A quick key sends its verb at your target. `#qkey clear <name>` clears it. `#qkeys` lists the quick keys. Example. `#qkey gg kill`
- `#walk <steps>` walks a string of directions one room at a time. A number before a direction repeats it. `#walk` tells how many steps are left. `#walk stop` stops the walk. Example. `#walk 3n2e`
- `#nativesurface on|off|default` sets the renderer on macOS. The change applies when you restart. Example. `#nativesurface default`

Targeting also works with no `#`. Type `tar` to list, `tar <N>` or `tar <substr>` to choose, `tarn` and `tarp` to go through the list, and `tarclear` to clear.

An unknown command points you to `#help`. Errors echo in square brackets.

### 9.2 Keyboard shortcuts

<!-- id: reference.keyboard-shortcuts -->

These are all the built in keys of Vosh, grouped by where they work. On macOS the window shortcuts use `Cmd`, because `Ctrl` belongs to your macros there. The one exception is `Ctrl+Cmd+S`, the key that macOS gives a sidebar. Windows and Linux use `Ctrl`.

Anywhere in the main window.

- `Cmd+K` opens and closes the command palette.
- `Cmd+F` opens the find bar. When you press it again, it puts the caret back in the find bar.
- `Cmd+R` connects the session in front while it isn't connected.
- `Cmd+,` opens Settings.
- `Cmd+/` opens Help.
- `Cmd+Shift+L` shows or hides the panel.
- `Cmd+\` opens or closes the scrollback split.
- `Cmd+J` moves into the snoop while one is open. When you press it again, it goes to the next tab.
- `Cmd+Shift+P` reads your newest prompt aloud while `Read new game lines` is on under Accessibility.
- `Cmd+Option+1` opens Settings on Timers, `Cmd+Option+2` on Aliases, `Cmd+Option+3` on Triggers, and `Cmd+Option+4` on Macros. They also work in Settings. On Windows and Linux the keys are `Ctrl+Shift+1` to `Ctrl+Shift+4`.

For your sessions, in the main window.

- `Cmd+T` opens a new session.
- `Cmd+1` to `Cmd+9` bring the session at that place in the sidebar to the front. Hold `Cmd` for a moment and each row shows its key.
- `Cmd+Shift+]` goes to the next session and `Cmd+Shift+[` to the session before. After the last session, they go round to the first. They use the bracket keys, whatever your keyboard layout types on them.
- `Cmd+W` closes the session in front. It asks first while the session is connected. With one session it closes the window.
- `Cmd+Shift+W` closes the window. It asks first while a session is connected.
- `Ctrl+Cmd+S` hides or shows the sessions sidebar while two or more sessions are open. In a window too narrow for it, the sidebar slides in over the terminal. On Windows and Linux the key is `Ctrl+Shift+S`.

A macro on one of these keys, or on one of the four Settings keys, keeps the key in every session on its profile. Settings tells you so at the top of the macro. The other keys above win over a macro.

On macOS, `Cmd+W` in Settings or Help closes that window. `Cmd+Q` quits Vosh. `Cmd+Q` asks first while two or more sessions are connected.

In the command line.

- `Enter` sends. `Shift+Enter` adds a new line for text with more than one line. In password mode it sends instead.
- `Tab` and `Shift+Tab` go through tab completion. The candidates are your history words, the characters in the room, and names you saw recently. On an empty line, `Tab` moves to the panel and `Shift+Tab` moves back to the terminal.
- `ArrowUp` and `ArrowDown` recall history, filtered by the prefix you already typed.
- `PageUp` and `PageDown` page the scrollback. On macOS press `Fn+Up` and `Fn+Down`.
- `Escape` cancels a paste burst that is in progress, stops a walk, closes the scrollback split, and takes the terminal back to the live tail.
- `Home` and `End` move the caret to the start and end. On macOS `Cmd+Left` and `Cmd+Right` or `Fn+Left` and `Fn+Right` do the same. Add `Shift` to extend the selection.
- `Cmd+A` on an empty command line selects the whole terminal, scrollback included.
- `Cmd+C` with nothing selected in the command line copies the terminal selection.

In the find bar. `Enter` finds the next match, and `Shift+Enter` finds the previous match. `Escape` closes the bar and clears the highlights.

In a snoop. `Cmd+F` opens Find on the tab in front. `Cmd+C` copies what you select. `Escape`, or any key that types, puts you back on the command line.

In the command palette. `ArrowUp` and `ArrowDown` move the selection, and `Enter` runs the entry. `ArrowRight` opens a list such as Choose a theme. `ArrowLeft` or `Backspace` goes back out of it. `Escape` goes back or closes the command palette.

In the right click menu. `ArrowUp` and `ArrowDown` move through the items, and `Enter` chooses one. `ArrowRight` opens the Settings list, and `ArrowLeft` goes back out of it. `Escape` closes the list, then the menu.

In Settings and Help. `Cmd+F` puts the caret in the search. `ArrowUp` and `ArrowDown` move through the results. `Escape` clears the search. In Help, `Enter` goes to the next match in the topic you read, and `Shift+Enter` goes to the previous match.

In an Automation list in Settings. `ArrowUp` and `ArrowDown` move through the group headings and items. `Home` and `End` go to the first and the last item. On a heading, `ArrowLeft` folds its group and `ArrowRight` opens it. `Tab` from a heading goes to its group switch, and `Space` turns the switch on or off. Hold `Shift` with `ArrowUp` or `ArrowDown` to select many items. While you select items, `Space` selects or clears the item with the focus, `Cmd+A` selects all the items that show, and `Escape` stops. The menu key or `Shift+F10` opens the menu of an item. On a heading, they open the menu of its group.

Mouse on the terminal. Wheel up opens the scrollback split. Middle click closes the split and goes back to the live tail. Right click opens the right click menu.

To bind your own keys as macros, go to Settings under Automation, then Macros. Canonical names look like `F1`, `Ctrl+N`, `Shift+F5`, and `Ctrl+Alt+Numpad7`. While the `Numpad movement` preset is on, `Numpad8`, `Numpad6`, `Numpad2`, and `Numpad4` walk north, east, south, and west. `Numpad9` and `Numpad3` go up and down.

### 9.3 Prompt script

<!-- id: reference.prompt-codes -->

The prompt script is your prompt as text. The `Edit the prompt` window shows it when you click `Script`. `Edit the prompt as text…` in the command palette opens it too. Your vitals text uses the same script.

```text
<{hp of-max by-fullness}hp {mana of-max}m {move of-max}v> {exits}
{if fight}
  {opponent red} {opponent_hp bar 10 ticks red}
{end}
```

This prompt shows your Health, Mana, and Moves with their maximums, and then the exits. In a fight, a second line shows the name of your opponent and a red bar of its health.

- Text shows as you type it.
- A value goes in braces. `{hp}` shows your Health.
- The words after a value change how it shows. `{hp bar 10 ticks red}` shows your Health as a red bar of ticks, 10 characters wide.
- A new line in the script starts a new line in your prompt. A line that has only `if`, `else`, `end`, or a note does not show.
- To color text, put it in quotes in braces, as in `{"hp" gray}`.
- To show a brace, type it two times, as `{{` or `}}`.

When you type `{`, a list of values opens. Type more of the name, and then press `Enter` or `Tab`. After a value, the list shows the words that you can use with it. The line under the script tells you what the word at the cursor does.

When Vosh can't read the script, the line under it tells you where the problem is and what to write. Your prompt in the game doesn't change until you correct it.

Older versions of Vosh used codes such as `%hp` and `%{if:fight}`. Paste a design with those codes, and Vosh changes it to script.

#### Values

A percent sign after a name gives the percent, as in `{hp%}`. You can use it with each value that has a maximum.

| Value                                            | What it shows                                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `hp` `mana` `move`                               | Your Health, Mana, and Moves.                                                                                                        |
| `maxhp` `maxmana` `maxmove`                      | The maximum of each one.                                                                                                             |
| `hp_change` `mana_change` `move_change`          | The change since your last prompt, such as +34 or -12.                                                                               |
| `hp_tick` `mana_tick` `move_tick`                | The change over the last tick.                                                                                                       |
| `fight`                                          | True in a fight. Use it in a test.                                                                                                   |
| `opponent` `opponent_hp` `opponent_cond`         | The name, the health, and the condition of your opponent.                                                                            |
| `tank` `tank_hp`                                 | The name and the health of the character that your opponent fights.                                                                  |
| `pos`                                            | Your position, such as standing.                                                                                                     |
| `name` `race` `class` `level`                    | Your name, race, class, and level.                                                                                                   |
| `target`                                         | The target that you set.                                                                                                             |
| `lang` `stallion` `afk`                          | The language you speak, your stallion, and whether you are away.                                                                     |
| `aff:armor`                                      | The ticks that an affect has left. Put the name of the affect after the colon, with `_` for a space.                                 |
| `missing`                                        | How many of your tracked affects you don't have.                                                                                     |
| `slot1` to `slot10`                              | The affect slots of your prompt in the game.                                                                                         |
| `leader` `group_size` `group_low`                | The leader of your group, its size, and the member with the lowest health.                                                           |
| `member_hp:1` `member_mana:1` `member_move:1`    | The vitals of one member. Use the number of the member in the group, or the name.                                                    |
| `member_level:1` `member_class:1` `member_tnl:1` | The level and the class of one member, and the experience to the next level.                                                         |
| `gold` `bank` `exp` `tnl`                        | Your gold, your gold in the bank, your experience, and the experience to your next level.                                            |
| `trains` `pracs` `rp` `cabal` `cp`               | Your trains, practices, RP points, cabal, and cabal points.                                                                          |
| `room` `room_num` `area` `area_num`              | The name and the number of the room and of the area.                                                                                 |
| `exits` `terrain` `sector` `region` `region_num` | The exits, the terrain, and the region of the room, with their numbers.                                                              |
| `weather` `temp` `people` `things`               | The weather, the temperature, and how many people and things are in the room.                                                        |
| `hour` `day` `month` `year`                      | The hour and the date in the game.                                                                                                   |
| `sky` `sun` `moon1` `moon2` `moon3`              | The sky, the sunlight, and the phases of Lysenties, Nercuros, and Dyphrities.                                                        |
| `eclipse` `triad` `near`                         | True in an eclipse, in a triad, or when the moons are near alignment.                                                                |
| `tick` `time` `date`                             | The seconds to the next tick, and the time and the date on your computer.                                                            |
| `profile` `raw`                                  | The name of your profile, and the full prompt of the game.                                                                           |
| `wizi` `incog` `pacify` `olc` `olc_vnum`         | Values for the staff of the game.                                                                                                    |
| `queue:bugs`                                     | The count of a staff queue. The names are `bugs`, `notes`, `ideas`, `typos`, `penalties`, `votes`, `dcheck`, `journals`, and `apps`. |
| `gmcp:Char.Vitals.hp`                            | A field from the data that the game sends.                                                                                           |

A plugin can add values of its own. They show at the end of the list.

#### Words that change a value

| Script                       | What it does                                                                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{hp bar 10}`                | Shows a bar 10 characters wide.                                                                                                                             |
| `{hp bar 10 ticks}`          | Shows the bar in a different look. The looks are `blocks`, `smooth`, `ticks`, `dashes`, `slats`, `line`, `shade`, `medium`, `braille`, and `braille-thick`. |
| `{tnl bar 10 flip}`          | Turns the bar around. The bar gets longer as the number goes down.                                                                                          |
| `{hp inset 12}`              | Shows a bar with the numbers in it.                                                                                                                         |
| `{hp classic 10}`            | Shows the percent, a thin line, and then the numbers.                                                                                                       |
| `{hp inset 12 numbers gold}` | Sets the color of the numbers in an inset bar.                                                                                                              |
| `{hp spark 14}`              | Shows the last minute as a small chart. It works with `hp`, `mana`, and `move`.                                                                             |
| `{hp of-max}`                | Shows your Health and its maximum, as in 850/900.                                                                                                           |
| `{hp max}`                   | Shows only the maximum, as in 900.                                                                                                                          |
| `{hp% rounded}`              | Rounds the percent to the nearest number.                                                                                                                   |
| `{hp% no-sign}`              | Shows the percent without the % sign.                                                                                                                       |
| `{gold short}`               | Shows 75210 as 75k.                                                                                                                                         |
| `{gold thousands}`           | Shows 75210 as 75.2K.                                                                                                                                       |
| `{gold grouped}`             | Shows 75210 as 75,210.                                                                                                                                      |
| `{room trunc 20}`            | Shows 20 characters at most.                                                                                                                                |
| `{hp pad 5}`                 | Adds spaces before a short value to make it 5 characters wide.                                                                                              |
| `{pos upper}`                | Shows all letters as capitals.                                                                                                                              |
| `{pos cap}`                  | Shows the first letter as a capital.                                                                                                                        |
| `{target or "nobody"}`       | Shows nobody when you have no target. You can use any text.                                                                                                 |
| `{hp_change zero}`           | Shows 0 when nothing changed.                                                                                                                               |
| `{hp_change plus-minus}`     | Shows ±0 when nothing changed.                                                                                                                              |
| `{people names}`             | Shows the names of the people in place of how many there are.                                                                                               |
| `{aff:haste label}`          | Shows haste while you have the affect.                                                                                                                      |
| `{aff:haste off}`            | Shows haste while you do not have the affect.                                                                                                               |
| `{tick unit}` `{temp unit}`  | Adds the unit, as in 14s or 61°F.                                                                                                                           |
| `{tick since}`               | Shows the seconds since the last tick.                                                                                                                      |
| `{time seconds}`             | Shows the time with its seconds, as in 15:04:05.                                                                                                            |
| `{date full}`                | Shows the full date, as in 2026-12-24.                                                                                                                      |
| `{hour word}`                | Shows the hour as 3 pm.                                                                                                                                     |
| `{hour ampm}`                | Shows the hour as 3PM.                                                                                                                                      |
| `{moon1 icon}`               | Shows the phase of the moon as a picture.                                                                                                                   |
| `{moon1 word}`               | Shows the phase in a short word, such as full.                                                                                                              |
| `{moon1 name}`               | Shows the phase in the words of the game.                                                                                                                   |
| `{group_low name}`           | Shows the name of the member without the percent.                                                                                                           |
| `{exits game}`               | Shows the exits as the game writes them, as in [Exits: S]. Add `game-color` to use the color of the game too.                                               |

#### Colors and styles

| Script                     | What it does                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{hp red}`                 | Uses a color of your theme. The colors are `red`, `orange`, `gold`, `green`, `cyan`, `blue`, `purple`, `gray`, `light-gray`, `white`, and `black`. |
| `{hp bright-red}`          | Uses the bright color. It works with red, gold, green, cyan, blue, and purple.                                                                     |
| `{hp plain}`               | Uses the text color of your terminal.                                                                                                              |
| `{hp #d75f5f}`             | Uses a hex color. You can use one in each place that takes a color.                                                                                |
| `{hp red to gold}`         | Goes from red to gold across the value. This is a gradient.                                                                                        |
| `{hp on blue}`             | Puts a blue background behind the value.                                                                                                           |
| `{hp on blue to #dda9d8}`  | Does the same with the background.                                                                                                                 |
| `{hp by-fullness}`         | Goes from green to red in five steps as your Health goes down.                                                                                     |
| `{hp by-tenths}`           | Does the same in ten steps.                                                                                                                        |
| `{"hp" by-fullness hp}`    | Gives the text the same color as your Health.                                                                                                      |
| `{hp by-game}`             | Changes the color where the game changes it.                                                                                                       |
| `{hp bold}`                | Makes the value bold.                                                                                                                              |
| `{hp italic}`              | Makes the value italic.                                                                                                                            |
| `{hp strike}`              | Puts a line through the value.                                                                                                                     |
| `{hp dim}`                 | Makes the value darker.                                                                                                                            |
| `{hp blink}`               | Makes the value blink.                                                                                                                             |
| `{hp reverse}`             | Puts the color of the value behind it.                                                                                                             |
| `{hp tint}`                | Puts a faint shade of its color behind the value.                                                                                                  |
| `{hp pill}`                | Puts the color of the value behind it, with round ends.                                                                                            |
| `{hp glow}`                | Puts a light around the value in its own color.                                                                                                    |
| `{hp glow strong}`         | Makes the light brighter.                                                                                                                          |
| `{hp flash}`               | Lights the value for a moment when it changes.                                                                                                     |
| `{hp underline}`           | Puts a line under the value.                                                                                                                       |
| `{hp underline curly red}` | Puts a curly red line under it. The line can also be `double`, `dotted`, or `dashed`.                                                              |

A color applies only to its own value or text. A gain or a loss is green or red until you give it a color.

You can use only one of `reverse`, `tint`, and `pill` on a value.

A gradient, a tint, a pill, a glow, and a flash show only in a pinned prompt and in your vitals text. In other places, a gradient shows its first color, and a pill shows as `reverse`.

#### Tests

With a test, a piece of your prompt shows only at the right time. Start it with `if` and stop it with `end`.

| Script                                                  | What it does                                                                                                      |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `{if tank}Tank {tank}{end}`                             | Shows the tank only while there is one. A value that is empty counts as false.                                    |
| `{if hp% < 30}low{else if hp% < 60}hurt{else}fine{end}` | Shows low when your Health is less than 30%, and hurt when it is less than 60%. At all other times it shows fine. |
| `{if fight and hp% < 30}run{end}`                       | Shows run when you are in a fight and your Health is less than 30%. Both must be true.                            |
| `{if hp% < 30 or mana% < 20}rest{end}`                  | Shows rest when one of the two is true, or when both are true.                                                    |
| `{if fight xor target}look{end}`                        | Shows look when only one of the two is true.                                                                      |
| `{if not fight}rest{end}`                               | Shows rest while you are not in a fight.                                                                          |
| `{if pos is "resting"}zz{end}`                          | Shows zz while you rest. In place of `is`, you can use `is not`, `<`, `>`, `<=`, or `>=`.                         |
| `{if room has "Bank"}bank{end}`                         | Shows bank when the name of the room has the word Bank in it.                                                     |

#### Make a block of your own

A block is a piece of your prompt with a name. You write the piece one time, and then you use its name.

```text
block meter(x) = {x bar 10} {x%}
{hp meter} {mana meter}
```

The first line makes a block with the name `meter`. The `x` keeps a place for a value. The second line uses the block two times. For `{hp meter}`, Vosh puts your Health in the place of `x`. For `{mana meter}`, it puts your Mana there.

With your Health at 94% and your Mana at 50%, your prompt shows this.

```text
█████████░ 94% █████░░░░░ 50%
```

- Start each block with the word `block`. Write it on a line of its own, at the top of the script.
- If a block uses another block, write that other block first.
- If a block always shows the same values, it needs no `x`. Write `block line = {hp}hp {mana}m`, and then use it as `{line}`.
- To give text to a block, add a second name. Write `block tag(x, word) = {word} {x}`, and then `{hp tag "Health"}` shows Health 850.
- A block is one line of the script. To start a new line of your prompt in it, write `{new-line}`.

#### Give a name to a test

You can give a name to a test, and then use the name in place of the test. In the script this is a rule.

```text
rule hurt = hp% < 30 or mana% < 20
{if hurt}{"REST" red bold}{end}
```

The first line makes a rule with the name `hurt`. The rule is true when your Health is less than 30% or your Mana is less than 20%. The second line shows REST in red while the rule is true.

Start each rule with the word `rule`. Write it on a line of its own, at the top of the script with your blocks.

#### Do math with values

You can use `+`, `-`, `*`, and `/` with values and numbers. For example, `{maxhp - hp}` shows how much Health you have lost. Put a space before and after the sign.

#### Move text, write notes, and split long lines

- To move the rest of a line to the right edge, write `{right}`.
- To write a note to yourself, start it with `#`, as in `{# a note}`. It does not show in your prompt.
- To continue a long line of the script on the next line, put `\` at its end. Your prompt still shows it as one line.

#### When the tick and the time change

Your tick, the time, and the date change in your prompt even when the game sends nothing. They stop while you select text or scroll back. In a pinned prompt, they do not stop.
