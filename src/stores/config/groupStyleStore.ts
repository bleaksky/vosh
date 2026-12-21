import { getUiConfig, type GroupStyle } from '../../ipc/uiConfig';
import { subscribeGroupStyleChanged } from '../../ipc/uiConfigEvents';
import { createConfigStore } from './configStore';

// How the Group pane draws, from UiConfig group_style. You pick it from
// the pane's own menu or under Style in Settings, Panes, Group, and
// each profile keeps its own.

const store = createConfigStore<GroupStyle>({
  initial: 'meters',
  read: () => getUiConfig().then((cfg) => cfg.group_style),
  follow: subscribeGroupStyleChanged,
});

export const startGroupStyleStore = store.start;
export const useGroupStyle = store.use;
