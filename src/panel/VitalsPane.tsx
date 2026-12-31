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
    const spareNow = () => body.style.getPropertyValue('--vitals-spare');
    const giveSpare = (spare: string) => {
      if (spareNow() !== spare) body.style.setProperty('--vitals-spare', spare);
    };
    // What your vitals take with a chart at its own height. A number
    // beside the chart can be the taller of the two, so what the chart
    // grew by is not what the pane grew by.
    const read = () => {
      const spare = spareNow();
      const grows = fit.querySelector('[data-grows]') !== null;
      if (grows) giveSpare('0px');
      const height = Math.ceil(fit.getBoundingClientRect().height);
      if (grows) giveSpare(spare);
      return height;
    };
    const measure = () => {
      const height = read();
      giveSpare(`${Math.max(0, body.clientHeight - height)}px`);
      setTakes(height);
    };
    measure();
    // A new size of the pane can size the chart at once. A new size of
    // your vitals cannot, since the browser reports an error when what it
    // just measured changes again. The next frame does it, and by then a
    // pane that hugs your vitals has its new height.
    let frame = 0;
    const observer = new ResizeObserver((entries) => {
      cancelAnimationFrame(frame);
      if (entries.some((entry) => entry.target === body)) {
        measure();
        return;
      }
      setTakes(read());
      frame = requestAnimationFrame(measure);
    });
    observer.observe(body);
    observer.observe(fit);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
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
