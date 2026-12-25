import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { BandEnv } from '../terminal/bandCells';
import type { PromptPreset } from '../ipc/prompt';
import { LineTriggers } from './PromptCodes';
import { Starts } from './PromptStarts';

// The step after setup: the designs to start from, and the Line triggers
// that no longer see your prompt.

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(() => Promise.resolve([])) }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

// Nord's terminal colors.
const NORD: BandEnv = {
  palette: [
    '#3b4252',
    '#bf616a',
    '#a3be8c',
    '#ebcb8b',
    '#81a1c1',
    '#b48ead',
    '#88c0d0',
    '#e5e9f0',
    '#4c566a',
    '#bf616a',
    '#a3be8c',
    '#ebcb8b',
    '#81a1c1',
    '#b48ead',
    '#8fbcbb',
    '#eceff4',
  ],
  fg: '#e5e9f0',
  bg: '#2e3440',
  selection: '#4c566a',
  selectionText: '#eceff4',
  renderer: 'xterm',
  brightBold: false,
};

describe('the D6 row', () => {
  it('names each Line trigger with Move to Prompts, none for a preset', () => {
    const html = renderToStaticMarkup(
      <LineTriggers
        triggers={[
          { name: 'Sleep when mana is low', pattern: '\\[\\d+/\\d+hp', preset: false },
          { name: 'From a preset', pattern: 'mv\\]', preset: true },
          { name: 'hp', group: 'Orla', pattern: 'hp', preset: false },
        ]}
        onMove={() => Promise.resolve()}
      />,
    );
    expect(html).toContain(
      'These triggers no longer see your prompt. To let them see your prompt again, move them to Prompts.',
    );
    expect(html).toContain('class="pc-d6-name">Sleep when mana is low<');
    expect(html).toContain('class="pc-d6-pattern">\\[\\d+/\\d+hp<');
    expect(html).toContain('class="pc-d6-name">hp in Orla<');
    expect(html.match(/Move to Prompts/g)).toHaveLength(2);
    expect(
      renderToStaticMarkup(<LineTriggers triggers={[]} onMove={() => Promise.resolve()} />),
    ).toBe('');
  });

  it('says it for one trigger, and names no button a preset does not have', () => {
    const say = (preset: boolean) =>
      renderToStaticMarkup(
        <LineTriggers
          triggers={[{ name: 'Low health bell', pattern: 'hp', preset }]}
          onMove={() => Promise.resolve()}
        />,
      );
    expect(say(false)).toContain(
      'This trigger no longer sees your prompt. To let it see your prompt again, move it to Prompts.',
    );
    expect(say(true)).toContain('<span>This trigger no longer sees your prompt.</span>');
    expect(say(true)).not.toContain('Move to Prompts');
  });
});

describe('the designs to start from', () => {
  const presets: PromptPreset[] = [
    { id: 'default', label: "Vosh's default", template: 'DEFAULT ' },
    { id: 'game', label: 'Same as the game', template: '[%hp] ' },
    { id: 'minimal', label: 'Minimal', template: '%{hp}h %{mana}m %{move}v > ' },
    { id: 'empty', label: 'Start empty', template: '' },
  ];

  it('names each one, checks none, and says it opens in the editor', () => {
    const html = renderToStaticMarkup(
      <Starts
        session={1}
        config={{
          draw: false,
          template: '',
          previous_templates: [],
          capture: { kind: 'aabahran', prompt: '[%h/%Hhp] ', fprompt: '', follow_game: true },
          show: 'text',
          mirror: true,
        }}
        presets={presets}
        designs={[{ profile: 'Healer', display_name: 'Healer', template: '[%hp]' }]}
        values="live"
        refresh={0}
        env={NORD}
        cellW={7.8}
        onPick={() => {}}
      />,
    );
    expect(html).toContain(
      'Pick a design to start from. It opens in the editor, where you can change all of it.',
    );
    const names = [...html.matchAll(/class="pc-start-name">([^<]*)</g)].map((m) => m[1]);
    expect(names).toEqual([
      'Vosh&#x27;s default',
      'Same as the game',
      'Minimal',
      'From another profile',
      'Start empty',
    ]);
    expect(html).not.toContain('aria-checked');
    expect(html).not.toContain('Insert value');
  });
});
