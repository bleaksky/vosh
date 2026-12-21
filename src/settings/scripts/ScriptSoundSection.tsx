import { scriptVolumeOf } from '../../ipc/uiConfig';
import { NumberField, Row, Section, Toggle } from '../../ui';
import type { SettingsPageProps } from '../pageTypes';
import { useSettingsAutoSave } from '../useSettingsAutoSave';

// Settings > Scripts > Sound: whether the sound files and music that
// plugins and scripts ask for with mud.play_sound and mud.play_music
// play, and how loud. Each profile keeps its own, and a change reaches
// what plays at once.

type ScriptSoundProps = Pick<SettingsPageProps, 'config' | 'setConfig' | 'onError'>;

export function ScriptSoundSection({ config, setConfig, onError }: ScriptSoundProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  if (!config) return null;
  return (
    <Section id="sound" title="Sound">
      <Row
        label="Play sounds from scripts"
        description="Your plugins and scripts can play sound files and music."
        anchor="script-sound"
      >
        <Toggle checked={config.script_sound} onChange={(on) => update({ script_sound: on })} />
      </Row>
      <Row
        label="Volume"
        description="How loud the sounds and music from scripts are."
        anchor="script-volume"
      >
        <NumberField
          value={config.script_volume}
          disabled={!config.script_sound}
          onChange={(volume) => update({ script_volume: scriptVolumeOf(volume) })}
          min={0}
          max={100}
          step={10}
          unit="%"
          unitName="percent"
        />
      </Row>
    </Section>
  );
}
