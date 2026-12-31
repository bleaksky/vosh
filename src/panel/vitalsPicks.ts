import { openSettingsTab } from '../lib/settingsLink';
import { formatSettingsTarget } from '../lib/settingsNav';
import { setUiFields, type UiFields } from '../ipc/uiConfig';
import {
  VITALS_FIGHTS,
  VITALS_VALUES,
  type VitalsFight,
  type VitalsOptions,
  type VitalsStyle,
  type VitalsValues,
} from '../ipc/uiConfigVitals';
import { broadcastStatusStyle, broadcastVitalsOptions } from '../ipc/uiConfigBroadcast';
import { getStatusStyle } from '../stores/config/statusStyleStore';
import { getVitalsOptions } from '../stores/config/vitalsOptionsStore';
import { profileInFront } from '../stores/session/sessionsStore';
import { pushToast } from '../stores/toasts';
import type { MenuChoice } from './affects/affectsDisplay';
import { withoutTraits, withoutValues } from './vitalTraits';
import {
  VITALS_DESIGN_FAMILIES,
  VITALS_STYLE_LABELS,
  VITALS_VALUES_LABELS,
  vitalsStylePick,
} from './vitalsView';

// The choices of the vitals menu (VitalsMenu.tsx) and what a pick does.

/** The Design submenu's choices, a list for each family of designs. */
export function vitalsDesignFamilies(options: VitalsOptions): MenuChoice<VitalsStyle>[][] {
  return VITALS_DESIGN_FAMILIES.map((family) =>
    family.map((value) => ({
      value,
      label: VITALS_STYLE_LABELS[value],
      checked: options.style === value,
    })),
  );
}

export function vitalsValuesChoices(options: VitalsOptions): MenuChoice<VitalsValues>[] {
  return VITALS_VALUES.map((value) => ({
    value,
    label: VITALS_VALUES_LABELS[value],
    checked: options.values === value,
  }));
}

/** Save `fields` alone, then send every window this window's options
 *  with `change` made. */
async function pickVitals(fields: UiFields, change: Partial<VitalsOptions>): Promise<void> {
  await setUiFields(fields);
  await broadcastVitalsOptions({ ...getVitalsOptions(), ...change });
  if (fields.status_style) await broadcastStatusStyle(fields.status_style);
}

/** Start from the design `style`. It changes all your vitals, so what
 *  you changed for one of them goes, and Undo brings it back. */
export async function pickVitalsDesign(style: VitalsStyle): Promise<void> {
  const was = getVitalsOptions();
  const wasStatus = getStatusStyle();
  const profile = profileInFront();
  const each = withoutTraits(was.each);
  const fields = vitalsStylePick(style, was.place);
  if (JSON.stringify(each) === JSON.stringify(was.each)) return pickVitals(fields, { style });
  await pickVitals({ ...fields, vitals_each: each }, { style, each });
  pushToast({
    kind: 'info',
    message: `${VITALS_STYLE_LABELS[style]} changed all your vitals.`,
    action: {
      label: 'Undo',
      // Only while the same profile is in front, so its vitals never
      // land in another's.
      run: () => {
        if (profileInFront() !== profile) return;
        void pickVitals(
          {
            ...vitalsStylePick(was.style),
            ...(fields.status_style ? { status_style: wasStatus } : {}),
            vitals_each: was.each,
          },
          { style: was.style, each: was.each },
        ).catch(() => undefined);
      },
    },
  });
}

/** Write the numbers of all your vitals in one form. */
export function pickVitalsValues(values: VitalsValues): Promise<void> {
  const was = getVitalsOptions().each;
  const each = withoutValues(was);
  return JSON.stringify(each) === JSON.stringify(was)
    ? pickVitals({ vitals_values: values }, { values })
    : pickVitals({ vitals_values: values, vitals_each: each }, { values, each });
}

/** Show your vitals in the panel again, from the status line. */
export function keepVitalsInPanel(): Promise<void> {
  return pickVitals({ vitals_place: 'panel' }, { place: 'panel' });
}

/** Each way your opponent shows, as the vitals menu and Settings name it. */
export const VITALS_FIGHT_LABELS: Readonly<Record<VitalsFight, string>> = {
  row: 'Row',
  chart: 'Fight chart',
};

/** The Opponent submenu's choices. */
export function vitalsFightChoices(options: VitalsOptions): MenuChoice<VitalsFight>[] {
  return VITALS_FIGHTS.map((value) => ({
    value,
    label: VITALS_FIGHT_LABELS[value],
    checked: options.fight === value,
  }));
}

/** Turn off Hide vitals while your prompt is pinned. */
export function keepVitalsWhilePinned(): Promise<void> {
  return pickVitals({ vitals_hide_when_pinned: false }, { hide_when_pinned: false });
}

export function pickVitalsFight(fight: VitalsFight): Promise<void> {
  return pickVitals({ vitals_fight: fight }, { fight });
}

/** The submenus of the vitals menu. */
export type VitalsSubmenu = 'design' | 'number' | 'opponent';

/** Each submenu's row, as both menus write it. */
export const VITALS_SUBMENU_LABELS: Readonly<Record<VitalsSubmenu, string>> = {
  design: 'Design',
  number: 'Number',
  opponent: 'Opponent',
};

/** Open your vitals in Settings. */
export const openVitalsSettings = () => openSettingsTab(formatSettingsTarget({ group: 'vitals' }));
