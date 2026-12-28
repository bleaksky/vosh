import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  nativeSurfaceSetBackground,
  nativeSurfaceSetBackgroundLight,
} from '../../ipc/nativeSurface';
import type { CellSize } from '../../prompt/pinnedDock';
import { useMapBehind } from '../../stores/config/mapBehindStore';
import { usePanelSide } from '../../stores/config/panelSideStore';
import { useCombat } from '../../stores/gmcp/combatStore';
import { useExploredRooms } from '../../stores/gmcp/exploredStore';
import { getMapTiles, startMapTiles, subscribeMapTiles } from '../../stores/gmcp/mapTilesStore';
import { useColorVision } from '../../theme/fitGameColors';
import { themeAppearance } from '../../theme/theme';
import { themeTokens } from '../../theme/themes';
import { useActiveTheme } from '../../theme/useActiveTheme';
import { nativeSurfaceEnabled } from '../terminalRenderer';
import { setBackgroundShows } from './backgroundStore';
import { freeStrip, mapScene, sceneLight, type BackgroundScene } from './mapScene';
import { paintLayer } from './paintScene';

// The map behind the terminal's text, from Settings, Theme, Map behind
// the text. It draws in a layer of its own under the text, a canvas where
// xterm draws the terminal and the native renderer's background on a Mac,
// so a line from the game never waits on it. It
// draws again only for a new map, size, theme or choice. While the map is
// off none of this is mounted.

/** How long the map takes to show, hide or change its brightness. The
 *  sheet's transition takes as long (styles/terminal.css). */
const FADE_MS = 500;

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** `on`, held for `ms` after it turns off, so the map can fade out. */
function useLinger(on: boolean, ms: number): boolean {
  const [held, setHeld] = useState(on);
  useEffect(() => {
    if (on) {
      setHeld(true);
      return;
    }
    const timer = setTimeout(() => setHeld(false), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return on || held;
}

interface AreaBox {
  /** The terminal area in the window, in CSS px. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Where the text starts in it. */
  textX: number;
  dpr: number;
}

function readArea(box: HTMLElement): AreaBox | null {
  const area = box.parentElement;
  if (!area) return null;
  const { x, y, width, height } = area.getBoundingClientRect();
  const textX = parseFloat(getComputedStyle(area).paddingLeft) || 0;
  return { x, y, width, height, textX, dpr: window.devicePixelRatio || 1 };
}

/** The terminal area, measured again as it changes size or the panel
 *  changes sides, which moves it. */
function useArea(box: React.RefObject<HTMLElement>): AreaBox | null {
  const [area, setArea] = useState<AreaBox | null>(null);
  const side = usePanelSide();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el?.parentElement) return;
    const measure = () => {
      const next = readArea(el);
      setArea((prev) =>
        prev && next && (Object.keys(next) as (keyof AreaBox)[]).every((k) => prev[k] === next[k])
          ? prev
          : next,
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el.parentElement);
    const shell = el.closest('.shell');
    if (shell) watch.observe(shell);
    window.addEventListener('resize', measure);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [box, side]);
  return area;
}

function useScene(
  area: AreaBox | null,
  cell: number,
  zoom: number,
  walked: ReadonlySet<number> | null,
): BackgroundScene | null {
  const tiles = useSyncExternalStore(subscribeMapTiles, getMapTiles);
  const theme = useActiveTheme();
  const vision = useColorVision();
  const { width, height, textX } = area ?? { width: 0, height: 0, textX: 0 };
  // The colors the Map pane takes, over the ground of the terminal.
  const inks = useMemo(() => {
    const { accent, text, tertiary } = themeTokens(theme, vision);
    const light = themeAppearance(theme.id) === 'light';
    return { light, ground: theme.xterm.background, text, tertiary, accent };
  }, [theme, vision]);
  return useMemo(
    () =>
      tiles && width > 0
        ? mapScene(tiles.payload, { width, height, textX, cell, zoom }, inks, walked)
        : null,
    [tiles, width, height, textX, cell, zoom, inks, walked],
  );
}

interface LayerProps {
  area: AreaBox | null;
  scene: BackgroundScene | null;
  light: number;
}

/** The Mac draws the scene itself, under its text. */
function NativeLayer({ area, scene, light }: LayerProps): null {
  useEffect(() => {
    if (!area) return;
    const { x, y, width, height } = area;
    void nativeSurfaceSetBackground({
      area: [x, y, width, height],
      shapes: scene?.shapes ?? [],
      fadeFrom: scene?.fadeFrom ?? null,
    }).catch(() => {});
  }, [area, scene]);
  useEffect(() => {
    const easeMs = reducedMotion() ? 0 : FADE_MS;
    void nativeSurfaceSetBackgroundLight({ light, easeMs }).catch(() => {});
  }, [light]);
  useEffect(
    () => () => {
      void nativeSurfaceSetBackground({ area: null, shapes: [], fadeFrom: null }).catch(() => {});
    },
    [],
  );
  return null;
}

/** A canvas over the strip right of the text, for xterm. */
function CanvasLayer({ area, scene, light, cell }: LayerProps & { cell: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.mapBehind = '';
    setBackgroundShows(true);
    const frame = requestAnimationFrame(() => setShown(true));
    return () => {
      cancelAnimationFrame(frame);
      delete document.documentElement.dataset.mapBehind;
      setBackgroundShows(false);
    };
  }, []);
  const strip = area && freeStrip({ ...area, cell });
  const left = strip ? Math.floor(strip.left) : 0;
  const width = area && strip ? area.width - left : 0;
  useLayoutEffect(() => {
    if (!area || !canvas.current) return;
    const place = { left, width, height: area.height, dpr: area.dpr };
    paintLayer(canvas.current, scene?.shapes ?? [], place, scene?.fadeFrom ?? null);
  }, [area, scene, left, width]);
  return <canvas ref={canvas} style={{ left, width, opacity: shown ? light : 0 }} />;
}

function MapLayer({ cell }: { cell: number }) {
  const box = useRef<HTMLDivElement>(null);
  const { on, brightness, zoom, dim, explore } = useMapBehind();
  const fighting = useCombat() !== null;
  useEffect(() => startMapTiles(), []);
  const area = useArea(box);
  const scene = useScene(area, cell, zoom / 100, useExploredRooms(explore));
  const light = on ? sceneLight(brightness, dim && fighting) : 0;
  return (
    <div ref={box} className="terminal-background" aria-hidden="true">
      {nativeSurfaceEnabled() ? (
        <NativeLayer area={area} scene={scene} light={light} />
      ) : (
        <CanvasLayer area={area} scene={scene} light={light} cell={cell} />
      )}
    </div>
  );
}

/** The map behind the text, the first thing in the terminal area so it
 *  lies under the rest. */
export function MapBehind({ cell }: { cell: CellSize | null }) {
  const live = useLinger(useMapBehind().on, FADE_MS);
  return live && cell ? <MapLayer cell={cell.width} /> : null;
}
