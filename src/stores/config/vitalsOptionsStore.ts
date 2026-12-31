import { getUiConfig } from '../../ipc/uiConfig';
import {
  DEFAULT_VITALS_OPTIONS,
  normalizeVitalsEach,
  subscribeVitalsOptionsChanged,
  vitalsOptionsOf,
  type VitalsEach,
  type VitalsPicks,
  type VitalsOptions,
} from '../../ipc/uiConfigVitals';
import { createConfigStore } from './configStore';

// The active profile's vitals options for the panel footer, the status
// line and the vitals menu: your style, where your vitals show, and
// every choice under What shows and Hide vitals while your prompt
// is pinned, from Settings, Layout, Vitals.

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

function sameColors(a: VitalsPicks, b: VitalsPicks): boolean {
  return a.hp === b.hp && a.mana === b.mana && a.move === b.move;
}

const is = <T>(a: T, b: T): boolean => a === b;

/** Both hold only plain values the normalizer writes in one order. */
const sameEach = (a: VitalsEach, b: VitalsEach): boolean =>
  a === b || JSON.stringify(normalizeVitalsEach(a)) === JSON.stringify(normalizeVitalsEach(b));

/** How each choice compares. One the store does not compare would wait
 *  on screen until another choice changes, so each choice has its line
 *  here, and a new one does not compile without it. */
const SAME: { [K in keyof VitalsOptions]: (a: VitalsOptions[K], b: VitalsOptions[K]) => boolean } =
  {
    style: is,
    place: is,
    order: sameList,
    off: sameList,
    opponent: is,
    fight: is,
    colors: sameColors,
    values: is,
    meter: is,
    warn_thirds: is,
    hide_when_pinned: is,
    hit: is,
    by_fill: is,
    glyphs: is,
    each: sameEach,
  };

function sameChoice<K extends keyof VitalsOptions>(
  key: K,
  a: VitalsOptions,
  b: VitalsOptions,
): boolean {
  return SAME[key](a[key], b[key]);
}

const CHOICES = Object.keys(SAME) as (keyof VitalsOptions)[];

/** Keep the current snapshot when nothing in it moved, so the footer
 *  and the status line do not render again. */
function same(a: VitalsOptions, b: VitalsOptions): boolean {
  return CHOICES.every((key) => sameChoice(key, a, b));
}

const store = createConfigStore<VitalsOptions>({
  initial: DEFAULT_VITALS_OPTIONS,
  read: () => getUiConfig().then(vitalsOptionsOf),
  follow: subscribeVitalsOptionsChanged,
  same,
});

export const startVitalsOptionsStore = store.start;
export const getVitalsOptions = store.get;
export const useVitalsOptions = store.use;
