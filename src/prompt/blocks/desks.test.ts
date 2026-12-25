import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VOSH_VITALS_TEXT } from '../../ipc/vitals';
import { vitalsDesign, vitalsDesk, vitalsFields } from './desks';

// Your vitals text as the editor's table, and what each change saves.

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn(() => Promise.resolve()),
  listen: vi.fn(() => Promise.resolve(() => undefined)),
}));

const NONE = {
  vitals_text: '',
  vitals_text_previous: [],
  vitals_script: null,
  vitals_script_previous: [],
  vitals_legacy_text: null,
};
const MINE = '{hp of-max}';

let config: Record<string, unknown> = {};
beforeEach(() => {
  config = {};
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockImplementation((command) =>
    Promise.resolve(
      command === 'ui_get_config'
        ? config
        : command === 'profiles_list'
          ? { active: 'Healer', profiles: [] }
          : null,
    ),
  );
});

describe('your vitals text as a table', () => {
  it("follows Vosh's text, or your 0.7 one, until you change it", () => {
    expect(vitalsDesign(NONE)).toMatchObject({ template: VOSH_VITALS_TEXT, mirror: true });
    const legacy = { ...NONE, vitals_legacy_text: '%hp in 0.7' };
    expect(vitalsDesign(legacy)).toMatchObject({ template: '%hp in 0.7', mirror: true });
    const yours = { ...NONE, vitals_text: '%hp' };
    expect(vitalsDesign(yours)).toMatchObject({ template: '%hp', mirror: false });
    expect(vitalsDesign(yours)).not.toHaveProperty('script');
  });

  it('saves a script beside the text it came from, for an older build', () => {
    const design = { ...vitalsDesign({ ...NONE, vitals_text: '%hp' }), script: MINE };
    expect(vitalsFields(design, null)).toEqual({
      vitals_text: '%hp',
      vitals_text_previous: [],
      vitals_script: MINE,
      vitals_script_previous: [],
    });
    const follows = { ...design, template: VOSH_VITALS_TEXT, mirror: true };
    expect(vitalsFields(follows, null)).toMatchObject({ vitals_text: '', vitals_script: null });
  });

  it('puts the text you open with first among the earlier ones', async () => {
    config = { ...NONE, vitals_script: MINE, vitals_script_previous: ['{hp}'] };
    expect((await vitalsDesk().open(1))?.config.previous_scripts).toEqual([MINE, '{hp}']);
    config = { ...NONE, vitals_text: '%hp', vitals_text_previous: ['%mana'] };
    expect((await vitalsDesk().open(1))?.config.previous_templates).toEqual(['%hp', '%mana']);
    config = NONE;
    expect((await vitalsDesk().open(1))?.config.previous_templates).toEqual([]);
  });

  it('writes the profile the session plays and tells every window', async () => {
    config = NONE;
    const desk = vitalsDesk();
    const opened = await desk.open(1);
    await desk.save({ ...opened!.config, script: MINE, mirror: false }, { session: 1 });
    const fields = {
      vitals_text: '',
      vitals_text_previous: [],
      vitals_script: MINE,
      vitals_script_previous: [],
    };
    expect(invoke).toHaveBeenCalledWith('ui_set_fields', {
      fields: Object.entries(fields).map(([field, value]) => ({ field, value })),
      profile: 'Healer',
    });
    expect(emit).toHaveBeenCalledWith('vosh://vitals-text-changed', fields);
  });
});
