import { useEffect, useState, type CSSProperties } from 'react';
import type { PromptShow } from '../../ipc/prompt';
import { useCellWidth, CARD_MONO_PX } from '../../lib/useCellWidth';
import { openSettingsTab } from '../../lib/settingsLink';
import { formatSettingsTarget } from '../../lib/settingsNav';
import { LINE_COLS } from '../../panel/vitalsTextFit';
import type { BandEnv } from '../../terminal/bandCells';
import { cx } from '../../ui';
import { CHANGE_CODES, FORGET, POINT, USE_CODES, type StepView } from '../cardRules';
import { DrawnLines } from './Drawn';
import type { Desk } from './desks';
import type { Start } from './starts';
import type { BlocksState } from './useBlocks';
import { useMenu } from './useMenu';
import { VitalsRowsView, type VitalsPlaceView } from './VitalsPreview';
import { vitalsRows } from './vitalsRows';

// The ⋯ menu of the editor: whether Vosh draws your prompt, where it
// shows, the designs to start from, and what tells Vosh what your game's
// prompt holds. For your vitals text it holds the designs and the way to
// the other vitals settings.

const SHOWS: readonly (readonly [PromptShow, string])[] = [
  ['text', 'In the text'],
  ['lifted', 'Lifted'],
  ['pinned', 'Pinned'],
];

/** The text of a sample and the room it has, as the sheet sets them. */
const SAMPLE_PX = 12.5;
const SAMPLE_WIDTH = 424;

interface MoreMenuProps {
  blocks: BlocksState;
  desk: Desk;
  /** Where your vitals text shows, or null for your prompt. */
  vitals: VitalsPlaceView | null;
  session: number;
  /** The game is The Forsaken Lands, whose prompt has codes. */
  forsaken: boolean;
  env: BandEnv;
  monoFamily: string;
  onSteps: (view: StepView) => void;
  onRemove: () => void;
  /** You picked a design to start from. */
  onStart: () => void;
}

export function MoreMenu({
  blocks,
  desk,
  vitals,
  session,
  forsaken,
  env,
  monoFamily,
  onSteps,
  onRemove,
  onStart,
}: MoreMenuProps) {
  const { open, setOpen, close, button, menu, onKeyDown } = useMenu();
  const [starts, setStarts] = useState(false);
  const { config } = blocks;
  const item = (label: string, act: () => void, danger = false) => (
    <button
      type="button"
      className={cx('pb-item', danger && 'is-danger')}
      role="menuitem"
      onClick={act}
    >
      <i className="pb-tick" />
      {label}
    </button>
  );
  const leave = (act: () => void) => () => {
    close();
    act();
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className={cx('pb-btn', open && 'is-on')}
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!config}
        onKeyDown={onKeyDown}
        onClick={() => {
          setStarts(false);
          setOpen(!open);
        }}
      >
        ⋯
      </button>
      {open && config && (
        <div
          ref={menu}
          className={cx('pb-menu', starts ? 'is-starts' : 'is-more', vitals && 'is-vitals')}
          role="menu"
          aria-label={starts ? 'Start from a design' : 'More'}
          onKeyDown={onKeyDown}
        >
          {starts ? (
            <Starts
              {...{ blocks, desk, vitals, session, env, monoFamily }}
              onBack={() => setStarts(false)}
              onStart={(start) => {
                setOpen(false);
                blocks.start(start.doc);
                onStart();
              }}
            />
          ) : vitals ? (
            <>
              <button
                type="button"
                className="pb-item"
                role="menuitem"
                onClick={() => setStarts(true)}
              >
                Start from a design
                <span className="pb-arrow">›</span>
              </button>
              <hr />
              <button
                type="button"
                className="pb-item"
                role="menuitem"
                onClick={leave(openVitalsSettings)}
              >
                Edit the vitals…
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="pb-item"
                role="menuitemcheckbox"
                aria-checked={config.draw}
                onClick={() => void blocks.change({ draw: !config.draw })}
              >
                <i className="pb-tick">{config.draw ? '✓' : ''}</i>
                Draw your prompt
              </button>
              <hr />
              <p>Show it</p>
              {SHOWS.map(([show, label]) => (
                <button
                  key={show}
                  type="button"
                  className="pb-item"
                  role="menuitemradio"
                  aria-checked={config.show === show}
                  onClick={() => void blocks.change({ show })}
                >
                  <i className="pb-tick">{config.show === show ? '✓' : ''}</i>
                  {label}
                </button>
              ))}
              <hr />
              <button
                type="button"
                className="pb-item"
                role="menuitem"
                onClick={() => setStarts(true)}
              >
                <i className="pb-tick" />
                Start from a design
                <span className="pb-arrow">›</span>
              </button>
              <hr />
              {forsaken
                ? item(CHANGE_CODES.label, () => onSteps('codes'))
                : item(USE_CODES.label, () => onSteps('use-codes'))}
              {item(forsaken ? POINT.label : 'Point at your prompt again…', () => onSteps('point'))}
              {item('Edit the vitals…', leave(openVitalsSettings))}
              {item(FORGET.label, leave(onRemove), true)}
            </>
          )}
        </div>
      )}
    </>
  );
}

const openVitalsSettings = () =>
  openSettingsTab(formatSettingsTarget({ group: 'vitals', section: 'customize-vitals' }));

interface StartsProps {
  blocks: BlocksState;
  desk: Desk;
  vitals: VitalsPlaceView | null;
  session: number;
  env: BandEnv;
  monoFamily: string;
  onBack: () => void;
  onStart: (start: Start) => void;
}

/** The designs to start from, each as it draws now. */
function Starts({ blocks, desk, vitals, session, env, monoFamily, onBack, onStart }: StartsProps) {
  const cellW = (useCellWidth(monoFamily) * SAMPLE_PX) / CARD_MONO_PX;
  const cols = vitals ? (vitals.cols ?? LINE_COLS) : Math.floor(SAMPLE_WIDTH / cellW);
  const [starts, setStarts] = useState<Start[]>([]);
  const { config, refresh } = blocks;
  useEffect(() => {
    if (!config) return;
    let alive = true;
    desk
      .starts(config, session, cols)
      .then((next) => alive && setStarts(next))
      .catch((e: unknown) => console.error('[prompt blocks] reading the designs failed', e));
    return () => {
      alive = false;
    };
  }, [desk, config, session, cols, refresh]);
  return (
    <>
      <button type="button" className="pb-item is-back" onClick={onBack}>
        ← Start from a design
      </button>
      <hr />
      {starts.map((start) => (
        <button
          key={start.id}
          type="button"
          className="pb-item is-start"
          role="menuitem"
          onClick={() => onStart(start)}
        >
          <span>{start.label}</span>
          <div className="pb-sample" style={vitals ? sampleStyle(vitals) : undefined}>
            {start.doc.script.l.length > 0 ? (
              vitals ? (
                <VitalsRowsView rows={vitalsRows(start.drawn, vitals.cols).rows} env={env} />
              ) : (
                <DrawnLines ansi={start.drawn.prompt.ansi} env={env} />
              )
            ) : (
              <span className="pb-dim">Nothing yet</span>
            )}
          </div>
        </button>
      ))}
    </>
  );
}

/** A sample as wide as your panel, in its face. */
const sampleStyle = ({ cols, family }: VitalsPlaceView): CSSProperties => ({
  fontFamily: family,
  width: cols === null ? undefined : `${cols + 2}ch`,
});
