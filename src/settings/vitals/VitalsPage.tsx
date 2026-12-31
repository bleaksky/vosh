import { useEffect, useRef, useState } from 'react';
import type { UiConfig } from '../../ipc/uiConfig';
import { shownStyle, vitalsOptionsOf, type VitalOff } from '../../ipc/uiConfigVitals';
import { vitalsOn } from '../../panel/vitalsView';
import { Button, cx, Section } from '../../ui';
import type { SettingsPageProps } from '../pageTypes';
import { useSettingsAutoSave } from '../useSettingsAutoSave';
import { AllVitals } from './AllVitals';
import type { PreviewState } from './previewVitals';
import { OpponentSection, VitalSection } from './VitalRows';
import { VitalsDesigns } from './VitalsDesigns';
import { canReset, resetFields, switched } from './vitalsEdit';
import { VitalsPreview } from './VitalsPreview';
import { VitalsTextRows } from './VitalsTextRows';

// Vitals. Your vitals stand at the top as the panel draws them and stay
// in view as you scroll. A click on one shows its rows under them, then
// come the rows for all your vitals. Start from a design… takes the page
// over with twelve looks. Under Text your text sets everything a vital
// has, so the top holds your text and its preview.

/** The anchors of the rows of your opponent. */
const OPPONENT_ANCHORS = ['opponent', 'opponent-fight', 'opponent-place'];
/** The anchors of the rows of one vital. */
const VITAL_ANCHORS = [
  'vitals-order',
  'meter',
  'vitals-glyphs',
  'last-minute',
  'vital-size',
  'vital-width',
  'values',
  'vitals-color',
  'warn-low',
];

/** The first vital that shows, or Health while you hide all three. */
function firstVital(config: UiConfig) {
  const { order, off } = vitalsOptionsOf(config);
  return vitalsOn(order, off)[0] ?? 'hp';
}

export function VitalsPage({ target, navSeq, config, setConfig, onError }: SettingsPageProps) {
  const { update } = useSettingsAutoSave(setConfig, onError);
  // Null until you click one, so the page starts on your first vital.
  const [clicked, setClicked] = useState<VitalOff | null>(null);
  const [state, setState] = useState<PreviewState>('now');
  const [designs, setDesigns] = useState(false);
  const designsButton = useRef<HTMLButtonElement | null>(null);
  const { mark, top, fits, pinned } = usePinned();
  // A link or a search hit opens what holds its row.
  const [seen, setSeen] = useState<number | null>(null);
  if (seen !== navSeq) {
    setSeen(navSeq);
    const { anchor } = target;
    setDesigns(anchor === 'style');
    if (anchor !== undefined && OPPONENT_ANCHORS.includes(anchor)) {
      setClicked('opponent');
      setState('fight');
    } else if (anchor !== undefined && VITAL_ANCHORS.includes(anchor) && clicked === 'opponent') {
      setClicked(null);
    }
  }
  if (!config) return null;
  if (designs) {
    const close = () => {
      setDesigns(false);
      requestAnimationFrame(() => designsButton.current?.focus());
    };
    return (
      <VitalsDesigns
        config={config}
        onUse={(fields) => {
          update(fields);
          close();
        }}
        onCancel={close}
      />
    );
  }
  const text = shownStyle(config) === 'text';
  const selected = clicked ?? firstVital(config);
  const pickState = (next: PreviewState) => {
    setState(next);
    if (next !== 'fight' && clicked === 'opponent') setClicked(null);
  };
  return (
    <>
      <div ref={mark} aria-hidden="true" />
      <Section
        sectionRef={top}
        id="vitals"
        title="Your vitals"
        className={cx('st-vitals-top', !text && fits && 'is-kept', pinned && 'is-pinned')}
        actions={
          <>
            <Button ref={designsButton} onClick={() => setDesigns(true)}>
              Start from a design…
            </Button>
            <Button disabled={!canReset(config)} onClick={() => update(resetFields(config))}>
              Reset to default
            </Button>
          </>
        }
      >
        {text ? (
          <VitalsTextRows config={config} />
        ) : (
          <VitalsPreview
            config={config}
            selected={selected}
            state={state}
            onSelect={setClicked}
            onState={pickState}
            onOrder={(vitals_order, moved) => {
              update({ vitals_order });
              setClicked(moved);
            }}
            onShow={(vital) => {
              update({ vitals_off: switched(config.vitals_off, vital, true) });
              setClicked(vital);
            }}
          />
        )}
      </Section>
      {!text &&
        (selected === 'opponent' ? (
          <OpponentSection config={config} update={update} />
        ) : (
          <VitalSection config={config} vital={selected} update={update} landsOn={target.anchor} />
        ))}
      <AllVitals config={config} update={update} />
    </>
  );
}

/** The most of the page your vitals may hold as you scroll. A taller
 *  preview scrolls away with the rest, so the rows keep their room. */
const KEPT_SHARE = 0.62;
/** The room a section that scrolls away needs over that to be kept again.
 *  It is more than the padding and the hint that come and go with being
 *  kept, so the page never goes back and forth at one height. */
const KEPT_MARGIN = 48;

/** Holds the section `top` lands on at the top of the page: whether it
 *  fits there, and whether the page has scrolled past `mark`, the element
 *  above it, so it is held now. */
function usePinned() {
  const [mark, setMark] = useState<HTMLElement | null>(null);
  const [top, setTop] = useState<HTMLElement | null>(null);
  const [pinned, setPinned] = useState(false);
  const [fits, setFits] = useState(true);
  useEffect(() => {
    if (!mark || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setPinned(!entry.isIntersecting));
    observer.observe(mark);
    return () => observer.disconnect();
  }, [mark]);
  useEffect(() => {
    const page = top?.closest<HTMLElement>('.st-content');
    if (!top || !page || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      setFits(
        (was) => top.offsetHeight + (was ? 0 : KEPT_MARGIN) <= page.clientHeight * KEPT_SHARE,
      ),
    );
    observer.observe(top);
    observer.observe(page);
    return () => observer.disconnect();
  }, [top]);
  return { mark: setMark, top: setTop, fits, pinned: pinned && fits };
}
