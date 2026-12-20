import { useEffect } from 'react';
import { setBaseAnsi } from '../../theme/baseAnsi';
import {
  ECHO_MARK_TEXT_MAX,
  INPUT_CURSOR_STYLES,
  type InputCursorStyle,
  type InputEchoBand,
  type InputEchoMark,
  type InputLineBackground,
  type InputLineLook,
  lookHasFill,
} from '../../ipc/uiConfigInput';
import { BUNDLED_FONTS, sizeChoicesWithTerminal } from '../../theme/appearanceSettings';
import { textSizeNote } from '../../lib/textSize';
import { useFontSizing } from '../useFontSizing';
import { getCurrentThemeId } from '../../theme/theme';
import { findTheme } from '../../theme/themes';
import { useSettingsAutoSave } from '../useSettingsAutoSave';
import type { SettingsPageProps } from '../pageTypes';
import {
  ColorField,
  Field,
  NumberField,
  Row,
  Section,
  Segmented,
  Select,
  Toggle,
  type SegmentedOption,
} from '../../ui';

// Two Settings pages. Command line holds the caret, its blink and its
// color, then how the line looks (its style, the background of a style
// with a fill, the size and the text color), then what happens as you
// type (color as you type with its four colors, keep your last command
// and chat spell check), then the writing card for note edit and
// description edit. Sent commands holds how your commands show in the
// scrollback (the mark before them, its color, the command color, the
// band behind them, dim, and the mark at the start of the command line),
// then which commands and lines from your automation show, then the
// speed of long pastes and of what triggers and timers send. The Prompt
// has a page of its own (PromptPage.tsx). Every change saves on its own.

const CARET_NAMES: Record<InputCursorStyle, string> = {
  block: 'Block',
  block_outline: 'Outline',
  half_block: 'Half block',
  underline: 'Underline',
  underline_thick: 'Thick underline',
  pipe: 'Pipe',
  pipe_thick: 'Thick pipe',
};

const CARETS: readonly SegmentedOption<InputCursorStyle>[] = INPUT_CURSOR_STYLES.map((id) => ({
  value: id,
  name: CARET_NAMES[id],
  label: (
    <span className="st-caret" aria-hidden="true">
      <span className={`st-caret-shape st-caret-${id}`} />
    </span>
  ),
}));

const MARKS: readonly SegmentedOption<InputEchoMark>[] = [
  { value: 'off', label: 'Off' },
  { value: 'chevron', label: '›', name: 'Chevron' },
  { value: 'heavy', label: '❯', name: 'Heavy angle' },
  { value: 'gt', label: '>', name: 'Greater than' },
  { value: 'own', label: 'Your own' },
];

const ECHO_BANDS: readonly SegmentedOption<InputEchoBand>[] = [
  { value: 'none', label: 'None' },
  { value: 'theme', label: 'Theme' },
  { value: 'tint', label: 'Slight tint' },
  { value: 'own', label: 'Your own' },
];

const BACKGROUNDS: readonly SegmentedOption<InputLineBackground>[] = [
  { value: 'theme', label: 'Theme' },
  { value: 'tint', label: 'Slight tint' },
  { value: 'own', label: 'Your own' },
];

const LOOKS: readonly { value: InputLineLook; label: string; note: string }[] = [
  { value: 'band', label: 'Band', note: 'Fills the width of the terminal.' },
  {
    value: 'box',
    label: 'Box',
    note: 'Rounded, with a thin edge. It aligns with your prompt.',
  },
  {
    value: 'outline',
    label: 'Outline',
    note: 'A box with no fill. A pinned prompt gets an outline too.',
  },
  {
    value: 'lines',
    label: 'Lines above and below',
    note: 'A thin line above and below, with no fill.',
  },
  { value: 'rule', label: 'One line above', note: 'One thin line above, with no fill.' },
];

/** The terminal's colors for the samples: its text color, the theme's
 *  bright black for the mark, and the cyan, magenta and yellow that
 *  color as you type takes. */
function terminalInks() {
  const { foreground, brightBlack, cyan, magenta, yellow } = findTheme(getCurrentThemeId()).xterm;
  return { terminalText: foreground, markGrey: brightBlack, cyan, magenta, yellow };
}

/** The preview draws with the terminal's colors, the base palette among
 *  them while the theme's colors for game text are off. */
function useBaseAnsi(baseAnsi: string[] | null) {
  useEffect(() => {
    setBaseAnsi(baseAnsi);
  }, [baseAnsi]);
}

export function CommandLinePage({ config, setConfig, onError }: SettingsPageProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  // The command line draws in the terminal font.
  const sizing = useFontSizing(config?.font_family || BUNDLED_FONTS[0].value);
  useBaseAnsi(config?.terminal_base_ansi ?? null);

  if (!config) return null;

  // The line you type shows in the terminal's own text color until you
  // pick one, and the caret in the accent. Coloring as you type takes
  // the terminal's cyan, magenta and yellow, and the danger color for a
  // # command Vosh does not know.
  const { terminalText, cyan, magenta, yellow } = terminalInks();

  return (
    <>
      <Section id="cursor" title="Caret">
        <Row label="Caret shape" anchor="caret">
          <Segmented
            options={CARETS}
            value={config.input_cursor_style}
            onChange={(id) => update({ input_cursor_style: id })}
          />
        </Row>
        <Row label="Caret blinks" anchor="caret-blink">
          <Toggle
            checked={config.input_caret_blink}
            onChange={(on) => update({ input_caret_blink: on })}
          />
        </Row>
        <Row label="Caret color" anchor="caret-color">
          <ColorField
            value={config.input_caret_color ?? ''}
            onChange={(color) => update({ input_caret_color: color || null })}
            allowEmpty
            placeholder="Theme accent"
            emptySwatch="var(--accent)"
            pickerLabel="Choose a caret color"
          />
        </Row>
      </Section>

      <Section id="style" title="Style">
        <Row
          label="Style"
          description={LOOKS.find((l) => l.value === config.input_line_look)?.note}
          anchor="line-look"
        >
          <Select
            value={config.input_line_look}
            options={LOOKS}
            onChange={(look) => update({ input_line_look: look as InputLineLook })}
            width={200}
          />
        </Row>
        {lookHasFill(config.input_line_look) && (
          <Row
            label="Background"
            description={
              config.input_line_background === 'tint'
                ? 'A small amount of the accent color of your theme, so the line is different from the game.'
                : undefined
            }
            anchor="line-bg"
          >
            <Segmented
              options={BACKGROUNDS}
              value={config.input_line_background}
              onChange={(pick) => update({ input_line_background: pick })}
            />
            {config.input_line_background === 'own' && (
              <ColorField
                value={config.input_line_background_color ?? ''}
                onChange={(color) => update({ input_line_background_color: color || null })}
                allowEmpty
                width={110}
                emptySwatch="var(--inputband)"
                pickerLabel="Choose a background color"
                aria-label="Your own background"
              />
            )}
          </Row>
        )}
        <Row label="Size" anchor="line-size" description={textSizeNote(sizing)}>
          <Select
            value={String(config.input_line_size)}
            options={sizeChoicesWithTerminal(config.input_line_size, sizing)}
            onChange={(size) => update({ input_line_size: Number(size) })}
            width={180}
          />
        </Row>
        <Row label="Text color" anchor="line-color">
          <ColorField
            value={config.input_line_color ?? ''}
            onChange={(color) => update({ input_line_color: color || null })}
            allowEmpty
            placeholder="Theme default"
            emptySwatch={terminalText}
            pickerLabel="Choose a text color"
          />
        </Row>
      </Section>

      <Section id="typing" title="When you type">
        <Row
          label="Color commands as you type"
          description="Aliases, Vosh commands and chat each get a color. A # command that Vosh does not know turns red."
          anchor="type-colors"
        >
          <Toggle
            checked={config.input_type_colors}
            onChange={(on) => update({ input_type_colors: on })}
          />
        </Row>
        {config.input_type_colors && (
          <>
            <Row label="Aliases">
              <ColorField
                value={config.input_type_alias_color ?? ''}
                onChange={(color) => update({ input_type_alias_color: color || null })}
                allowEmpty
                placeholder="Theme default"
                emptySwatch={cyan}
                pickerLabel="Choose a color for aliases"
              />
            </Row>
            <Row label="Vosh commands" description="Commands that start with #, such as #walk.">
              <ColorField
                value={config.input_type_hash_color ?? ''}
                onChange={(color) => update({ input_type_hash_color: color || null })}
                allowEmpty
                placeholder="Theme default"
                emptySwatch={magenta}
                pickerLabel="Choose a color for Vosh commands"
              />
            </Row>
            <Row label="Chat" description="Say, tell, reply and the channels.">
              <ColorField
                value={config.input_type_chat_color ?? ''}
                onChange={(color) => update({ input_type_chat_color: color || null })}
                allowEmpty
                placeholder="Theme default"
                emptySwatch={yellow}
                pickerLabel="Choose a color for chat"
              />
            </Row>
            <Row label="A # command that Vosh does not know">
              <ColorField
                value={config.input_type_unknown_color ?? ''}
                onChange={(color) => update({ input_type_unknown_color: color || null })}
                allowEmpty
                placeholder="Theme default"
                emptySwatch="var(--danger-text)"
                pickerLabel="Choose a color for a # command that Vosh does not know"
              />
            </Row>
          </>
        )}
        <Row
          label="Keep your last command"
          description="Your last command stays in the line and is selected, so Enter sends it again."
          anchor="keep-last"
        >
          <Toggle
            checked={config.keep_last_command}
            onChange={(on) => update({ keep_last_command: on })}
          />
        </Row>
        <Row
          label="Check spelling when you chat"
          description="Vosh checks only lines that start with say, tell, reply or a channel name."
          anchor="spellcheck"
        >
          <Toggle
            checked={config.spellcheck_prompt}
            onChange={(on) => update({ spellcheck_prompt: on })}
          />
        </Row>
      </Section>

      <Section id="writing" title="Writing card">
        <Row
          label="Offer the card when the game’s editor opens"
          description="Type note edit or description edit, and Vosh offers to open it in the writing card."
          anchor="writing-offer"
        >
          <Toggle checked={config.writing_offer} onChange={(on) => update({ writing_offer: on })} />
        </Row>
        <Row
          label="Ask before you post"
          description="When this is off, Post sends your note immediately. Vosh still asks if a report would record a different room from the room where you started."
          anchor="writing-ask-post"
        >
          <Toggle
            checked={config.writing_ask_post}
            onChange={(on) => update({ writing_ask_post: on })}
          />
        </Row>
      </Section>
    </>
  );
}

export function SentPage({ config, setConfig, onError }: SettingsPageProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  useBaseAnsi(config?.terminal_base_ansi ?? null);

  if (!config) return null;

  // Sent commands show in the terminal's own text color until you pick
  // one, and the mark in the theme's bright black.
  const { terminalText, markGrey } = terminalInks();

  return (
    <>
      <Section id="sent-look" title="How they look">
        <Row
          label="Mark before your commands"
          description="Vosh does not add it after a prompt that ends in >."
          anchor="mark-commands"
        >
          <Segmented
            options={MARKS}
            value={config.input_echo_mark}
            onChange={(mark) => update({ input_echo_mark: mark })}
          />
          {config.input_echo_mark === 'own' && (
            <Field
              value={config.input_echo_mark_text}
              onChange={(text) =>
                update({ input_echo_mark_text: [...text].slice(0, ECHO_MARK_TEXT_MAX).join('') })
              }
              width={64}
              mono
              aria-label="Your own mark"
            />
          )}
        </Row>
        <Row label="Mark color" anchor="mark-color">
          <ColorField
            value={config.input_echo_mark_color ?? ''}
            onChange={(color) => update({ input_echo_mark_color: color || null })}
            allowEmpty
            // The echo reads only #rrggbb (echoRgb in maskedInput.ts).
            hexOnly
            placeholder="Theme default"
            emptySwatch={markGrey}
            pickerLabel="Choose a mark color"
          />
        </Row>
        <Row label="Command color" anchor="sent-color">
          <ColorField
            value={config.input_echo_color ?? ''}
            onChange={(color) => update({ input_echo_color: color || null })}
            allowEmpty
            hexOnly
            placeholder="Theme default"
            emptySwatch={terminalText}
            pickerLabel="Choose a command color"
          />
        </Row>
        <Row
          label="Background"
          description={
            config.input_echo_band === 'none'
              ? undefined
              : 'A band shows behind each command that you send, from your mark to the edge.'
          }
          anchor="sent-band"
        >
          <Segmented
            options={ECHO_BANDS}
            value={config.input_echo_band}
            onChange={(band) => update({ input_echo_band: band })}
          />
          {config.input_echo_band === 'own' && (
            <ColorField
              value={config.input_echo_band_color ?? ''}
              onChange={(color) => update({ input_echo_band_color: color || null })}
              allowEmpty
              hexOnly
              width={110}
              emptySwatch="var(--selrow)"
              pickerLabel="Choose a band color"
              aria-label="Your own band color"
            />
          )}
        </Row>
        <Row
          label="Show your commands dim"
          description="Your commands are faint, so the lines of the game are easy to see."
          anchor="sent-dim"
        >
          <Toggle
            checked={config.input_echo_dim}
            onChange={(on) => update({ input_echo_dim: on })}
          />
        </Row>
        <Row
          label="Use the same mark in the command line"
          description="The line where you type starts with your mark."
          anchor="mark-line"
        >
          <Toggle
            checked={config.input_line_mark}
            onChange={(on) => update({ input_line_mark: on })}
          />
        </Row>
      </Section>

      <Section id="sent-shows" title="What shows">
        <Row label="Show the commands your macros send" anchor="echo-macros">
          <Toggle checked={config.echo_macros} onChange={(on) => update({ echo_macros: on })} />
        </Row>
        <Row
          label="Show the commands triggers and Lua send"
          description="This includes what a plugin button sends."
          anchor="echo-automation"
        >
          <Toggle
            checked={config.echo_automation}
            onChange={(on) => update({ echo_automation: on })}
          />
        </Row>
        <Row
          label="Show when automation turns a trigger or group on or off"
          description="Lines such as [trigger tells is off] from your triggers, timers and Lua. A command that you type always shows its line."
          anchor="echo-switches"
        >
          <Toggle checked={config.echo_switches} onChange={(on) => update({ echo_switches: on })} />
        </Row>
      </Section>

      <Section id="speed" title="Speed">
        <Row label="Wait between pasted lines" anchor="paste-delay">
          <NumberField
            value={config.paste_line_delay_ms}
            onChange={(ms) => update({ paste_line_delay_ms: ms })}
            min={0}
            max={10_000}
            step={50}
            unit="ms"
            unitName="milliseconds"
          />
        </Row>
        <Row
          label="Slow down what triggers and timers send"
          description="When triggers, timers or scripts send many lines, the first 10 go immediately and the rest go at the speed below. What you type never waits."
          anchor="send-pace"
        >
          <Toggle checked={config.send_pace} onChange={(on) => update({ send_pace: on })} />
        </Row>
        <Row label="Lines each second" anchor="send-pace-rate">
          <NumberField
            value={config.send_pace_per_sec}
            onChange={(n) => update({ send_pace_per_sec: n })}
            min={1}
            max={20}
            unit="lines"
            disabled={!config.send_pace}
          />
        </Row>
      </Section>
    </>
  );
}
