import { GROUP_STYLES, type GroupStyle } from '../../ipc/uiConfig';
import { GROUP_STYLE_LABELS } from '../../panel/group/groupView';
import { Row, Segmented, type SegmentedOption } from '../../ui';
import type { SettingsPageProps } from '../pageTypes';
import { useSettingsAutoSave } from '../useSettingsAutoSave';

// How the Group pane draws, from UiConfig group_style. It writes through
// the same debounced save as the other rows, which tells every window,
// so the pane follows at once. The pane's own menu picks it too. Its
// search anchor is panes:group#group-style.

const DESCRIPTIONS: Readonly<Record<GroupStyle, string>> = {
  meters: 'Each member gets one row with a short health meter and the percent.',
  tails:
    'Each member gets a thin line for health, mana and moves. A dotted tail shows what is gone.',
};

const OPTIONS: readonly SegmentedOption<GroupStyle>[] = GROUP_STYLES.map((value) => ({
  value,
  label: GROUP_STYLE_LABELS[value],
}));

type GroupStyleRowProps = Pick<SettingsPageProps, 'config' | 'setConfig' | 'onError'>;

export function GroupStyleRow({ config, setConfig, onError }: GroupStyleRowProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  const style = config?.group_style ?? 'meters';
  const options = config ? OPTIONS : OPTIONS.map((o) => ({ ...o, disabled: true }));
  return (
    <Row label="Style" description={DESCRIPTIONS[style]} anchor="group-style">
      <Segmented
        options={options}
        value={style}
        onChange={(value) => update({ group_style: value })}
      />
    </Row>
  );
}
