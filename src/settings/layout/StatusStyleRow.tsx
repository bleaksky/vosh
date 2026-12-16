import { normalizeStatusStyle } from '../../ipc/uiConfig';
import { useSettingsAutoSave } from '../useSettingsAutoSave';
import type { SettingsPageProps } from '../pageTypes';
import { Row, Select } from '../../ui';
import { STATUS_STYLE_DESCRIPTIONS, STATUS_STYLE_OPTIONS } from './statusStyleLabels';

// How the main window's status bar draws, from UiConfig status_style.
// It writes through the same debounced save as the other rows, which
// tells every window, so the bar follows at once. Its search anchor is
// layout:status#status-style. Six names do not fit beside the row's
// words as segments in the narrowest Settings window, so the styles sit
// in a select.

type StatusStyleRowProps = Pick<SettingsPageProps, 'config' | 'setConfig' | 'onError'>;

export function StatusStyleRow({ config, setConfig, onError }: StatusStyleRowProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  const style = config?.status_style ?? 'compact';
  return (
    <Row label="Style" description={STATUS_STYLE_DESCRIPTIONS[style]} anchor="status-style">
      <Select
        options={STATUS_STYLE_OPTIONS}
        value={style}
        disabled={!config}
        onChange={(value) => update({ status_style: normalizeStatusStyle(value) })}
      />
    </Row>
  );
}
