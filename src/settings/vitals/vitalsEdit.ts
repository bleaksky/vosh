import type { UiConfig, UiFields } from '../../ipc/uiConfig';
import {
  DEFAULT_VITALS_CUSTOM,
  normalizeVitalsOff,
  shownStyle,
  VITALS,
  vitalsOptionsOf,
  type Vital,
  type VitalOff,
  type VitalsColors,
  type VitalsHex,
  type VitalsOptions,
  type VitalsStyle,
  type VitalsValues,
} from '../../ipc/uiConfigVitals';
import {
  designTraits,
  limitsOf,
  vitalTraits,
  withoutTraits,
  withOwn,
  type VitalLimits,
  type VitalTraits,
} from '../../panel/vitalTraits';
import { vitalsOn, vitalsStylePick } from '../../panel/vitalsView';
import { startVitalsText } from '../../ipc/vitals';

// What each choice on the Vitals page saves. A choice for one vital is
// kept only while it differs from the design, so a vital you put back
// follows the design again. Kept pure for the unit tests.

/** How one vital draws now. */
export interface VitalNow extends VitalTraits, Pick<VitalLimits, 'warn' | 'low'> {
  values: VitalsValues;
}

/** The place of `vital` among the ones that show, and their count. A
 *  vital you hid stands where it would come back. */
function placeOf(config: UiConfig, vital: Vital): [index: number, count: number] {
  const off = config.vitals_off.filter((name) => name !== vital);
  const on = vitalsOn(config.vitals_order, off);
  return [on.indexOf(vital), on.length];
}

/** How `vital` draws, your changes over the design. */
export function vitalNow(config: UiConfig, vital: Vital): VitalNow {
  const options = vitalsOptionsOf(config);
  const { warn, low } = limitsOf(options, vital);
  return {
    ...vitalTraits(options, vital, ...placeOf(config, vital)),
    values: options.each[vital]?.values ?? options.values,
    warn,
    low,
  };
}

/** The fields that change `vital` alone. A choice the design makes
 *  already is not kept. */
export function changeVital(config: UiConfig, vital: Vital, change: Partial<VitalNow>): UiFields {
  const options = vitalsOptionsOf(config);
  const { [vital]: _own, ...others } = options.each;
  const { warn, low } = limitsOf({ ...options, each: others }, vital);
  const design: VitalNow = {
    ...designTraits(options, ...placeOf(config, vital)),
    values: options.values,
    warn,
    low,
  };
  const kept = Object.fromEntries(
    Object.entries(change).map(([name, value]) => [
      name,
      value === design[name as keyof VitalNow] ? undefined : value,
    ]),
  );
  return { vitals_each: withOwn(options.each, vital, kept) };
}

/** The fields that start all your vitals from the design `style`. Your
 *  colors, numbers and limits stay. */
export function startFrom(config: UiConfig, style: VitalsStyle): UiFields {
  return {
    ...vitalsStylePick(style, config.vitals_place),
    vitals_each: withoutTraits(config.vitals_each),
  };
}

/** `off` with `name` turned on or off. */
export function switched(off: readonly VitalOff[], name: VitalOff, on: boolean): VitalOff[] {
  return normalizeVitalsOff(on ? off.filter((n) => n !== name) : [...off, name]);
}

/** The two color fields with `vital` on a slot, on a hex color of your
 *  own, or on Default for null. A vital holds one or the other. */
export function colored(
  config: Pick<UiConfig, 'vitals_colors' | 'vitals_hex'>,
  vital: Vital,
  pick: number | string | null,
): { vitals_colors: VitalsColors; vitals_hex: VitalsHex } {
  const { [vital]: _slot, ...slots } = config.vitals_colors;
  const { [vital]: _hex, ...hex } = config.vitals_hex;
  return {
    vitals_colors: typeof pick === 'number' ? { ...slots, [vital]: pick } : slots,
    vitals_hex: typeof pick === 'string' ? { ...hex, [vital]: pick } : hex,
  };
}

/** The fields Reset to default saves. It keeps your design, where your
 *  vitals show, and Hide vitals while your prompt is pinned. Under Text
 *  it puts back the text Text starts from. */
export function resetFields(config: Pick<UiConfig, 'vitals_style' | 'vitals_density'>): UiFields {
  return shownStyle(config) === 'text'
    ? { vitals_text: '', vitals_script: null }
    : { ...DEFAULT_VITALS_CUSTOM, vitals_order: [...VITALS], vitals_each: {} };
}

/** Whether Reset to default has something to undo. */
export function canReset(config: UiConfig): boolean {
  if (shownStyle(config) === 'text') return textDiffers(config);
  const { vitals_colors: colors, ...rest } = DEFAULT_VITALS_CUSTOM;
  return (
    // Color by color, since a color you pick goes to the end.
    VITALS.some((vital) => config.vitals_colors[vital] !== colors[vital]) ||
    (Object.keys(rest) as (keyof typeof rest)[]).some(
      (field) => JSON.stringify(config[field]) !== JSON.stringify(rest[field]),
    )
  );
}

/** Whether your vitals text differs from the one Text starts from,
 *  your 0.7 template or Vosh's. */
function textDiffers(
  config: Pick<UiConfig, 'vitals_text' | 'vitals_script' | 'vitals_legacy_text'>,
): boolean {
  const { vitals_text: text, vitals_legacy_text: legacy } = config;
  return config.vitals_script !== null || (text !== '' && text !== startVitalsText(legacy));
}

/** The fields the vitals menu and the Vitals pane save. */
export const VITALS_MENU_FIELDS: readonly (keyof UiFields)[] = [
  'vitals_style',
  'vitals_density',
  'vitals_values',
  'vitals_each',
  'vitals_fight',
  'vitals_place',
  'vitals_hide_when_pinned',
];

/** `config` with what the main window saved for your vitals, or `config`
 *  itself when it holds all of it. */
export function withVitals(config: UiConfig, options: VitalsOptions): UiConfig {
  const fields: UiFields = {
    ...vitalsStylePick(options.style),
    vitals_values: options.values,
    vitals_each: options.each,
    vitals_fight: options.fight,
    vitals_place: options.place,
    vitals_hide_when_pinned: options.hide_when_pinned,
  };
  const next = { ...config, ...fields };
  const held = (of: UiConfig) =>
    JSON.stringify([shownStyle(of), ...VITALS_MENU_FIELDS.slice(2).map((name) => of[name])]);
  return held(next) === held(config) ? config : next;
}
