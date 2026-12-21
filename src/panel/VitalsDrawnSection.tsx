import type { CSSProperties, ReactNode, Ref } from 'react';
import type { VitalsGlyphs, VitalsValues } from '../ipc/uiConfigVitals';
import type { Fight } from '../stores/gmcp/combatStore';
import type { VitalSample } from '../stores/gmcp/vitalsStore';
import { VitalsBands } from './VitalsBands';
import { VitalsBlocks } from './VitalsBlocks';
import { VitalsCandles } from './VitalsCandles';
import { VitalsDials } from './VitalsDials';
import type { DrawnVitalsProps } from './VitalsDrawn';
import {
  bandsHeight,
  dialsHeight,
  orbsHeight,
  ringsHeight,
  tracesHeight,
  vialsHeight,
} from './vitalsDrawnFit';
import type { DrawnFit } from './vitalsFit';
import { VitalsLadders } from './VitalsLadders';
import { VitalsSlats } from './VitalsSlats';
import { slatsHeight } from './vitalsSlatsFit';
import { VitalsTicks } from './VitalsTicks';
import { DASHES_MARK, ticksHeight, TICKS_MARK } from './vitalsTicksFit';
import { marksHeight } from './vitalsMarksFit';
import { VitalsOrbs } from './VitalsOrbs';
import { VitalsRings } from './VitalsRings';
import { VitalsTraces } from './VitalsTraces';
import { VitalsVials } from './VitalsVials';

// The footer of each drawn style, Bands to Orbs, the
// section VitalsBlock draws for it: the row styles on the Gauges pads,
// and the height each holds while it waits for your vitals.

export function DrawnSection({
  fit,
  sectionRef,
  label,
  size,
  mine,
  fight,
  history,
  values,
  flame,
  glyphs = 'blocks',
  ...props
}: DrawnVitalsProps & {
  fit: DrawnFit;
  sectionRef?: Ref<HTMLElement> | undefined;
  label: string;
  /** Your panel size in px. */
  size: number;
  /** How many of your vitals the footer holds room for. */
  mine: number;
  fight: Fight | null;
  /** Your last Char.Vitals, oldest first, which Traces draws. */
  history: readonly VitalSample[];
  /** The Values form, which the column styles write their figures in. */
  values: VitalsValues;
  /** The color the Candles flame burns in (vitalsFlame). */
  flame: string | undefined;
  /** The glyphs Blocks draws its bars with. */
  glyphs?: VitalsGlyphs;
}) {
  let body: ReactNode;
  let height: number;
  let under = false;
  let cols = false;
  switch (fit.style) {
    case 'bands':
      body = <VitalsBands {...props} fight={fight} />;
      height = bandsHeight(size, mine);
      break;
    case 'ladders':
      body = <VitalsLadders {...props} fit={fit.fit} />;
      height = marksHeight(size, mine);
      under = fit.fit === 'under';
      break;
    case 'ticks':
    case 'dashes':
      body = <VitalsTicks {...props} kind={fit.style} />;
      height = ticksHeight(size, mine, fit.style === 'ticks' ? TICKS_MARK : DASHES_MARK);
      under = true;
      break;
    case 'traces':
      body = <VitalsTraces {...props} history={history} fight={fight} fit={fit.fit} />;
      height = tracesHeight(size, mine);
      under = fit.fit === 'under';
      break;
    case 'candles':
      body = <VitalsCandles {...props} fit={fit.fit} />;
      height = marksHeight(size, mine);
      under = fit.fit === 'under';
      break;
    case 'blocks':
      body = <VitalsBlocks {...props} fit={fit.fit} glyphs={glyphs} />;
      height = marksHeight(size, mine);
      under = fit.fit === 'under';
      break;
    case 'slats':
      body = <VitalsSlats {...props} values={values} />;
      height = slatsHeight(size);
      cols = true;
      break;
    case 'dials':
      body = <VitalsDials {...props} values={values} fit={fit.fit} />;
      height = dialsHeight(size, fit.fit);
      cols = true;
      break;
    case 'vials':
      body = <VitalsVials {...props} values={values} fit={fit.fit} />;
      height = vialsHeight(size, fit.fit);
      cols = true;
      break;
    case 'orbs':
      body = <VitalsOrbs {...props} values={values} fit={fit.fit} />;
      height = orbsHeight(size, fit.fit);
      cols = true;
      break;
    case 'rings':
      body = <VitalsRings {...props} fit={fit.fit} />;
      height = ringsHeight(size, mine);
      cols = true;
      break;
  }
  return (
    <section
      ref={sectionRef}
      className={`panel-vitals panel-vitals-marks${under ? ' is-under' : ''}${cols ? ' is-cols' : ''}`}
      style={
        {
          ...(flame ? { '--vitals-flame': flame } : {}),
          ...(props.waiting ? { '--vitals-min-height': `${height}px` } : {}),
        } as CSSProperties
      }
      aria-label={label}
    >
      {body}
    </section>
  );
}
