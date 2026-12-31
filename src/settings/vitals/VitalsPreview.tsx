import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { UiConfig } from '../../ipc/uiConfig';
import {
  vitalsOptionsOf,
  type Vital,
  type VitalOff,
  type VitalsOptions,
} from '../../ipc/uiConfigVitals';
import { pushEscape } from '../../lib/escapeStack';
import { PaneTextSizeContext } from '../../panel/paneTextSize';
import { VitalsFightChart } from '../../panel/VitalsFightChart';
import { VitalsLayout } from '../../panel/VitalsLayout';
import { VITAL_LABELS, vitalsOn } from '../../panel/vitalsView';
import { Button, cx, Segmented, VisuallyHidden } from '../../ui';
import { PREVIEW_STATES, previewVitals, type PreviewState } from './previewVitals';
import { nearestVital, placesIn, type Place } from './vitalPlaces';
import { panelInks, useGalleryVitals, usePanelLook } from './usePanelVitals';
import { movedTo, movedWords } from './vitalsStyles';

// Your vitals as the panel draws them, in a fight or out of one, and the
// way to pick one: each vital is a button over the place it draws. A
// click picks it for the rows under the preview, and a drag moves it. The
// vitals take their new places while you drag, so you see the result
// before you let go. Shift with an arrow key moves the picked one.

/** How far a press moves before it is a drag. */
const DRAG_AFTER = 4;
/** What an arrow key moves a vital by. */
const STEPS: Readonly<Record<string, 1 | -1>> = {
  ArrowUp: -1,
  ArrowLeft: -1,
  ArrowDown: 1,
  ArrowRight: 1,
};

interface Drag {
  vital: Vital;
  x: number;
  y: number;
  /** The places as the drag began, so the vitals that part never move
   *  the target under the pointer. */
  places: readonly Place[];
  left: number;
  top: number;
}

export function VitalsPreview({
  config,
  selected,
  state,
  onSelect,
  onState,
  onOrder,
  onShow,
}: {
  config: UiConfig;
  selected: VitalOff;
  state: PreviewState;
  onSelect: (vital: VitalOff) => void;
  onState: (state: PreviewState) => void;
  /** Save the order after `moved` took a new place. */
  onOrder: (order: Vital[], moved: Vital) => void;
  /** Show a vital you hid. */
  onShow: (vital: VitalOff) => void;
}) {
  const look = usePanelLook(config);
  const [room, setRoom] = useState(0);
  const area = useRef<HTMLDivElement | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [order, setOrder] = useState<Vital[] | null>(null);
  const drag = useRef<Drag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const [said, setSaid] = useState('');
  const options: VitalsOptions = {
    ...vitalsOptionsOf(config),
    ...(order ? { order } : {}),
  };
  const drawn = previewVitals(state, useGalleryVitals());
  const width = room > 0 ? Math.min(look.panel, room) : look.panel;
  const hidden = [...options.order, 'opponent' as const].filter(
    (vital) => options.off.includes(vital) && (vital !== 'opponent' || state === 'fight'),
  );
  const status = options.place === 'status';

  useLayoutEffect(() => {
    const el = area.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => setRoom(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The vitals can move with any choice on the page, so read their places
  // after each draw, and again when a font loads.
  const read = () => {
    if (!frame.current) return;
    const next = placesIn(frame.current);
    setPlaces((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  };
  useLayoutEffect(read);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => stop.current?.(), []);

  const move = (vital: Vital, over: Vital, from: readonly Vital[]) =>
    movedTo(from, vital, from.indexOf(over));

  const press = (e: ReactPointerEvent, vital: VitalOff) => {
    if (e.button !== 0 || vital === 'opponent' || !frame.current) return;
    const box = frame.current.getBoundingClientRect();
    drag.current = {
      vital,
      x: e.clientX,
      y: e.clientY,
      places,
      left: box.left,
      top: box.top,
    };
    let lifted: Vital[] | null = null;
    const from = options.order;
    let takeEscape: (() => void) | null = null;
    const onMove = (event: PointerEvent) => {
      const at = drag.current;
      if (!at) return;
      if (!lifted && Math.hypot(event.clientX - at.x, event.clientY - at.y) < DRAG_AFTER) return;
      takeEscape ??= pushEscape(() => end(false));
      const over = nearestVital(at.places, event.clientX - at.left, event.clientY - at.top);
      lifted = over === null ? [...from] : move(at.vital, over, from);
      setOrder(lifted);
    };
    const end = (keep: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      takeEscape?.();
      stop.current = null;
      drag.current = null;
      setOrder(null);
      if (keep && lifted && lifted.join() !== from.join()) {
        onOrder(lifted, vital);
        say(vital, lifted);
      }
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    stop.current = onCancel;
  };

  const say = (vital: Vital, next: readonly Vital[]) => {
    const on = vitalsOn(next, options.off);
    setSaid(movedWords(vital, on.indexOf(vital), on.length));
  };

  const keyDown = (e: KeyboardEvent, vital: VitalOff) => {
    const step = STEPS[e.key];
    if (!e.shiftKey || step === undefined || vital === 'opponent') return;
    e.preventDefault();
    const on = vitalsOn(options.order, options.off);
    const over = on[on.indexOf(vital) + step];
    if (over === undefined) return;
    const next = move(vital, over, options.order);
    onOrder(next, vital);
    say(vital, next);
  };

  const inks = panelInks(config, drawn.vitals, look.palette, look.ground);
  const chart =
    options.fight === 'chart' && drawn.combat && !options.off.includes('opponent')
      ? drawn.combat
      : null;
  const fight = chart && <VitalsFightChart combat={chart} rounds={drawn.rounds} />;
  const none =
    vitalsOn(options.order, options.off).length === 0 &&
    (!drawn.combat || options.off.includes('opponent'));

  return (
    <div className="st-block st-vitals-stage" data-st-anchor="vitals-preview">
      <Segmented label="Preview" options={PREVIEW_STATES} value={state} onChange={onState} />
      <div ref={area} className="st-vitals-room">
        <div
          ref={frame}
          className={cx('st-vitals-frame', order && 'is-dragging')}
          style={{ width }}
        >
          <div className="st-vitals-drawn panel-host" style={look.host} aria-hidden="true">
            <PaneTextSizeContext.Provider value={look.size}>
              {options.opponent === 'top' && fight}
              <VitalsLayout
                vitals={drawn.vitals}
                combat={chart ? null : drawn.combat}
                fight={drawn.fight}
                history={drawn.history}
                options={options}
                inks={inks}
                hits={{}}
                flame={look.flame}
                width={width}
                size={look.size}
                measure={look.measure}
                measureGame={look.measureGame}
              />
              {options.opponent === 'bottom' && fight}
            </PaneTextSizeContext.Provider>
          </div>
          {none && <p className="st-meta st-vitals-none">You hid all your vitals.</p>}
          {places.map(({ vital, ...at }) => (
            <button
              key={vital}
              type="button"
              className="st-vitals-spot"
              style={at}
              aria-label={vital === 'opponent' ? 'Your opponent' : VITAL_LABELS[vital]}
              aria-pressed={vital === selected}
              aria-keyshortcuts={vital === 'opponent' ? undefined : 'Shift+ArrowUp Shift+ArrowDown'}
              onPointerDown={(e) => press(e, vital)}
              onKeyDown={(e) => keyDown(e, vital)}
              onClick={() => onSelect(vital)}
            />
          ))}
        </div>
      </div>
      {hidden.length > 0 && (
        <div className="st-vitals-hidden">
          {hidden.map((vital) => (
            <Button key={vital} small onClick={() => onShow(vital)}>
              {vital === 'opponent'
                ? 'Show your opponent'
                : `Show ${VITAL_LABELS[vital].toLowerCase()}`}
            </Button>
          ))}
        </div>
      )}
      <p className="st-meta st-vitals-hint">
        {status
          ? 'The status line shows your vitals now. It uses only their order, number, color and warnings.'
          : 'Click a vital to change it. Drag a vital to move it.'}
      </p>
      <span aria-live="polite">
        <VisuallyHidden>{said}</VisuallyHidden>
      </span>
    </div>
  );
}
