import {
  GLASS_BLURS,
  SHADE_COVERS,
  type Glass,
  type GlassBlur,
  type Shade,
  type ShadeCovers,
  type UiConfig,
} from '../../ipc/uiConfig';
import type { UpdateConfig } from '../useSettingsAutoSave';
import { Row, Section, Segmented, Select } from '../../ui';

interface GlassProps {
  config: UiConfig;
  update: UpdateConfig;
}

const GLASS_CHOICES: { value: Glass; label: string }[] = [
  { value: 'off', label: 'Nothing' },
  { value: 'window', label: 'Whole window' },
  { value: 'terminal', label: 'Terminal only' },
  { value: 'panels', label: 'Panels only' },
];

const BLUR_LABELS: Record<GlassBlur, string> = { none: 'None', soft: 'Soft', strong: 'Strong' };
const BLUR_CHOICES = GLASS_BLURS.map((value) => ({ value, label: BLUR_LABELS[value] }));

const SHADE_CHOICES: { value: Shade; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'left', label: 'Dark on the left' },
  { value: 'right', label: 'Dark on the right' },
  { value: 'edges', label: 'Dark at the edges' },
];

const COVERS_LABELS: Record<ShadeCovers, string> = {
  terminal: 'Terminal',
  window: 'Whole window',
};
const COVERS_CHOICES = SHADE_COVERS.map((value) => ({ value, label: COVERS_LABELS[value] }));

interface PercentProps {
  label: string;
  value: number;
  min: number;
  onChange: (value: number) => void;
}

/** A slider in steps of 5 with the percent beside it. */
function Percent({ label, value, min, onChange }: PercentProps) {
  return (
    <div className="st-percent">
      <input
        className="st-percent-range"
        type="range"
        min={min}
        max={100}
        step={5}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="st-percent-value">{value}%</span>
    </div>
  );
}

/** The Glass and shade section of Theme: what of the main window your
 *  desktop shows through, how much and how soft, and a shade that
 *  darkens the ground under the text. */
export function GlassSection({ config, update }: GlassProps) {
  return (
    <Section id="glass" title="Glass and shade">
      <Row
        anchor="glass"
        label="Shows through"
        description="Lets your desktop show through the main window. Choose the whole window, the terminal only or the panels only."
      >
        <Select
          value={config.glass}
          options={GLASS_CHOICES}
          onChange={(value) => update({ glass: value as Glass }, { now: true })}
          width={160}
        />
      </Row>
      <Row
        anchor="glass-opacity"
        label="Opacity"
        description="How much of its color each part that shows through keeps."
      >
        <Percent
          label="Opacity"
          value={config.glass_opacity}
          min={30}
          onChange={(value) => update({ glass_opacity: value }, { now: true })}
        />
      </Row>
      <Row
        anchor="glass-blur"
        label="Blur"
        description="Makes your desktop soft behind the window, so the text is easier to read."
      >
        <Segmented<GlassBlur>
          options={BLUR_CHOICES}
          value={config.glass_blur}
          onChange={(value) => update({ glass_blur: value }, { now: true })}
        />
      </Row>
      <Row
        anchor="shade"
        label="Shade"
        description="Makes the ground under the text darker on one side or at the edges. The text keeps its brightness."
      >
        <Select
          value={config.shade}
          options={SHADE_CHOICES}
          onChange={(value) => update({ shade: value as Shade }, { now: true })}
          width={180}
        />
      </Row>
      <Row anchor="shade-strength" label="Strength" description="How dark the shade gets.">
        <Percent
          label="Strength"
          value={config.shade_strength}
          min={0}
          onChange={(value) => update({ shade_strength: value }, { now: true })}
        />
      </Row>
      <Row
        anchor="shade-covers"
        label="Covers"
        description="Puts the shade on the terminal only or on the whole window."
      >
        <Segmented<ShadeCovers>
          options={COVERS_CHOICES}
          value={config.shade_covers}
          onChange={(value) => update({ shade_covers: value }, { now: true })}
        />
      </Row>
    </Section>
  );
}
