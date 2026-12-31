import type { Vital } from '../../ipc/uiConfigVitals';
import type { VitalsSnapshot } from '../../ipc/vitals';
import { VITAL_LABELS } from '../../panel/vitalsView';
import {
  nextVitals,
  parseHistory,
  parseVitalsPacket,
  type VitalSample,
  type Vitals,
} from '../../stores/gmcp/vitalsStore';

// What the Vitals page works out for its designs and its preview, kept
// apart from the components for the tests: the numbers they draw, where
// the arrow keys move a pick, the width and scale of a tile, and where a
// vital lands when you move it.

/** The narrowest a tile scales a footer, as a share of its width. */
const TILE_MIN_SCALE = 0.75;

/** Sample vitals for the page while no session has yours, partly used so
 *  the meters and the charts have something to show. */
export const SAMPLE_VITALS: Vitals = nextVitals(null, {
  hp: 612,
  maxhp: 704,
  mana: 801,
  maxmana: 934,
  move: 412,
  maxmove: 430,
}) as Vitals;

const sampleAt = (seconds: number, hp: number, mana: number, move: number): VitalSample => ({
  at: seconds * 1000,
  values: { hp, maxhp: 704, mana, maxmana: 934, move, maxmove: 430 },
});

/** The minute that led to them, as you rest. */
const SAMPLE_HISTORY: readonly VitalSample[] = [
  sampleAt(0, 470, 738, 394),
  sampleAt(12, 536, 759, 400),
  sampleAt(36, 574, 780, 406),
  sampleAt(60, 612, 801, 412),
];

/** The vitals the tiles draw, the last of them the Traces tile draws,
 *  and whether they are your live ones. */
export interface GalleryVitals {
  vitals: Vitals;
  history: readonly VitalSample[];
  live: boolean;
}

export const OFFLINE: GalleryVitals = {
  vitals: SAMPLE_VITALS,
  history: SAMPLE_HISTORY,
  live: false,
};

/** The vitals a snapshot holds, or the samples when it holds none. */
export function galleryVitals(snapshot: VitalsSnapshot | null): GalleryVitals {
  if (snapshot?.vitals == null) return OFFLINE;
  const packet = parseVitalsPacket(snapshot.vitals);
  const vitals = nextVitals(null, packet.values, packet.hidden);
  return vitals ? { vitals, history: parseHistory(snapshot.history), live: true } : OFFLINE;
}

const STEPS: Readonly<Record<string, 1 | -1>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** What an arrow `key` moves the pick to from `value` among `within`,
 *  around the ends as in any radio group, or null for any other key. */
export function arrowPick<T extends string>(
  key: string,
  value: T | null,
  within: readonly T[],
): T | null {
  const step = STEPS[key];
  if (step === undefined) return null;
  const n = within.length;
  const at = value === null ? -1 : within.indexOf(value);
  return within[((at === -1 ? 0 : at + step) + n) % n];
}

/** The width a footer draws at in a tile `tile` px wide, and the scale
 *  that fits it there. A tile not measured yet draws the panel's. */
export function tileFit(panel: number, tile: number): { width: number; scale: number } {
  if (!(tile > 0)) return { width: panel, scale: 1 };
  const width = Math.min(panel, tile / TILE_MIN_SCALE);
  return { width, scale: Math.min(1, tile / width) };
}

/** `order` with `vital` moved to place `to`. */
export function movedTo(order: readonly Vital[], vital: Vital, to: number): Vital[] {
  const rest = order.filter((v) => v !== vital);
  return [...rest.slice(0, to), vital, ...rest.slice(to)];
}

/** What a screen reader hears once a vital lands, like `Moves, moved
 *  to 1 of 3`. */
export function movedWords(vital: Vital, to: number, count: number): string {
  return `${VITAL_LABELS[vital]}, moved to ${to + 1} of ${count}`;
}
