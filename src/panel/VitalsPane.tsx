import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { useVitalsOptions } from '../stores/config/vitalsOptionsStore';
import { usePaneLeaf } from './paneActions';
import { PaneHeader } from './PaneHeader';
import { usePaneText } from './paneTextSize';
import { useVitalsMenu } from './useVitalsMenu';
import { VitalsFooter } from './VitalsFooter';
import { VitalsPaneContext } from './vitalsPaneHost';
import { panelVitals } from './vitalsView';

// The Vitals pane: your vitals in the style you picked, under a header
// like any other pane's. Until you drag it taller it hugs them, so it
// tells the pane area the height they take, header and all, each time
// that changes: a new style, your opponent's row in a fight, or a new
// size. In a taller pane a chart takes the room left over, through
// --vitals-spare, and any other style leaves it empty.
//
// The pane tells 0 while it has nothing to show, and the panes beside it
// take its room. That is so with Show your vitals in on Status line, while
// your pinned prompt hides your vitals out of a fight, and with every
// vital off. It stays mounted, so it knows when it has something again.
//
// A right click on your vitals opens the vitals menu (VitalsMenu.tsx).

export function VitalsPane() {
  const { promptShow, textColors, onHeight } = useContext(VitalsPaneContext);
  const shown = panelVitals(promptShow, useVitalsOptions());
  const folded = usePaneLeaf()?.folded === true;
  const { header } = usePaneText();
  const menu = useVitalsMenu();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const fitRef = useRef<HTMLDivElement | null>(null);
  // The height your vitals take without the header, null until measured.
  const [takes, setTakes] = useState<number | null>(null);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const fit = fitRef.current;
    // A folded pane hides its body, which then has no height to read.
    if (!body || !fit || folded) return;
    const measure = () => {
      const chart = fit.querySelector<HTMLElement>('[data-grows-from]');
      const grown = chart
        ? chart.getBoundingClientRect().height - Number(chart.dataset.growsFrom)
        : 0;
      const height = Math.ceil(fit.getBoundingClientRect().height - grown);
      const spare = `${Math.max(0, body.clientHeight - height)}px`;
      if (body.style.getPropertyValue('--vitals-spare') !== spare) {
        body.style.setProperty('--vitals-spare', spare);
      }
      setTakes(height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    observer.observe(fit);
    return () => observer.disconnect();
  }, [folded]);

  // Folded, a pane that would show your opponent alone goes, since a fold
  // says you do not need the row.
  const nothing = shown === null || (folded ? shown !== 'vitals' : takes === 0);
  const height = nothing ? 0 : takes === null || folded ? null : header + takes;
  useLayoutEffect(() => onHeight(height), [onHeight, height]);
  useLayoutEffect(() => () => onHeight(null), [onHeight]);

  return (
    <>
      {!nothing && <PaneHeader />}
      <div ref={bodyRef} className="pane-body pane-vitals-body" onContextMenu={menu.open}>
        <div ref={fitRef}>
          {shown && <VitalsFooter opponentOnly={shown === 'opponent'} textColors={textColors} />}
        </div>
      </div>
      {menu.menu}
    </>
  );
}
