import { useEffect } from 'react';
import { TEXT_GLOWS, type TextGlow, type UiConfig } from '../../ipc/uiConfig';
import {
  glowAtHue,
  glowHue,
  PHOSPHOR_ID,
  PHOSPHOR_PRESETS,
  setPhosphorGlow,
  setPhosphorRedYellow,
} from '../../theme/phosphor';
import type { UpdateConfig } from '../useSettingsAutoSave';
import { ColorField, Row, Section, Segmented, Toggle } from '../../ui';

interface GlowProps {
  config: UiConfig;
  update: UpdateConfig;
}

const GLOW_LABELS: Record<TextGlow, string> = { off: 'Off', soft: 'Soft', strong: 'Strong' };
const GLOW_CHOICES = TEXT_GLOWS.map((value) => ({ value, label: GLOW_LABELS[value] }));

/** The Glow section of Theme: the color Phosphor draws in, with a dial
 *  and presets, the glow around text, and scan lines. */
export function GlowSection({ config, update }: GlowProps) {
  const glow = config.phosphor_glow;
  // This window draws the Phosphor tile and its own chrome in the glow.
  useEffect(() => setPhosphorGlow(glow), [glow]);
  const keep = config.phosphor_red_yellow;
  useEffect(() => setPhosphorRedYellow(keep), [keep]);
  const pick = (value: string) => update({ phosphor_glow: value }, { now: true });
  const onPhosphor = config.theme === PHOSPHOR_ID;
  return (
    <Section id="glow" title="Glow">
      <Row
        anchor="glow-color"
        label="Glow color"
        description={
          onPhosphor
            ? keep
              ? 'The Phosphor theme shows all text in this color. Red and yellow stay for danger and warnings.'
              : 'The Phosphor theme shows all text in this color, red and yellow too.'
            : 'The Phosphor theme shows all text in this color. Select Phosphor in the gallery to use it.'
        }
      >
        <div className="st-glow">
          <div className="st-glow-presets" role="group" aria-label="Glow presets">
            {PHOSPHOR_PRESETS.map((preset) => (
              <button
                key={preset.glow}
                type="button"
                className="st-glow-preset"
                aria-pressed={preset.glow === glow}
                style={{ '--preset': preset.glow } as React.CSSProperties}
                onClick={() => pick(preset.glow)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <input
            className="st-glow-dial"
            type="range"
            min={0}
            max={359}
            step={1}
            aria-label="Glow hue"
            value={glowHue(glow)}
            onChange={(e) => pick(glowAtHue(Number(e.target.value)))}
          />
          <ColorField value={glow} onChange={(value) => value && pick(value)} width={120} />
        </div>
      </Row>
      <Row
        anchor="red-yellow"
        label="Keep red and yellow"
        description="Red and yellow keep their own colors, so low health and warnings stand out. Turn this off to show them in the glow color too."
      >
        <Toggle
          checked={keep}
          onChange={(on) => update({ phosphor_red_yellow: on }, { now: true })}
        />
      </Row>
      <Row
        anchor="text-glow"
        label="Text glow"
        description="Puts a soft light around the text in the terminal and your prompt."
      >
        <Segmented<TextGlow>
          options={GLOW_CHOICES}
          value={config.text_glow}
          onChange={(value) => update({ text_glow: value }, { now: true })}
        />
      </Row>
      <Row
        anchor="panel-glow"
        label="Glow on the panel"
        description="Puts the text glow on the panel and the status line too. This works while Text glow is Soft or Strong."
      >
        <Toggle
          checked={config.panel_glow}
          disabled={config.text_glow === 'off'}
          onChange={(on) => update({ panel_glow: on }, { now: true })}
        />
      </Row>
      <Row
        anchor="scan-lines"
        label="Scan lines"
        description="Shows thin dark lines across the terminal, as an old screen does."
      >
        <Toggle
          checked={config.scan_lines}
          onChange={(on) => update({ scan_lines: on }, { now: true })}
        />
      </Row>
      <Row
        anchor="panel-scan-lines"
        label="Scan lines on the panel"
        description="Shows the scan lines across the panel and the status line too. This works while Scan lines is on."
      >
        <Toggle
          checked={config.panel_scan_lines}
          disabled={!config.scan_lines}
          onChange={(on) => update({ panel_scan_lines: on }, { now: true })}
        />
      </Row>
    </Section>
  );
}
