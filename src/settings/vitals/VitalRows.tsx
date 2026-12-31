import type { UiConfig, UiFields } from '../../ipc/uiConfig';
import {
  normalizeVitalsGlyphs,
  VITALS_FIGHTS,
  VITALS_GLYPHS,
  VITALS_VALUES,
  type Vital,
  type VitalSize,
  type VitalsFight,
  type VitalsGlyphs,
  type VitalsOpponent,
  type VitalsValues,
  type VitalWidth,
} from '../../ipc/uiConfigVitals';
import { VITALS_FIGHT_LABELS } from '../../panel/vitalsPicks';
import { VITAL_LABELS, VITALS_VALUES_LABELS } from '../../panel/vitalsView';
import { ANSI_SLOTS } from '../../theme/baseAnsi';
import {
  ColorField,
  NumberField,
  Row,
  Section,
  Segmented,
  Select,
  Toggle,
  type SegmentedOption,
  type SelectOption,
} from '../../ui';
import { MeterPicker } from './MeterPicker';
import { panelInks, useGalleryVitals, usePanelLook } from './usePanelVitals';
import { colorMarks, hexMark } from './vitalColorMarks';
import { changeVital, colored, switched, vitalNow } from './vitalsEdit';
import { VitalSwatch } from './VitalSwatch';

// The rows of the vital you clicked, or of your opponent. Each choice
// saves for that vital alone, over its design (vitalsEdit.ts). The status
// line draws in a style of its own, so while it shows your vitals only
// the rows it uses stay.

const SIZES: readonly SegmentedOption<VitalSize>[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];

const WIDTHS: readonly SegmentedOption<VitalWidth>[] = [
  { value: 'full', label: 'Full' },
  { value: 'half', label: 'Half' },
  { value: 'third', label: 'One third' },
];

const NUMBERS: readonly SegmentedOption<VitalsValues>[] = VITALS_VALUES.map((value) => ({
  value,
  label: VITALS_VALUES_LABELS[value],
}));

/** Each choice of characters for Blocks, named with a short run of it. */
const GLYPH_NAMES: Readonly<Record<VitalsGlyphs, string>> = {
  blocks: 'Blocks  ███▌',
  shade: 'Shade  ▓▓▓░░',
  medium: 'Medium shade  ███▒▒',
  braille: 'Braille  ⣿⣿⣿⣀⣀',
  braille_thin: 'Thin braille  ⠿⠿⠿⠤⠤',
  line: 'Line  ━━━──',
};

const GLYPHS: readonly SelectOption[] = VITALS_GLYPHS.map((value) => ({
  value,
  label: GLYPH_NAMES[value],
}));

/** What Custom… starts from when the theme's text color is no hex. */
const CUSTOM_START = '#808080';

export function VitalSection({
  config,
  vital,
  update,
  landsOn,
}: {
  config: UiConfig;
  vital: Vital;
  update: (patch: UiFields) => void;
  /** The anchor a link or a search hit lands on, which shows its row. */
  landsOn?: string | undefined;
}) {
  const look = usePanelLook(config);
  const { vitals } = useGalleryVitals();
  const now = vitalNow(config, vital);
  const on = !config.vitals_off.includes(vital);
  const panel = config.vitals_place === 'panel';
  const label = VITAL_LABELS[vital];
  const name = label.toLowerCase();
  const change = (own: Parameters<typeof changeVital>[2]) =>
    update(changeVital(config, vital, own));
  const blocks = now.meter === 'blocks';
  return (
    <Section id="customize-vitals" title={label}>
      <Row label={`Show ${name}`} anchor="vitals-order">
        <Toggle
          checked={on}
          onChange={(show) => update({ vitals_off: switched(config.vitals_off, vital, show) })}
        />
      </Row>
      {on && panel && (
        <>
          <div className="st-block st-meter-block" data-st-anchor="meter" data-st-flash="">
            <div className="st-row-text">
              <span className="st-row-label">Meter</span>
              <span className="st-row-desc">The meter shows how full the vital is.</span>
            </div>
            <MeterPicker
              value={now.meter}
              label={name}
              number={vitals[vital]}
              ink={panelInks(config, vitals, look.palette, look.ground)[vital]}
              flame={look.flame}
              glyphs={config.vitals_glyphs}
              onPick={(meter) => change({ meter })}
            />
          </div>
          {(blocks || landsOn === 'vitals-glyphs') && (
            <Row
              label="Characters for Blocks"
              description={
                blocks
                  ? 'All vitals that use Blocks show these characters.'
                  : 'Select the meter Blocks to use these characters.'
              }
              anchor="vitals-glyphs"
            >
              <Select
                options={GLYPHS}
                value={config.vitals_glyphs}
                disabled={!blocks}
                width={200}
                onChange={(value) => update({ vitals_glyphs: normalizeVitalsGlyphs(value) })}
              />
            </Row>
          )}
          <Row
            label="Show the last minute"
            description="A small chart shows how the vital changed."
            anchor="last-minute"
          >
            <Toggle checked={now.minute} onChange={(minute) => change({ minute })} />
          </Row>
          <Row label="Size" description="The size of the number." anchor="vital-size">
            <Segmented options={SIZES} value={now.size} onChange={(size) => change({ size })} />
          </Row>
          <Row
            label="Width"
            description="The part of the row that the vital uses."
            anchor="vital-width"
          >
            <Segmented options={WIDTHS} value={now.width} onChange={(width) => change({ width })} />
          </Row>
        </>
      )}
      {on && (
        <>
          <Row label="Number" anchor="values">
            <Segmented
              options={NUMBERS}
              value={now.values}
              onChange={(values) => change({ values })}
            />
          </Row>
          <ColorRow config={config} vital={vital} warn={now.warn > 0} update={update} />
          <Row
            label="Warnings"
            description="The vital changes color below these limits. A limit of 0 is off."
            anchor="warn-low"
          >
            <span className="st-vital-limits">
              <span className="st-vital-limit is-warn" />
              <NumberField
                aria-label={`Yellow for ${name}, below`}
                value={now.warn}
                min={0}
                max={100}
                unit="%"
                unitName="percent"
                width={70}
                onChange={(warn) => change({ warn })}
              />
              <span className="st-vital-limit is-low" />
              <NumberField
                aria-label={`Red for ${name}, below`}
                value={now.low}
                min={0}
                max={100}
                unit="%"
                unitName="percent"
                width={70}
                onChange={(low) => change({ low })}
              />
            </span>
          </Row>
        </>
      )}
    </Section>
  );
}

function ColorRow({
  config,
  vital,
  warn,
  update,
}: {
  config: UiConfig;
  vital: Vital;
  /** The vital turns yellow at some point, so mark the colors near it. */
  warn: boolean;
  update: (patch: UiFields) => void;
}) {
  const { palette, ground } = usePanelLook(config);
  const slot = config.vitals_colors[vital];
  const hex = config.vitals_hex[vital];
  const themeOnly = config.vitals_theme_only;
  const own = themeOnly ? undefined : hex;
  // Default draws a vital in the panel's own tones, so Custom… starts a
  // vital on Default from the text color.
  const start = /^#[0-9a-f]{6}$/i.test(ground.text) ? ground.text.toLowerCase() : CUSTOM_START;
  const label = VITAL_LABELS[vital];
  const pick = (color: number | string | null) => update(colored(config, vital, color));
  return (
    <Row
      label="Color"
      description={
        config.vitals_by_fill
          ? 'Color by how full is on, so the level of the vital sets the color.'
          : 'The color of the name and the meter.'
      }
      anchor="vitals-color"
    >
      {own !== undefined && !config.vitals_by_fill && (
        <ColorField
          value={own}
          onChange={pick}
          hexOnly
          width={112}
          aria-label={`Hex color for ${label}`}
          pickerLabel={`Choose a color for ${label}`}
        />
      )}
      <VitalSwatch
        vital={vital}
        slot={own ?? (hex === undefined ? slot : undefined)}
        palette={palette}
        marks={colorMarks(palette, ground, config.color_vision, warn)}
        customMark={hex === undefined ? undefined : hexMark(hex, ground, config.color_vision, warn)}
        custom={themeOnly ? null : slot === undefined ? start : palette[ANSI_SLOTS[slot]]}
        disabled={config.vitals_by_fill}
        onPick={pick}
      />
    </Row>
  );
}

const OPPONENT_PLACES: readonly SegmentedOption<VitalsOpponent>[] = [
  { value: 'top', label: 'On top' },
  { value: 'bottom', label: 'At the bottom' },
];

const FIGHTS: readonly SegmentedOption<VitalsFight>[] = VITALS_FIGHTS.map((value) => ({
  value,
  label: VITALS_FIGHT_LABELS[value],
}));

export function OpponentSection({
  config,
  update,
}: {
  config: UiConfig;
  update: (patch: UiFields) => void;
}) {
  const on = !config.vitals_off.includes('opponent');
  const panel = config.vitals_place === 'panel';
  return (
    <Section id="customize-vitals" title="Your opponent">
      <Row
        label="Show your opponent"
        description="In a fight, you see its name and its health."
        anchor="opponent"
      >
        <Toggle
          checked={on}
          onChange={(show) => update({ vitals_off: switched(config.vitals_off, 'opponent', show) })}
        />
      </Row>
      {on && panel && (
        <Row
          label="Show your opponent as"
          description="The fight chart shows each round as a column, with your health above the line."
          anchor="opponent-fight"
        >
          <Segmented
            options={FIGHTS}
            value={config.vitals_fight}
            onChange={(fight) => update({ vitals_fight: fight })}
          />
        </Row>
      )}
      {on && (
        <Row label="Position" description="Above or below your vitals." anchor="opponent-place">
          <Segmented
            options={OPPONENT_PLACES}
            value={config.vitals_opponent}
            onChange={(place) => update({ vitals_opponent: place })}
          />
        </Row>
      )}
    </Section>
  );
}
