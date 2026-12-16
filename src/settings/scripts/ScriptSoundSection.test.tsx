import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeUiConfig, scriptVolumeOf, type UiConfig } from '../../ipc/uiConfig';
import { ScriptSoundSection } from './ScriptSoundSection';

/** A saved config as Rust sends it, before the page fills it in. */
const RAW = {
  theme: 'nord',
  auto_update: false,
  font_family: 'Menlo',
  font_size: 14,
  tracked_affects: [],
  enabled_presets: [],
};

const config = (patch: Partial<UiConfig> = {}): UiConfig => ({
  ...normalizeUiConfig(RAW),
  ...patch,
});

function draw(patch: Partial<UiConfig> = {}): string {
  return renderToStaticMarkup(
    <ScriptSoundSection
      config={config(patch)}
      setConfig={() => undefined}
      onError={() => undefined}
    />,
  );
}

describe('ScriptSoundSection', () => {
  it('plays sounds at full volume until you change it', () => {
    const html = draw();
    const labels = [...html.matchAll(/class="st-row-label"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(labels).toEqual(['Play sounds from scripts', 'Volume']);
    expect(html).toContain('checked=""');
    expect(html).toContain('value="100"');
    expect(html).not.toContain('disabled=""');
  });

  it('turns the volume off with the sounds', () => {
    expect(draw({ script_sound: false, script_volume: 40 })).toContain('disabled=""');
  });

  it('keeps a volume from 0 to 100', () => {
    expect(scriptVolumeOf(140)).toBe(100);
    expect(scriptVolumeOf(-5)).toBe(0);
    expect(scriptVolumeOf(42.6)).toBe(43);
    expect(scriptVolumeOf('loud')).toBe(100);
    expect(normalizeUiConfig(RAW).script_sound).toBe(true);
    expect(normalizeUiConfig({ ...RAW, script_sound: false }).script_sound).toBe(false);
  });
});
