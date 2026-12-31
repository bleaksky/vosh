import { useMemo, useSyncExternalStore } from 'react';
import { affectThresholdsOf } from './affects/affectsDisplay';
import { affectsPaneRows } from './affects/affectsView';
import { getGroupState, subscribeGroupState } from '../stores/gmcp/groupStore';
import { useAffectsDisplay } from '../stores/config/affectsDisplayStore';
import { useAffects, useAffectsHidden } from '../stores/gmcp/affectsStore';
import { useTrackedAffects } from '../stores/config/trackedAffectsStore';
import type { PaneSplit } from './paneLayout';
import { useChipMeasure } from './affects/chipMeasure';
import { affectsStyleMinH, groupMinH, paneWidth, type PaneMins } from './paneGeometry';

// The minimum heights that follow what the Affects and Group panes
// show right now, for PanelHost to lay `root` out `width` wide with.
// The panes order their own rows the same way, so the minimum covers
// the rows they draw in the style you picked. The Affects pane draws
// one column or two by its own width, which a Split right halves, so the
// minimum reads that width from the tree. The Vitals pane measures its
// own height and hands it in. Every pane draws at your panel `size`, so each counts its rows
// at that size, and layoutPanes gives the rest their stock minimum at
// it.

// A number, so it reads the same between pushes.
function memberCount(): number {
  const { group } = getGroupState();
  return group.leader && Array.isArray(group.members) ? group.members.length : 0;
}

/** `vitals` is the height the Vitals pane asks for, 0 while it shows
 *  nothing, and null for its stock minimum. */
export function usePaneMins(
  root: PaneSplit | null,
  width: number,
  size: number,
  vitals: number | null,
): PaneMins {
  const current = useAffects();
  const tracked = useTrackedAffects();
  const hidden = useAffectsHidden();
  const display = useAffectsDisplay();
  const { style } = display;
  // The rows running out are the ones the pane must hold, so the
  // minimum reads the same hours the pane draws by.
  const thresholds = useMemo(() => affectThresholdsOf(display), [display]);
  // The chips pack with the pane's own measure, so the minimum holds
  // the lines the pane draws.
  const measure = useChipMeasure(size);
  const members = useSyncExternalStore(subscribeGroupState, memberCount);
  const rows = useMemo(
    () => affectsPaneRows(current, tracked, hidden, thresholds),
    [current, tracked, hidden, thresholds],
  );
  const asked = useMemo<PaneMins>(() => (vitals === null ? {} : { vitals }), [vitals]);
  const affects = useMemo(() => {
    const drawn = (root && paneWidth(root, width, 'affects', asked)) ?? width;
    return affectsStyleMinH(rows, drawn, style, measure, size);
  }, [root, width, asked, rows, style, measure, size]);
  const group = groupMinH(members, size);
  return useMemo(() => ({ ...asked, affects, group }), [asked, affects, group]);
}
