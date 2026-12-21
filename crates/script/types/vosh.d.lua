---@meta vosh

-- The Lua that Vosh runs, described for your editor. Vosh writes this
-- file to the types folder each time it starts, so edits here go away.
-- Vosh never runs it. Help 3.8 and 3.10 say more about each call.

------------------------------------------------------------------------
-- mud
------------------------------------------------------------------------

---Talk to Vosh and the game. A plugin gets a `mud` table of its own.
mud = {}

---Send text straight to the game. No alias or `#` command runs on it.
---@param text string|number
function mud.send(text) end

---Run text through the command line again, with aliases and `#` commands.
---A plugin can run no `#` command except `#echo`.
---@param text string|number
function mud.input(text) end

---Print a line in the terminal of this session. The game never sees it.
---Color tokens such as `{red}` and `{reset}` color it.
---@param text string|number
function mud.echo(text) end

---Write a line after a gray `[lua]` tag, as `print` does.
---@param text string|number
function mud.log(text) end

---Hide the line the trigger matched. Works only in a trigger.
function mud.gag() end

---Show text in place of the line the trigger matched. Works only in a
---trigger. Color tokens such as `{red}` and `{reset}` color it.
---@param text string|number
function mud.replace(text) end

---Keep the line the trigger matched out of your log. The line still
---shows. Works only in a trigger.
function mud.skip_log() end

---Stop writing the lines of this session to your log, until
---`mud.resume_log`. A dim `[log paused]` line tells you.
function mud.pause_log() end

---Write the lines of this session to your log again.
function mud.resume_log() end

---Make an alias. A plugin's alias lasts while the plugin runs.
---@param name string
---@param expansion string
function mud.alias(name, expansion) end

---Remove an alias this script or plugin made.
---@param name string
function mud.unalias(name) end

---Read a variable, or nil when it is not set.
---@param name string
---@return string|nil
function mud.var(name) end

---Set a variable for this session.
---@param name string
---@param value string|number
function mud.set_var(name, value) end

---Set a variable the profile keeps.
---@param name string
---@param value string|number
function mud.set_profile_var(name, value) end

---Remove a variable.
---@param name string
function mud.unset_var(name) end

---A copy of a list, or nil when there is no list with that name.
---@param name string
---@return string[]|nil
function mud.list(name) end

---Put a list in place for this session.
---@param name string
---@param items string[]
function mud.set_list(name, items) end

---Put a list in place that the profile keeps.
---@param name string
---@param items string[]
function mud.set_profile_list(name, items) end

---Remove a list.
---@param name string
function mud.unset_list(name) end

---Set a value of your prompt by name. A value the game also sends
---lasts until the game sends it again.
---@param name string
---@param value string|number
function mud.set_prompt_var(name, value) end

---Remove a value that `mud.set_prompt_var` set.
---@param name string
function mud.unset_prompt_var(name) end

---Turn one of your groups on or off, as `#group` does.
---@param name string
---@param enabled boolean
function mud.set_group_enabled(name, enabled) end

---Run a function on each line that matches a pattern, in the regex
---syntax of triggers. `captures[1]` holds the whole match, and
---`captures[2]` and on hold the groups.
---@param name string
---@param pattern string
---@param callback fun(captures: string[])
function mud.trigger(name, pattern, callback) end

---Remove a trigger this script or plugin made.
---@param name string
function mud.untrigger(name) end

---Run a function with each packet of a GMCP package, such as
---`Char.Vitals`. A new handler also runs at once with the last packet
---of its package.
---@param package string
---@param callback fun(data: any)
function mud.on_gmcp(package, callback) end

---Give words for Tab completion. On each Tab, Vosh calls the function
---with the word before the caret and the whole line, and offers the
---words it gives first. Words that do not start with the word drop.
---@param callback fun(word: string, line: string): string[]|nil
function mud.on_complete(callback) end

---Run a function once, after a number of seconds.
---@param secs number
---@param callback fun()
---@return integer id The id that `mud.cancel_timer` takes.
function mud.timer(secs, callback) end

---Stop a timer before it runs.
---@param id integer
function mud.cancel_timer(id) end

---@class vosh.AlertOptions
---@field banner? boolean Post a banner. On unless this is false.
---@field sound? "chime"|"bell"|"knock"|"low" Play this tone.
---@field attention? "once"|"until" Bounce the Dock once, or until you come back.
---@field background? boolean Ring only while you look away. On unless this is false.
---@field words? boolean Add `text` as a line under the title.
---@field text? string The line under the title when `words` is true.

---Post a banner with a title while you look at another session or app.
---@param title string
---@param options? vosh.AlertOptions
function mud.alert(title, options) end

---@class vosh.SoundOptions
---@field volume? number From 0 to 1. 1 unless you give one.

---@class vosh.MusicOptions
---@field volume? number From 0 to 1. 1 unless you give one.
---@field loop? boolean Play again from the start. True unless this is false.

---In a trigger, draw a bar beside the line it matched. Give one of the
---sixteen color names, such as `"cyan"`, which takes its color from your
---theme, or a hex color such as `"#e0a0ff"`. Pointing at the bar names
---what marked the line.
---@param color string
function mud.mark(color) end

---Play a sound file once, over any other sound. The file is in the
---folder of the plugin, or in `scripts`, such as `"sounds/rain.ogg"`.
---Vosh plays .wav, .mp3, .ogg and .flac files.
---@param file string
---@param options? vosh.SoundOptions
function mud.play_sound(file, options) end

---Play a music file in place of the music that plays. The file is in
---the folder of the plugin, or in `scripts`.
---@param file string
---@param options? vosh.MusicOptions
function mud.play_music(file, options) end

---Stop the music.
function mud.stop_music() end

---The color between `a` and `b`. When `t` is 0 it is `a`, and when `t`
---is 1 it is `b`. Each color is hex or a palette index from 16 to 255.
---@param a string|integer
---@param b string|integer
---@param t number
---@return string color A `#rrggbb` color.
function mud.blend(a, b, t) end

---A pane this plugin owns. Only a plugin can draw a pane.
---@param id string Keeps your layout when the title changes.
---@param title string
---@return vosh.Pane
function mud.pane(id, title) end

------------------------------------------------------------------------
-- Panes
------------------------------------------------------------------------

---A color is `#rrggbb` hex, a palette index from 0 to 255, or an ANSI
---name such as `red` or `bright_blue`. Six hex digits without the `#`
---work too. A value that names no color draws in the usual color, and a
---red line says which value it was.
---@alias vosh.Color string|integer

---@class vosh.Pane
local Pane = {}

---Replace what the pane shows.
---@param blocks vosh.Block[]
function Pane:set(blocks) end

---Set the words beside the pane's name.
---@param text string
function Pane:meta(text) end

---@class vosh.RowBlock
---@field row vosh.Row

---@class vosh.Row
---@field [1] string The label.
---@field [2] string|number|nil The value.
---@field color? vosh.Color Show the row on this color.

---@class vosh.GaugeBlock
---@field gauge vosh.Gauge

---@class vosh.Gauge
---@field [1] string The label.
---@field [2] number The value.
---@field [3] number The max.
---@field style? "line"|"bar"|"ticks"|"dashes" A thin meter, a bar the row fills, thin ticks, or short dashes.
---@field color? vosh.Color The full part of the meter.
---@field track? vosh.Color The empty part of the meter.
---@field text? "percent"|"value"|"none"|string What the gauge writes.

---@class vosh.ChartBlock
---@field chart vosh.Chart

---@class vosh.Chart
---@field [1] string The label.
---@field [2] number[] The values, oldest first. Vosh keeps the newest 240.
---@field [3] number The max, above 0.
---@field color? vosh.Color The line and the dots under it.

---@class vosh.DigitsBlock
---@field digits vosh.Digits

---@class vosh.Digits
---@field [1] string The label.
---@field [2] integer A whole number from -999 to 9999, drawn in large pixels.
---@field color? vosh.Color

---@class vosh.LineBlock
---@field line string Terminal text. `{red}` and `{reset}` color it.

---@class vosh.ButtonsBlock
---@field buttons vosh.Button[]

---@class vosh.Button
---@field label string
---@field on_click? fun() Runs when you click. A button without one is dim.
---@field pressed? boolean Shows the button pushed in.
---@field color? vosh.Color

---@class vosh.RuleBlock
---@field rule true A thin line across the pane.

---@alias vosh.Block vosh.RowBlock|vosh.GaugeBlock|vosh.ChartBlock|vosh.DigitsBlock|vosh.LineBlock|vosh.ButtonsBlock|vosh.RuleBlock

------------------------------------------------------------------------
-- json and regex
------------------------------------------------------------------------

---Read and write JSON.
json = {}

---Stands for a JSON null, both ways.
---@type lightuserdata
json.null = nil

---The JSON text for a value. A table with the keys 1 to n becomes an
---array, and any other table becomes an object.
---@param value any
---@return string
function json.encode(value) end

---The value the JSON text holds.
---@param text string
---@return any
function json.decode(text) end

---Mark a table as an array, so an empty one encodes as `[]`.
---@generic T: table
---@param t T
---@return T
function json.array(t) end

---Match text with the regex syntax of triggers. Positions count bytes
---from 1, as `string.find` does.
regex = {}

---Each group of the first match, or the whole match when the pattern
---has no groups. Nil when nothing matches.
---@param text string
---@param pattern string
---@param init? integer
---@return string|nil ...
function regex.match(text, pattern, init) end

---Where the first match starts and ends, then its groups.
---@param text string
---@param pattern string
---@param init? integer
---@return integer|nil start
---@return integer|nil finish
---@return string ...
function regex.find(text, pattern, init) end

---Each match in turn, for a `for` loop.
---@param text string
---@param pattern string
---@return fun(): string|nil, ...
function regex.gmatch(text, pattern) end

---Replace each match, or the first `n`. `$1` or `${1}` in `repl` names
---a group, and `$$` is a dollar sign. A function gets the groups, and
---when it gives nil the match stays.
---@param text string
---@param pattern string
---@param repl string|fun(...: string): string|nil
---@param n? integer
---@return string text
---@return integer count
function regex.gsub(text, pattern, repl, n) end

---The pieces between the matches.
---@param text string
---@param pattern string
---@return string[]
function regex.split(text, pattern) end

------------------------------------------------------------------------
-- plugins
------------------------------------------------------------------------

---The globals of each plugin that runs, by name, which you can read
---but not change. Your scripts and `#lua` lines see it.
---@type table<string, table>
plugins = {}
