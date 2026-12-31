import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { promptRenderMany, type PromptRendered } from '../../ipc/promptDesign';
import { type UiConfig, type UiFields } from '../../ipc/uiConfig';
import { shownStyle, vitalsOptionsOf, type VitalsStyle } from '../../ipc/uiConfigVitals';
import { drawnVitalsText } from '../../ipc/vitals';
import { PaneTextSizeContext } from '../../panel/paneTextSize';
import { VitalsLayout } from '../../panel/VitalsLayout';
import { VitalsTextBlock } from '../../panel/VitalsText';
import { textRows, type TextLine } from '../../panel/vitalsTextFit';
import { withoutTraits } from '../../panel/vitalTraits';
import { VITALS_DESIGNS, VITALS_STYLE_LABELS } from '../../panel/vitalsView';
import { Button, Section } from '../../ui';
import { startFrom } from './vitalsEdit';
import { arrowPick, tileFit, type GalleryVitals } from './vitalsStyles';
import { panelInks, useGalleryVitals, usePanelLook, usePanelText } from './usePanelVitals';

// Start from a design: twelve looks for all your vitals at one time, two
// tiles a row. Each tile draws your vitals in its design at the width of
// your panel, in your panel font and size, and scales them to the tile,
// down to three quarters. A panel too wide for that draws at the widest
// width that allows. The tiles leave out what you changed for one vital,
// which a new design replaces, and your opponent.
//
// A click picks a tile and Use this design saves it, so you can look at
// each one first. The arrow keys move the pick as in any radio group.
// The design your 0.7 vitals grew into carries Yours in 0.7.

/** Your vitals text at `cols` cells with the numbers of the tiles and no
 *  fight, or null until it renders. */
function useGalleryText(
  { template, script }: ReturnType<typeof drawnVitalsText>,
  data: GalleryVitals,
  cols: number,
): PromptRendered | null {
  const [rendered, setRendered] = useState<PromptRendered | null>(null);
  useEffect(() => {
    let open = true;
    const { vitals } = data;
    const value = (cur: number, max: number) => (vitals.hidden ? '?' : `${cur}/${max}`);
    promptRenderMany([
      {
        template,
        script,
        values: data.live ? 'live' : 'sample',
        overrides: {
          values: {
            fight: false,
            hp: value(vitals.hp, vitals.maxhp),
            mana: value(vitals.mana, vitals.maxmana),
            move: value(vitals.move, vitals.maxmove),
            maxhp: String(vitals.maxhp),
            maxmana: String(vitals.maxmana),
            maxmove: String(vitals.maxmove),
          },
        },
        cols,
      },
    ])
      .then(([text]) => open && setRendered(text ?? null))
      .catch(() => open && setRendered(null));
    return () => {
      open = false;
    };
  }, [template, script, data, cols]);
  return rendered;
}

/** The width of a tile, measured on the one the ref lands on as
 *  Settings resizes. */
function useTileWidth(): [(el: HTMLSpanElement | null) => void, number] {
  const [tile, setTile] = useState<HTMLSpanElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!tile || typeof ResizeObserver === 'undefined') return;
    const measure = () => setWidth(tile.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(tile);
    return () => observer.disconnect();
  }, [tile]);
  return [setTile, width];
}

export function VitalsDesigns({
  config,
  onUse,
  onCancel,
}: {
  config: UiConfig;
  /** Saves the design you picked. */
  onUse: (fields: UiFields) => void;
  onCancel: () => void;
}) {
  const name = useId();
  const radios = useRef(new Map<VitalsStyle, HTMLInputElement>());
  const look = usePanelLook(config);
  const [tileRef, tile] = useTileWidth();
  const { width, scale } = tileFit(look.panel, tile);
  const data = useGalleryVitals();
  const { cols, env } = usePanelText(config, width);
  const text = useGalleryText(drawnVitalsText(config), data, cols);
  const now = shownStyle(config);
  // A style from before the designs has no tile, so none is picked yet.
  const [picked, setPicked] = useState<VitalsStyle | null>(
    VITALS_DESIGNS.includes(now) ? now : null,
  );
  const options = vitalsOptionsOf(config);
  const each = withoutTraits(options.each);
  const inks = panelInks(config, data.vitals, look.palette, look.ground);
  const lines: TextLine[] = text
    ? textRows(text, false).map((row) => ({ left: row.cells, right: null }))
    : [];
  const host: CSSProperties = {
    ...look.host,
    width,
    ...(scale === 1 ? {} : { transform: `scale(${scale})` }),
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    const next = arrowPick(event.key, picked, VITALS_DESIGNS);
    if (next === null) return;
    // Step here rather than leave it to the browser, so the pick follows
    // the same order in every webview.
    event.preventDefault();
    setPicked(next);
    radios.current.get(next)?.focus();
  };

  return (
    <Section id="vitals-designs" title="Start from a design">
      <div className="st-block">
        <p className="st-meta st-vitals-designs-line">
          A design changes all your vitals at the same time. Then you can change each vital.
        </p>
      </div>
      <fieldset className="st-gallery" data-st-anchor="style">
        <legend className="visually-hidden">Design</legend>
        <div className="st-vitals-grid" onKeyDown={onKeyDown}>
          {VITALS_DESIGNS.map((style, i) => (
            <label key={style} className="st-vitals-pick">
              <input
                ref={(el) => {
                  if (el) radios.current.set(style, el);
                  else radios.current.delete(style);
                }}
                type="radio"
                className="st-theme-input"
                name={name}
                value={style}
                checked={style === picked}
                onChange={() => setPicked(style)}
              />
              <span
                ref={i === 0 ? tileRef : undefined}
                className="st-vitals-tile"
                aria-hidden="true"
              >
                <span className="st-vitals-tile-in panel-host" style={host}>
                  <PaneTextSizeContext.Provider value={look.size}>
                    {style === 'text' ? (
                      <VitalsTextBlock lines={lines} env={env} />
                    ) : (
                      <VitalsLayout
                        vitals={data.vitals}
                        combat={null}
                        fight={null}
                        history={data.history}
                        options={{ ...options, style, each }}
                        inks={inks}
                        hits={{}}
                        flame={look.flame}
                        width={width}
                        size={look.size}
                        measure={look.measure}
                        measureGame={look.measureGame}
                      />
                    )}
                  </PaneTextSizeContext.Provider>
                </span>
              </span>
              <span className="st-vitals-name">
                {VITALS_STYLE_LABELS[style]}
                {config.vitals_legacy_style === style && (
                  <span className="st-vitals-was">Yours in 0.7</span>
                )}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="st-block st-vitals-designs-foot">
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          disabled={picked === null}
          onClick={() => picked !== null && onUse(startFrom(config, picked))}
        >
          Use this design
        </Button>
      </div>
    </Section>
  );
}
