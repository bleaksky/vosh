import type { ITheme } from '@xterm/xterm';
import type { UnlistenFn } from '@tauri-apps/api/event';
import { onLineMarkHover } from '../../ipc/nativeSurface';
import { MarkTip, markColor } from '../lineMarks';
import { nativeSurfaceEnabled } from '../terminalRenderer';

// The label of a marked line on the native grid. The grid draws the bars
// and says which one the pointer is on (src-tauri/src/native/surface/
// pointer.rs), and this shows the label after that line, the same one
// xterm shows (src/terminal/lineMarks.ts).
//
// `spare` gives the pixels the grid starts below the pane's top, and
// `theme` the colors the grid draws with. It returns the function that
// stops it, or undefined when the native grid does not draw this pane.
export function showNativeMarkLabels(
  sizer: HTMLElement | null,
  quiet: boolean,
  spare: () => number,
  theme: () => ITheme | undefined,
): (() => void) | undefined {
  if (quiet || !nativeSurfaceEnabled() || !sizer) return undefined;
  const area = sizer.closest<HTMLElement>('.terminal-area');
  if (!area) return undefined;
  const tip = new MarkTip(area);
  let gone = false;
  let unlisten: UnlistenFn | null = null;
  void onLineMarkHover((hover) => {
    if (!hover) {
      tip.hide();
      return;
    }
    const s = sizer.getBoundingClientRect();
    const a = area.getBoundingClientRect();
    tip.show(hover.info, markColor(hover.info.color, theme()), {
      x: s.left - a.left + hover.x,
      y: s.top - a.top + spare() + hover.y,
      rowHeight: hover.rowHeight,
    });
  })
    .then((stop) => {
      if (gone) stop();
      else unlisten = stop;
    })
    .catch(() => {});
  return () => {
    gone = true;
    unlisten?.();
    tip.dispose();
  };
}
