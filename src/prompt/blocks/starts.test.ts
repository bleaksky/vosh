import { describe, expect, it } from 'vitest';
import type { PromptPreset } from '../../ipc/prompt';
import { VOSH_VITALS_TEXT } from '../../ipc/vitals';
import { startSources, vitalsSources } from './starts';

const PRESETS: PromptPreset[] = [
  { id: 'default', label: "Vosh's default", template: '%hp default' },
  { id: 'game', label: 'Same as the game', template: '<%hp>' },
  { id: 'minimal', label: 'Minimal', template: '%hp' },
  { id: 'empty', label: 'Start empty', template: '' },
];
const none = { previous_scripts: [], previous_templates: [] };

describe('the designs to start from', () => {
  it('are the ones Vosh comes with, then those of your other profiles', () => {
    const found = startSources(none, PRESETS, [
      { profile: 'Healer', display_name: 'Healer', template: '%mana', script: '{mana}' },
      { profile: 'default', display_name: 'default', template: '%move' },
    ]);
    expect(found.map(({ label, text, codes }) => [label, text, codes])).toEqual([
      ['Vosh default', '%hp default', true],
      ['Same as the game', '<%hp>', true],
      ['Minimal', '%hp', true],
      ['Start empty', '', true],
      ['Healer (another profile)', '{mana}', false],
      ['Default (another profile)', '%move', true],
    ]);
    expect(found.filter((source) => source.follows).map((source) => source.id)).toEqual(['game']);
  });

  it('hold the two you had last, a script before an older design', () => {
    const found = startSources(
      { previous_scripts: ['{hp} mine'], previous_templates: ['%hp default', '%hp old', '%hp'] },
      PRESETS,
      [],
    );
    expect(found.slice(1, 3)).toEqual([
      { id: 'yours', label: 'Yours', text: '{hp} mine', codes: false },
      { id: 'before', label: 'Your design before that', text: '%hp old', codes: true },
    ]);
    expect(startSources(none, PRESETS, []).map((source) => source.id)).not.toContain('yours');
  });
});

describe('the vitals texts to start from', () => {
  const labels = (sources: ReturnType<typeof vitalsSources>) => sources.map((each) => each.label);

  it("are Vosh's, yours, and four more", () => {
    const config = { previous_scripts: ['{hp} mine'], previous_templates: [VOSH_VITALS_TEXT] };
    const found = vitalsSources(config, null);
    expect(labels(found)).toEqual([
      "Vosh's text",
      'Yours',
      'Bars',
      'Ticks',
      'Percent',
      'Start empty',
    ]);
    expect(found.filter((source) => source.follows).map((source) => source.id)).toEqual(['vosh']);
  });

  it('hold your 0.7 text while you had one, which yours follows then', () => {
    const found = vitalsSources(none, '%hp in 0.7');
    expect(labels(found).slice(0, 2)).toEqual(["Vosh's text", 'Your 0.7 text']);
    expect(found.filter((source) => source.follows).map((source) => source.id)).toEqual(['legacy']);
  });
});
